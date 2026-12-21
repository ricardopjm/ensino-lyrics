# Banco de dados (Supabase)

Rode os arquivos no **SQL Editor** (New query → Run), **nesta ordem**. Cada arquivo traz no topo o que faz e o que exige antes.

| # | Arquivo | O que faz |
|---|---|---|
| 1 | `schema.sql` | Tabelas base, regras de acesso (RLS), tabela de preços e grade pública |
| 2 | `notificacoes.sql` | Registro de aparelhos, lembrete de aula e avisos aos administradores |
| 3 | `admin-reservas.sql` | Reservas feitas por administradores (para professores e para si) |
| 4 | `inicio.sql` | Painéis de início e renovação |
| 5 | `cupons.sql` | Cupons de desconto |
| 6 | `alunos.sql` | Alunos, histórico e relatório semanal |
| 7 | `pendentes.sql` | Lembrete único e fila de pedidos aguardando confirmação |
| 8 | `corrigir-acentos.sql` | Acentuação das mensagens das funções anteriores |
| 9 | `cadastro.sql` | Cadastro público e vencimento |
| 10 | `v2-plano-4-semanas.sql` | Plano de 4 semanas, horário avulso, caixa e relatório mensal |
| 11 | `cupom-10primeiros.sql` | Cupom de lançamento (preço promocional por vários planos) |
| 12 | `vitrine-professores.sql` | Lista pública de professores e pedidos de aula (leads) |
| 13 | `fechar-pedido-aula.sql` | "Aluno fechou aulas": vira aluno e entra no horário |
| 14 | `horario-por-slot.sql` | **Pacote de 4 semanas por horário** (vencimento e preço por horário) |
| 15 | `admin-como-professor.sql` | Administrador que também dá aula aparece na lista pública |
| 16 | `realocar-aula.sql` | **Administrador move uma aula só naquela data** (com 24 h de antecedência); libera o horário de origem e ocupa outro da grade |
| 17 | `acompanhar-aula.sql` | **Acompanhar a aula ao vivo (câmera)**: código de 6 caracteres por aluno, só abre no horário da aula (lê a agenda ao vivo), máximo de 4 aparelhos por código, bloqueio de tentativas e registro de acessos |
| 18 | `ate-3-alunos-por-horario.sql` | **Até 3 alunos no mesmo horário** (todos do mesmo professor): tabela `slot_students`, limite travado no banco, câmera passa a achar a aula de qualquer um dos alunos. Rodar depois do 17 |
| 19 | `professor-move-aula.sql` | **Professor move a própria aula** (só aquela data, com 24 h de antecedência, mesmo limite do administrador) e desfaz a mudança; `taken_on` liberado ao professor. Rodar depois do 18 |
| 20 | `mudar-horario-fixo.sql` | **Mudar o horário fixo** (dia e/ou hora) pelo administrador ou pelo professor, mantendo as aulas pagas que faltam. Rodar depois do 19 e **antes** de publicar o app que usa a coluna `slots.since` |
| 21 | `grade-ocupada.sql` | A grade de reserva mostra como **ocupado** também a aula remarcada e o avulso, e o banco recusa contratar por cima. Rodar depois do 20 |
| 22 | `recesso-fim-de-ano.sql` | **Recesso de fim de ano** (24/12 até a primeira segunda de janeiro): empurra as aulas para depois, ajusta os pacotes já pagos e bloqueia marcações no período. Rodar depois do 21 |
| 23 | `preco-progressivo.sql` | **Preço progressivo por horário** (mecanismo: cada horário tem o seu preço pela ordem; cupom 10PRIMEIROS vale só nos 3 primeiros horários). Roda numa transação só |
| 24 | `preco-170.sql` | **Valores atuais** (desde 21/12/2026): 1º R$ 170, 2º R$ 160, 3º R$ 150, 4º R$ 140, 5º R$ 130, 6º R$ 125, 7º em diante R$ 120. Rodar por último |

Auxiliares: `admins.sql` (marca os administradores; troque os e-mails de exemplo), `liberar-acesso.sql` (se aparecer `permission denied`), `uma-sala.sql` (estúdio de uma sala só), `so-lembrete.sql` e `pedidos.sql` (versões anteriores, mantidas por histórico).

## Edge Functions

| Função | Acesso | O que faz |
|---|---|---|
| `invite-teacher` | só administradores | Cria um professor com senha provisória (WhatsApp obrigatório) |
| `signup-teacher` | pública (*Verify JWT* desligado) | Cadastro do professor novo: cria a conta inativa, reserva horários e o pedido de pagamento; desfaz tudo se falhar |

```bash
supabase functions deploy invite-teacher
supabase functions deploy signup-teacher --no-verify-jwt
```
