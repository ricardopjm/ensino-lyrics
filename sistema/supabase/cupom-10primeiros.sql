-- Lyrics Hub — cupom de lançamento 10PRIMEIROS.
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes o cupons.sql e o v2-plano-4-semanas.sql, que cria o tipo de cupom 'price' e a coluna cycles)
--
-- Regra do cupom (definida pelo dono em 2026-11-30):
--   * Preço de R$ 120 por horário (value = 12000 centavos), sem cupom o preço é R$ 150 por horário até 3 horários.
--   * Vale para 1 a 3 horários. De 4 a 6 horários a tabela já é R$ 120 e acima de 6 é R$ 100, então o cupom
--     não muda nada (ele só reduz quem paga mais que R$ 120).
--   * Vale pelos 3 primeiros planos de 4 semanas do professor (o de entrada + 2 renovações, sem digitar o código de novo).
--     Depois disso o professor paga a tabela normal.
--   * Só os 10 primeiros professores (max_uses = 10). Cada professor usa uma vez. Se um pedido for recusado,
--     o uso volta e a vaga do cupom é devolvida.
--   * Sem data limite (expires_at vazio). O cupom fica inativo sozinho quando os 10 usos acabarem.
--
-- É seguro rodar mais de uma vez: se o cupom já existir, ele é atualizado com a regra acima.

insert into coupons (code, kind, value, cycles, max_uses, expires_at, active)
values ('10PRIMEIROS', 'price', 12000, 3, 10, null, true)
on conflict (code) do update
  set kind = excluded.kind,
      value = excluded.value,
      cycles = excluded.cycles,
      max_uses = excluded.max_uses,
      expires_at = excluded.expires_at,
      active = excluded.active;

-- Conferência: deve mostrar uma linha com preço 12000, 3 planos, 10 usos máximos e 0 usos.
select c.code, c.kind, c.value as preco_centavos, c.cycles as planos, c.max_uses,
       (select count(*) from coupon_uses u where u.coupon_id = c.id) as usos, c.active
from coupons c where c.code = '10PRIMEIROS';
