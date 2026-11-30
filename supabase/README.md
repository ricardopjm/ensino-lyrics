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
