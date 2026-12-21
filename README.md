# Lyrics Hub

**Sistema completo de gestão para um coworking de uma sala de música**: agenda por horário, pacotes de 4 semanas com preço progressivo, cupons, financeiro e caixa, captação de alunos por uma vitrine pública de professores, e dois sites de apresentação (página de links para o Instagram e landing page).

> **English summary.** Full-stack management platform for a music-room coworking space, built for a real business. Cross-platform app (Expo / React Native, web PWA + native) on Supabase (Postgres with Row Level Security, PL/pgSQL business logic, Edge Functions, pg_cron). Features per-slot 4-week packages with tiered pricing, coupons, manual Pix confirmation workflow, cash ledger, public teacher directory with lead capture, and a PDF monthly report. Two static marketing pages included. Documentation is in Portuguese.

---

## O problema

A Lyrics aluga **horários fixos de uma sala completa** (TV, ar-condicionado, instrumentos e amplificadores) para professores de música. Antes do sistema, agenda, cobrança e captação de alunos viviam em planilha e mensagens. O sistema resolve isso de ponta a ponta:

| Quem | O que faz no sistema |
|---|---|
| **Aluno (sem login)** | Vê a lista de professores por instrumento e pede aula. O contato dele chega só ao professor escolhido. |
| **Professor** | Contrata e renova horários, vê o vencimento de cada um, cuida dos alunos (ficha, histórico, aulas e faltas) e recebe os pedidos de aula. |
| **Administrador** | Controla a sala, os professores, o financeiro e o caixa, cria cupons, confirma pagamentos e gera o relatório mensal em PDF. Também pode dar aula. |

Relatório completo das funcionalidades: [`docs/relatorio-de-funcionalidades.pdf`](sistema/docs/relatorio-de-funcionalidades.pdf).

## Destaques técnicos

- **Regra de negócio no banco, não só na tela.** Preço, desconto, vencimento e permissões são decididos por funções PL/pgSQL (`SECURITY DEFINER`). O app apenas mostra o resultado. Um cliente adulterado não consegue enviar um preço próprio.
- **Segurança por *Row Level Security* em todas as tabelas.** Quem não está logado não lê nenhuma tabela. A parte pública é exposta por duas funções que devolvem só o necessário (lista de professores sem telefone e e-mail; grade livre/ocupada sem nomes).
- **Cobrança por pacote de 4 semanas por horário.** Cada horário tem a sua própria contagem, a partir da confirmação do pagamento. O preço é progressivo: cada horário tem o seu valor pela ordem (R$ 170, 160, 150, 140, 130, 125 e R$ 120 do 7º em diante), então quanto mais horários, mais barato cada novo. Na renovação, o professor escolhe quais horários renovar, e cada um soma 28 dias ao seu vencimento. Detalhes em [`docs/ARQUITETURA.md`](sistema/docs/ARQUITETURA.md).
- **Captação de alunos com privacidade.** O aluno pede aula na lista pública. O pedido vira um *lead* do professor, com proteção contra repetição e excesso de pedidos. Ao fechar, o lead vira aluno cadastrado e pode ser colocado direto em um horário da agenda.
- **Cadastro público seguro.** Uma Edge Function (Deno) cria a conta **inativa**, reserva os horários e desfaz tudo se algo falhar. Cadastros não pagos expiram sozinhos em 3 dias.
- **Rotinas automáticas no próprio banco** (`pg_cron` + `pg_net`): vencimento de horários, cancelamento de cadastros esquecidos e lembrete de aula por notificação push.
- **Um código para web e celular** (Expo Router). A versão web é um PWA instalável.
- **Relatório mensal em PDF** gerado no cliente, com ocupação, aulas, financeiro, avulsos e cupons.
- **Design system próprio**, leve e consistente (tokens de cor e tipografia em um único arquivo), com gráficos em SVG sem biblioteca externa.

## Arquitetura

```mermaid
flowchart LR
  subgraph Clientes
    A[Sistema web PWA e app nativo<br/>Expo / React Native]
    S[Sites estáticos<br/>página de links + landing]
  end
  subgraph Cloudflare Pages
    A
    S
  end
  subgraph Supabase
    AU[Auth]
    DB[(Postgres + RLS)]
    RPC[Funções PL/pgSQL<br/>regras de negócio]
    EF[Edge Functions<br/>signup-teacher / invite-teacher]
    CR[pg_cron + pg_net]
  end
  A -->|supabase-js| AU
  A -->|RPC / consultas com RLS| RPC
  RPC --> DB
  A -->|cadastro público| EF
  EF -->|chave de serviço| DB
  CR --> RPC
  CR -->|push| EXPO[Expo Push]
  A -->|wa.me| WA[WhatsApp]
  S -->|links| A
```

Mais detalhes (modelo de dados, fluxos, segurança, deploy e decisões) em [`docs/ARQUITETURA.md`](sistema/docs/ARQUITETURA.md).

## Stack

| Camada | Tecnologia |
|---|---|
| App | Expo SDK 58, React Native 0.88, React 19, TypeScript, expo-router, react-native-svg |
| Backend | Supabase: Postgres, Auth, Row Level Security, PL/pgSQL, Edge Functions (Deno), pg_cron, pg_net |
| Hospedagem | Cloudflare Pages (sistema e sites), Supabase (banco e funções) |
| Sites | HTML e CSS puros, sem framework |

## Estrutura do repositório

```
app/            telas do sistema (expo-router): login, cadastro, lista pública, abas, fichas, cupons, caixa, relatório
src/            componentes, gráficos, tema, regras de preço (config.ts) e camada de dados (lib/data.ts)
supabase/       SQL do banco (veja supabase/README.md para a ordem) e Edge Functions
site/           página de links (Instagram) e landing page, estáticas
docs/           arquitetura técnica e relatório de funcionalidades em PDF
public/         manifesto e ícones do PWA
```

## Como rodar

Pré-requisitos: Node.js LTS e um projeto no [Supabase](https://supabase.com).

```bash
npm install
cp .env.example .env      # URL e chave publishable do Supabase, e o WhatsApp que recebe os pedidos
npm run web               # abre no navegador
```

1. **Banco:** rode os arquivos de `supabase/` na ordem de [`supabase/README.md`](sistema/supabase/README.md), no SQL Editor.
2. **Administradores:** crie os usuários em *Authentication → Users* e rode `admins.sql` com os e-mails reais.
3. **Edge Functions:** publique `invite-teacher` e `signup-teacher` (esta última é pública: desligue *Verify JWT*).
4. **Publicar a versão web:**
   ```bash
   npx expo export --platform web --output-dir dist
   ```
   Envie a pasta `dist/` para o Cloudflare Pages (ou qualquer hospedagem estática). O arquivo `public/_redirects` já cobre o recarregamento de páginas internas.
5. **Sites:** publique a pasta `site/` em um projeto separado. Os endereços do sistema e o WhatsApp ficam no bloco `CONFIG` do `site/index.html`.

> Sem as variáveis do Supabase, o app inicia com dados de amostra locais, só para desenvolvimento de interface. Em produção as variáveis são obrigatórias.

## Números do projeto

| | |
|---|---|
| Telas | 19 |
| TypeScript / TSX | cerca de 5.000 linhas |
| SQL | cerca de 3.800 linhas, 120+ funções |
| Políticas de acesso (RLS) | 19 |
| Edge Functions | 2 |
| Rotinas agendadas | 2 (vencimento de horários e lembrete de aula) |

## Licença e marca

O código está sob a licença [MIT](LICENSE). O nome, o logotipo e a identidade visual da Lyrics / Casa 90 Music Center pertencem ao negócio e não estão cobertos por essa licença.

## Contato

Projeto desenvolvido por **Ricardo Augusto** ([@ricardopjm](https://github.com/ricardopjm)). Disponível para projetos de sistemas de gestão, aplicativos com Expo / React Native e backends com Supabase.
