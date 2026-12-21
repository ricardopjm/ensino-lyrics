# Arquitetura e decisões técnicas

Documento técnico do Lyrics Hub. Cobre o contexto, a arquitetura, o modelo de dados, as regras de negócio, a segurança, os fluxos principais, a operação e as decisões com seus trade-offs.

## Sumário

1. [Contexto](#1-contexto)
2. [Visão geral da arquitetura](#2-visão-geral-da-arquitetura)
3. [Modelo de dados](#3-modelo-de-dados)
4. [Regras de negócio no servidor](#4-regras-de-negócio-no-servidor)
5. [Segurança](#5-segurança)
6. [Fluxos principais](#6-fluxos-principais)
7. [Front-end](#7-front-end)
8. [Operação: deploy, rotinas e observabilidade](#8-operação)
9. [Decisões e trade-offs](#9-decisões-e-trade-offs)
10. [Limitações conhecidas e próximos passos](#10-limitações-e-próximos-passos)

---

## 1. Contexto

A Lyrics é um coworking mensal de uma sala de música: o professor aluga **horários fixos semanais** e dá as aulas dele no espaço. O sistema nasceu de necessidades reais do negócio, não de um exercício:

- cada professor fecha alunos em momentos diferentes, então cada horário precisa de **vencimento próprio**;
- o preço por horário cai conforme o professor tem mais horários ativos (**preço progressivo**);
- o pagamento é por **Pix combinado no WhatsApp** e confirmado à mão (sem gateway), então o sistema precisa de uma **fila de pedidos aguardando confirmação**;
- o dono também dá aula (administrador e professor ao mesmo tempo) e tem um **caixa** com meta;
- novos alunos chegam pela internet e precisam ser **encaminhados ao professor certo**, sem expor o contato do professor.

Perfis: **visitante/aluno** (sem login), **professor** e **administrador**.

## 2. Visão geral da arquitetura

```mermaid
flowchart TB
  subgraph Cliente
    PWA[PWA web e app nativo<br/>Expo / React Native<br/>expo-router]
  end
  subgraph Estático
    SITES[Página de links + landing<br/>HTML e CSS]
  end
  subgraph Supabase
    AUTH[Auth<br/>e-mail e senha]
    PG[(Postgres)]
    FN[Funções PL/pgSQL<br/>SECURITY DEFINER]
    RLS[Row Level Security]
    EDGE[Edge Functions Deno]
    CRON[pg_cron]
    NET[pg_net]
  end
  PWA --> AUTH
  PWA --> FN
  PWA --> RLS
  FN --> PG
  RLS --> PG
  PWA -- cadastro público --> EDGE
  EDGE -- service role --> PG
  CRON --> FN
  FN --> NET --> EXPO[Expo Push API]
  PWA -- wa.me --> WA[WhatsApp]
  SITES --> PWA
```

Princípios:

1. **O banco é a fonte da verdade das regras.** Preço, desconto, vencimento, permissão e validação ficam em PL/pgSQL. O app calcula valores para exibir, mas toda gravação passa por funções que recalculam.
2. **Um único cliente para web e celular.** Expo Router entrega as mesmas telas em PWA e nativo. A versão web é a de produção hoje.
3. **Sem servidor próprio.** Auth, API, regras, agendamentos e funções públicas rodam no Supabase. Os arquivos estáticos rodam no Cloudflare Pages. Custo de infraestrutura próximo de zero.
4. **Integrações simples.** Pagamento e contato por WhatsApp via link `wa.me` com mensagem pronta, sem API paga.

## 3. Modelo de dados

```mermaid
erDiagram
  profiles ||--o{ slots : "teacher_id"
  profiles ||--o{ students : "owner_id"
  profiles ||--o{ charges : "teacher_id"
  profiles ||--o{ student_leads : "teacher_id"
  profiles ||--o{ push_tokens : "user_id"
  rooms ||--o{ slots : "room_id"
  slots ||--o{ slot_events : "slot_id"
  slots ||--o{ charge_slots : "slot_id"
  charges ||--o{ charge_slots : "charge_id"
  charges ||--o{ coupon_uses : "charge_id"
  coupons ||--o{ coupon_uses : "coupon_id"
  students ||--o{ student_notes : "student_id"
  students ||--o{ slots : "student_id"
  student_leads }o--o| students : "student_id"
  rooms ||--o{ avulsos : "room_id"
  charges ||--o{ avulsos : "charge_id"
```

| Tabela | Papel |
|---|---|
| `profiles` | Usuário do sistema (extensão de `auth.users`): papel (`admin` ou `teacher`), contato, `active`, `pending_signup`, `plan_until`, e a vitrine (`instruments`, `bio`, `listed`). |
| `rooms` | Sala. A Lyrics tem uma só. |
| `slots` | **Horário fixo semanal** de um professor: dia da semana, hora, aluno, `paid_until` (último dia pago **deste horário**), `ended_at` e o pedido que o contratou (`charge_id`). Índice único impede dois professores no mesmo horário da mesma sala. |
| `slot_events` | Histórico de cada horário: aula dada, falta, troca, nota, com a data da aula. |
| `charges` | Cobranças e pedidos: valor, desconto, cupom, status, forma, origem (`teacher` = pedido aguardando confirmação). |
| `charge_slots` | Quais horários uma **renovação** cobre. |
| `coupons`, `coupon_uses` | Cupons (porcentagem, valor fixo e preço promocional por vários planos) e seus usos. |
| `students`, `student_notes` | Alunos de cada professor e o histórico de anotações. |
| `student_leads` | Pedidos de aula vindos da lista pública (*leads*), com status. |
| `avulsos` | Reservas de um dia só (ensaio, evento), feitas pelo administrador. |
| `cash_ledger` | Lançamentos do caixa da sala (alunos, plano, retiradas, despesas). |
| `push_tokens`, `reminders_sent` | Aparelhos para notificação e controle de lembrete já enviado. |

## 4. Regras de negócio no servidor

### 4.1 Pacote de 4 semanas por horário

Cada horário vale **28 dias (4 aulas)**, contados do dia em que o pagamento daquele pedido é confirmado. Um horário contratado na segunda semana não entra no pacote dos anteriores: tem a própria contagem em `slots.paid_until`.

- `confirm_order` define `paid_until = hoje + 27` para os horários do pedido (contratação nova) ou soma 28 dias ao vencimento de cada horário renovado (`charge_slots`).
- `profiles.plan_until` é mantido por um gatilho (`sync_plan_until`) como o **maior vencimento** entre os horários ativos, para telas e relatórios de visão geral.
- `expire_plans` (agendada às 03:10) libera **somente** os horários vencidos e mantém conta, alunos e histórico.

### 4.2 Preço progressivo

Cada horário do professor tem o seu preço pela ordem (`slot_price_at(i)`): 1º R$ 170, 2º R$ 160, 3º R$ 150, 4º R$ 140, 5º R$ 130, 6º R$ 125, 7º em diante R$ 120 (por pacote de 4 semanas). O total do professor é `plan_total_cents(n)` (R$ 170, 330, 480, 620, 750, 875, 995, +120 por horário extra) e `price_per_slot(n)` é só a média. Mesma regra em `src/config.ts`. Arquivos: `supabase/preco-progressivo.sql` (mecanismo) e `supabase/preco-170.sql` (valores atuais, desde 2026-12-21) (substitui a tabela por faixa de `schema.sql`).

- **Contratação:** o professor paga só os horários novos, nas posições seguintes (`slots_cost_cents`) (`book_slots`, `booking_quote_me`).
- **Renovação:** o professor escolhe quais horários renovar (`renewal_quote_slots`, `renew_slots`); o valor de cada um é a faixa do dia da renovação. Os horários antigos mantêm o valor já pago até renovarem.
- O mesmo cálculo existe no cliente (`src/config.ts`) **apenas para exibir** a simulação. A gravação sempre usa o valor do servidor.

### 4.3 Cupons

Três tipos: porcentagem, valor fixo e **preço promocional** (teto de preço por horário, válido só para os 3 primeiros horários e por vários planos, aplicado sozinho nas renovações). Validade, limite de usos e "uma vez por professor" são verificados em `apply_coupon`. Recusar um pedido devolve o cupom.

### 4.4 Reservas

- Professor: fecha os próprios horários (cria o pedido pendente).
- Administrador: reserva para um professor (valor manual opcional, pacote liberado na hora), para si (sem custo, salvo valor) ou **horário avulso** de um dia.
- Um horário fixo novo não pode cair sobre um avulso já marcado nas próximas 4 semanas (gatilho).

### 4.5 Caixa

O administrador (que também é professor) tem uma meta de caixa por mês: enquanto não bate a meta, o dinheiro dos alunos dele entra 100% no caixa; ao bater, ele passa a pagar só o plano dele. Lançamentos em `cash_ledger`; saldos em `cash_summary`.

### 4.6 Captação de alunos (leads)

`public_teachers()` lista professores com instrumento e vitrine ligada. `request_lesson()` registra o pedido do aluno com validação, limite de 1 pedido por hora por professor e 5 por dia por WhatsApp. `close_lead()` transforma o lead em aluno do professor e, opcionalmente, o coloca em um horário livre, em uma transação.

## 5. Segurança

- **RLS em todas as tabelas.** Políticas por papel: o professor lê e escreve só o que é dele; o administrador lê tudo e escreve conforme as funções permitem. São 19 políticas.
- **Visitante sem acesso a tabelas.** As únicas portas abertas ao papel `anon` são funções específicas: `public_teachers`, `request_lesson`, `availability`. O `public_teachers` não devolve telefone nem e-mail; `availability` devolve só livre/ocupado.
- **Funções `SECURITY DEFINER` com `search_path` fixo** e `revoke execute ... from public` nas que não são públicas. Cada função valida `auth.uid()` e o papel antes de agir.
- **Edge Function pública com chave de serviço isolada.** `signup-teacher` valida entradas (nome, e-mail, WhatsApp com DDD, senha), cria o usuário já inativo e **desfaz tudo** (apaga o usuário) se a reserva dos horários falhar. A chave de serviço nunca vai ao cliente.
- **Cliente nunca define preço.** Funções recebem as escolhas (horários, cupom) e devolvem o valor calculado.
- **Dados pessoais mínimos.** O contato do aluno vai só para o professor escolhido; o do professor nunca é exposto ao público.
- **Segredos fora do repositório:** `.env` ignorado; apenas a chave *publishable* do Supabase é usada no cliente.

## 6. Fluxos principais

### 6.1 Cadastro de professor novo e primeiro pacote

```mermaid
sequenceDiagram
  actor P as Professor (visitante)
  participant App
  participant EF as Edge Function signup-teacher
  participant DB as Postgres
  actor A as Administrador
  P->>App: escolhe horários, preenche dados, cupom
  App->>EF: create (nome, e-mail, WhatsApp, senha, horários)
  EF->>DB: cria usuário inativo + perfil
  EF->>DB: signup_order (reserva horários, calcula preço, cria pedido)
  alt falha (horário ocupado, cupom inválido)
    EF->>DB: desfaz usuário
    EF-->>App: erro claro
  else ok
    EF-->>App: resumo do pedido
    App->>P: abre WhatsApp com o pedido pronto
  end
  P->>A: combina o Pix pelo WhatsApp
  A->>DB: confirm_order
  DB-->>DB: ativa a conta, paid_until = hoje + 27 nos horários do pedido
```

### 6.2 Novo horário no meio do mês e renovação por horário

```mermaid
sequenceDiagram
  actor P as Professor
  participant DB
  actor A as Administrador
  P->>DB: book_slots (1 horário novo)
  DB-->>P: valor = só o novo, na faixa de hoje
  A->>DB: confirm_order
  DB-->>DB: novo horário: paid_until = hoje + 27 (os antigos não mudam)
  Note over P,DB: semanas depois, um horário está perto do vencimento
  P->>DB: renew_slots (escolhe quais renovar)
  A->>DB: confirm_order
  DB-->>DB: cada horário renovado: paid_until + 28
```

### 6.3 Aluno pede aula e vira aluno do professor

```mermaid
sequenceDiagram
  actor Al as Aluno
  participant App
  participant DB
  actor Pr as Professor
  Al->>App: lista de professores por instrumento
  App->>DB: public_teachers()
  Al->>App: escolhe, informa nome e WhatsApp
  App->>DB: request_lesson() (valida, limita repetição)
  Pr->>App: aba Interessados
  App->>DB: my_leads()
  Pr->>Al: chama pelo WhatsApp (mensagem pronta)
  Pr->>App: "Aluno fechou aulas"
  App->>DB: close_lead(lead, horário)
  DB-->>DB: cria aluno + coloca no horário livre escolhido
```

### 6.4 Rotinas agendadas

| Rotina | Quando | O que faz |
|---|---|---|
| `expire_plans` | diária, 03:10 | Libera horários vencidos e cancela cadastros novos não pagos há mais de 3 dias |
| `send_lesson_reminders` | a cada 10 minutos | Avisa o professor cerca de 5 horas antes de cada aula (1 aviso por aula por dia), via Expo Push |

## 7. Front-end

- **Roteamento:** Expo Router. Rotas públicas (`/aulas`, `/disponibilidade`, `/cadastro`, `/login`) e área autenticada em abas, com menu no topo no celular e lateral em telas largas. A proteção de rotas fica em um *guard* no layout raiz.
- **Camada de dados:** `src/lib/data.ts` concentra todas as chamadas (RPC e consultas) com tipos TypeScript. As telas não falam com o Supabase diretamente. Para desenvolvimento de interface existe um modo com dados de amostra locais, ativado quando as variáveis do Supabase não estão definidas.
- **Design system:** tokens de cor e tipografia em `src/theme.ts` e componentes em `src/ui.tsx` (botões, cartões, abas, escolhas, campos, selos). Visual escuro, leve e limpo: títulos em Unbounded (peso médio), texto em Space Grotesk, destaque âmbar, sem caixa alta.
- **Gráficos próprios** em SVG (anel de progresso e grade semanal), sem biblioteca.
- **Relatório mensal em PDF:** gerado no cliente como HTML de impressão (versão clara da identidade), com ocupação, aulas, faltas, recebimentos, avulsos e cupons do mês.
- **PWA:** manifesto e ícones em `public/`; instalável na tela inicial.
- **WhatsApp:** `src/whatsapp.ts` monta as mensagens de pedido (contratação, renovação, cadastro) e de contato com aluno e professor, e abre `wa.me`.

## 8. Operação

- **Banco:** arquivos SQL idempotentes em `supabase/` (ordem em `supabase/README.md`). Funções são recriadas com `create or replace`; migrações de dados (por exemplo, herdar `paid_until` do plano antigo) estão no próprio arquivo.
- **Edge Functions:** `supabase functions deploy`. `signup-teacher` sem verificação de JWT, por ser pública.
- **Web:** `npx expo export --platform web` gera `dist/`; basta enviar para o Cloudflare Pages. `public/_redirects` cobre as rotas internas (`/* /index.html 200`).
- **Sites:** pasta `site/` em projeto separado.
- **Observabilidade:** logs de Edge Functions e do Postgres no painel do Supabase; rotinas registram o resultado (horários liberados, cadastros cancelados).
- **Testes:** a validação foi feita ponta a ponta contra um Supabase real (fluxos de cada perfil) e com chamadas diretas à API para conferir permissões, limites e mensagens de erro. Não há suíte automatizada ainda.

## 9. Decisões e trade-offs

| Decisão | Por quê | Custo |
|---|---|---|
| Regras em PL/pgSQL | Consistência e segurança: nenhum cliente consegue burlar preço ou vencimento | Lógica em SQL é mais difícil de testar e versionar que em código de aplicação |
| Pacote por horário (não por professor) | Reflete como o negócio opera: alunos entram em datas diferentes | Mais linhas de vencimento e uma tela de renovação por seleção |
| `plan_until` derivado por gatilho | Mantém telas de visão geral simples sem duplicar regra | Um dado derivado a mais para manter |
| Pagamento por Pix manual | Sem taxa de gateway e sem integração para um negócio de uma sala | Exige confirmação humana |
| WhatsApp por link, não por API | Gratuito, imediato, sem aprovação | Sem envio automático; o usuário toca para enviar |
| Edge Function para o cadastro público | Precisa criar usuário com chave de serviço sem expô-la | Mais uma peça para publicar |
| Uma base de código web e nativo | Equipe de uma pessoa, entrega rápida | Alguns recursos nativos (push) só no app instalado |
| Cálculo de preço duplicado no cliente | Simulação instantânea antes de contratar | Duas implementações da tabela; o servidor sempre decide |

## 10. Limitações e próximos passos

- **Testes automatizados** das funções SQL (pgTAP) e dos fluxos de interface.
- **Envio automático de WhatsApp** (API oficial do WhatsApp Business) no lugar do link, para avisar o professor de novos pedidos sem ação manual.
- **Gateway de pagamento** (Pix com confirmação automática) para dispensar a confirmação manual.
- **Instalação do zero automatizada** (migrações versionadas com a CLI do Supabase) em vez de arquivos rodados em ordem.
- **Notificações na versão web** (Web Push).
