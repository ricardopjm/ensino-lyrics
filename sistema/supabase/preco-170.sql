-- Lyrics Hub — NOVOS VALORES FIXOS por horário (combinado com o dono em 2026-12-21).
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes o preco-progressivo.sql)
--
--   1º R$ 170 · 2º R$ 160 · 3º R$ 150 · 4º R$ 140 · 5º R$ 130 · 6º R$ 125 · 7º em diante R$ 120.
--   Total do professor: 1 = R$ 170 · 2 = R$ 330 · 3 = R$ 480 · 4 = R$ 620 · 5 = R$ 750 · 6 = R$ 875 · 7 = R$ 995 · +R$ 120 por horário extra.
--
-- Cupom 10PRIMEIROS: continua igual (R$ 120 nos 3 PRIMEIROS horários, por 3 planos de 4 semanas = 3 meses, 10 professores).
--   Do 4º horário em diante vale a tabela normal (4º R$ 140, 5º R$ 130...).
--   Ex.: 3 horários com cupom = R$ 360 (sem cupom R$ 480); 4 horários = R$ 500 (R$ 620 depois).
--
-- Só muda a tabela slot_price_at: total, média, hora avulsa (25% da média), renovação e cupom usam essa função.
-- Horários já pagos continuam valendo até o vencimento. Os valores novos entram na PRÓXIMA contratação/renovação.
-- É seguro rodar mais de uma vez.

begin;

create or replace function slot_price_at(i int) returns int language sql immutable as $$
  select case when i <= 0 then 0 when i = 1 then 17000 when i = 2 then 16000 when i = 3 then 15000
              when i = 4 then 14000 when i = 5 then 13000 when i = 6 then 12500 else 12000 end
$$;

commit;

-- Conferência: deve mostrar 17000, 33000, 48000, 62000, 75000, 87500, 99500 e 111500.
select n, plan_total_cents(n) as total_centavos, price_per_slot(n) as media_centavos
from generate_series(1, 8) n order by n;
