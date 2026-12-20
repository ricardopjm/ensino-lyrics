-- Lyrics Hub — PREÇO PROGRESSIVO por horário (combinado com o dono em 2026-12-20).
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes TODOS os outros arquivos, até recesso-fim-de-ano.sql)
--
-- Regra nova: cada horário do professor tem o seu preço, pela ORDEM em que ele é contado (1º, 2º, 3º...):
--   1º R$ 150 · 2º R$ 140 · 3º R$ 135 · 4º R$ 125 · 5º R$ 115 · 6º R$ 105 · 7º em diante R$ 100.
--   Total do professor: 1 = R$ 150 · 2 = R$ 290 · 3 = R$ 425 · 4 = R$ 550 · 5 = R$ 665 · 6 = R$ 770 · 7 = R$ 870 · +R$ 100 por horário extra.
--   Quanto mais horários, mais barato cada um (média em price_per_slot), e o total NUNCA diminui.
--
-- Cupom 10PRIMEIROS (preço promocional de R$ 120): vale só para os 3 PRIMEIROS horários (1º a 3º), nos 3 primeiros planos.
--   Do 4º em diante vale a tabela normal. Ex.: 3 horários = R$ 360 na promoção (R$ 425 depois); 4 = R$ 485 (R$ 550 depois).
--
-- Novos horários no meio do mês pagam só o que ocupam: total(depois) − total(antes).
-- Renovar k de n horários: k/n do total do professor, arredondado para R$ 1 (renovar todos = o total exato).
-- Horários que já estão pagos continuam valendo até o vencimento de cada um. Os valores novos entram na PRÓXIMA contratação/renovação.
--
-- É seguro rodar mais de uma vez. Tudo roda numa transação só: se der erro em qualquer ponto, nada é alterado.

begin;

-- ---------- 1. tabela de preços ----------
create or replace function slot_price_at(i int) returns int language sql immutable as $$
  select case when i <= 0 then 0 when i = 1 then 15000 when i = 2 then 14000 when i = 3 then 13500
              when i = 4 then 12500 when i = 5 then 11500 when i = 6 then 10500 else 10000 end
$$;

-- Total mensal de um professor com n horários, em centavos.
create or replace function plan_total_cents(n int) returns int language sql immutable as $$
  select coalesce(sum(slot_price_at(i)), 0)::int from generate_series(1, greatest(n, 0)) i
$$;

-- Preço MÉDIO por horário (usado nas telas e no valor da hora avulsa, que é 25% disso). Não multiplicar por n: use plan_total_cents.
create or replace function price_per_slot(n int) returns int language sql immutable as $$
  select case when n <= 0 then 0 else round(plan_total_cents(n)::numeric / n)::int end
$$;

-- Quanto custam `a` horários NOVOS quando o professor passa a ter `t` horários no total.
create or replace function slots_cost_cents(t int, a int) returns int language sql immutable as $$
  select plan_total_cents(t) - plan_total_cents(t - greatest(a, 0))
$$;

-- Quanto custa renovar `k` dos `n` horários (média do pacote, arredondada para R$ 1; k = n dá o total exato).
create or replace function renewal_cost_cents(n int, k int) returns int language sql immutable as $$
  select case when n <= 0 or k <= 0 then 0 else (round(plan_total_cents(n)::numeric * k / n / 100) * 100)::int end
$$;

-- Desconto do cupom de PREÇO (teto por horário p_cap) — só nos 3 primeiros horários.
--   modo 'new'  : p_a horários novos, ocupando as posições (p_n − p_a + 1) até p_n.
--   modo 'renew': renovando p_a dos p_n horários (parte proporcional do desconto dos 3 primeiros).
create or replace function price_promo_discount(p_n int, p_a int, p_mode text, p_cap int) returns int
language sql immutable as $$
  select case
    when p_mode = 'renew' then
      case when p_n <= 0 then 0 else (round((
        select coalesce(sum(slot_price_at(i) - least(slot_price_at(i), p_cap)), 0)
        from generate_series(1, least(p_n, 3)) i)::numeric * p_a / p_n / 100) * 100)::int end
    else
      (select coalesce(sum(slot_price_at(i) - least(slot_price_at(i), p_cap)), 0)::int
         from generate_series(greatest(p_n - p_a + 1, 1), least(p_n, 3)) i)
  end
$$;

-- Descobre quantos horários formam um pedido completo de valor p_base (o total do professor com n horários).
create or replace function slots_for_base(p_base int) returns int
language plpgsql stable set search_path = public as $$
declare n int;
begin
  for n in 1..300 loop
    if plan_total_cents(n) = p_base then return n; end if;
  end loop;
  return null;
end $$;
revoke execute on function slots_for_base(int) from public, anon, authenticated;

-- ---------- 2. cupom: agora sabe a posição dos horários ----------
drop function if exists apply_coupon(uuid, text, int, boolean);
create or replace function apply_coupon(p_uid uuid, p_code text, p_base int, p_lock boolean default false,
  p_n int default null, p_a int default null, p_mode text default 'new') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_code text := upper(trim(coalesce(p_code, '')));
  disc int;
  n int;
  per int;
  cp coupons%rowtype;
begin
  if v_code = '' then
    return jsonb_build_object('coupon_id', null, 'coupon_code', null, 'discount_cents', 0);
  end if;
  if p_base <= 0 then raise exception 'Não há valor a cobrar para aplicar o cupom.'; end if;

  if p_lock then
    select * into cp from coupons c where c.code = v_code for update;
  else
    select * into cp from coupons c where c.code = v_code;
  end if;
  if not found or not cp.active then raise exception 'Cupom inválido.'; end if;
  if cp.expires_at is not null and cp.expires_at < today then raise exception 'Este cupom expirou.'; end if;
  if cp.max_uses is not null and (select count(*) from coupon_uses u where u.coupon_id = cp.id) >= cp.max_uses then
    raise exception 'Este cupom esgotou.';
  end if;
  if exists (select 1 from coupon_uses u where u.coupon_id = cp.id and u.teacher_id = p_uid) then
    raise exception 'Você já usou este cupom.';
  end if;

  if cp.kind = 'price' then
    if p_n is null then            -- sem detalhes do pedido: só vale para o plano completo (todos os horários do professor)
      n := slots_for_base(p_base);
      if n is null then raise exception 'Este cupom só vale para o plano completo.'; end if;
      disc := price_promo_discount(n, n, 'new', cp.value);
    else
      disc := price_promo_discount(p_n, coalesce(p_a, p_n), coalesce(p_mode, 'new'), cp.value);
    end if;
    if disc <= 0 then raise exception 'Este cupom não dá desconto para essa quantidade de horários.'; end if;
  else
    disc := case cp.kind when 'percent' then p_base * cp.value / 100 else least(cp.value, p_base) end;
  end if;
  return jsonb_build_object('coupon_id', cp.id, 'coupon_code', cp.code, 'discount_cents', disc);
end $$;
revoke execute on function apply_coupon(uuid, text, int, boolean, int, int, text) from public, anon, authenticated;

-- ---------- 3. cadastro de professor novo ----------
create or replace function signup_quote(p_count int, p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  per int; gross int; cq jsonb;
begin
  if p_count is null or p_count < 1 or p_count > 20 then raise exception 'Escolha de 1 a 20 horários.'; end if;
  per := price_per_slot(p_count);
  gross := plan_total_cents(p_count);
  cq := apply_coupon(null::uuid, p_code, gross, false, p_count, p_count, 'new');
  return jsonb_build_object(
    'count', p_count, 'per_slot_cents', per, 'gross_cents', gross,
    'discount_cents', (cq->>'discount_cents')::int,
    'pay_cents', gross - (cq->>'discount_cents')::int,
    'coupon_code', cq->>'coupon_code');
end $$;
revoke execute on function signup_quote(int, text) from public, anon, authenticated;
grant execute on function signup_quote(int, text) to service_role;

create or replace function signup_order(p_user uuid, p_slots jsonb, p_coupon text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  new_id uuid;
  new_charge uuid;
  total int; per int; due int; disc int := 0;
  cq jsonb;
  v_coupon text := upper(trim(coalesce(p_coupon, '')));
  cyc text := to_char(now(), 'YYYY-MM');
begin
  if not exists (select 1 from profiles where id = p_user and role = 'teacher' and pending_signup) then
    raise exception 'Cadastro não encontrado.';
  end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) not between 1 and 20 then
    raise exception 'Escolha de 1 a 20 horários.';
  end if;

  for item in select * from jsonb_array_elements(p_slots) loop
    if (item->>'weekday')::int not between 1 and 6
       or (item->>'start')::time < time '09:00'
       or (item->>'start')::time > (case when (item->>'weekday')::int = 6 then time '17:00' else time '21:00' end)
       or extract(minute from (item->>'start')::time) <> 0 then
      raise exception 'Horário inválido.';
    end if;
    begin
      insert into slots (room_id, teacher_id, weekday, start_time, end_time)
      values ((item->>'room_id')::uuid, p_user, (item->>'weekday')::int,
              (item->>'start')::time, (item->>'start')::time + interval '1 hour')
      returning id into new_id;
      insert into slot_events (slot_id, kind, note, created_by)
      values (new_id, 'obs', 'Horário fechado no cadastro.', p_user);
    exception when unique_violation then
      raise exception 'Um dos horários acabou de ser ocupado. Atualize e escolha outro.';
    end;
  end loop;

  select count(*) into total from slots where teacher_id = p_user and active;
  per := price_per_slot(total);
  due := plan_total_cents(total);
  if v_coupon <> '' then
    cq := apply_coupon(p_user, v_coupon, due, true, total, total, 'new');
    disc := (cq->>'discount_cents')::int;
  end if;

  -- Sempre pendente: o administrador precisa liberar o cadastro, mesmo com cupom de 100%.
  insert into charges (teacher_id, amount_cents, due_date, cycle, coupon_code, discount_cents, status, origin)
  values (p_user, due - disc, current_date + 5, cyc, cq->>'coupon_code', disc, 'pending', 'teacher')
  returning id into new_charge;
  if cq->>'coupon_id' is not null then
    insert into coupon_uses (coupon_id, teacher_id, charge_id) values ((cq->>'coupon_id')::uuid, p_user, new_charge);
  end if;

  return jsonb_build_object('count', total, 'per_slot_cents', per, 'total_cents', due,
                            'charged_cents', due - disc, 'discount_cents', disc, 'coupon_code', cq->>'coupon_code');
end $$;
revoke execute on function signup_order(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function signup_order(uuid, jsonb, text) to service_role;

-- ---------- 4. renovação de horários ----------
create or replace function renewal_quote_slots(p_uid uuid, p_slots uuid[], p_code text, p_lock boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[]; k int; n int; per int; subtotal int; d int;
  cq jsonb; pr record;
begin
  select array_agg(id) into ids from slots where teacher_id = p_uid and active and id = any(p_slots);
  k := coalesce(cardinality(ids), 0);
  if k = 0 then raise exception 'Escolha ao menos um horário para renovar.'; end if;
  if exists (select 1 from charge_slots cs join charges c on c.id = cs.charge_id
              where c.status = 'pending' and cs.slot_id = any(ids)) then
    raise exception 'Um destes horários já tem uma renovação aguardando pagamento.';
  end if;

  select count(*) into n from slots where teacher_id = p_uid and active;   -- a faixa conta TODOS os horários ativos
  per := price_per_slot(n);
  subtotal := renewal_cost_cents(n, k);

  -- Sem código digitado: cupom de preço promocional ainda valendo entra sozinho.
  if coalesce(trim(p_code), '') = '' then
    select * into pr from active_promo(p_uid);
    if found and pr.used < pr.cycles then
      d := price_promo_discount(n, k, 'renew', pr.cap);
      if d > 0 then
        return jsonb_build_object('count', k, 'active_count', n, 'per_slot_cents', per, 'subtotal_cents', subtotal,
          'discount_cents', d, 'total_cents', subtotal - d, 'cycle', (now() at time zone 'America/Sao_Paulo')::date::text,
          'coupon_code', pr.code, 'coupon_id', null::text, 'promo_auto', true, 'slots', to_jsonb(ids));
      end if;
    end if;
  end if;

  cq := apply_coupon(p_uid, p_code, subtotal, p_lock, n, k, 'renew');
  return jsonb_build_object('count', k, 'active_count', n, 'per_slot_cents', per, 'subtotal_cents', subtotal,
    'discount_cents', (cq->>'discount_cents')::int, 'total_cents', subtotal - (cq->>'discount_cents')::int,
    'cycle', (now() at time zone 'America/Sao_Paulo')::date::text,
    'coupon_code', cq->>'coupon_code', 'coupon_id', cq->>'coupon_id', 'slots', to_jsonb(ids));
end $$;
revoke execute on function renewal_quote_slots(uuid, uuid[], text, boolean) from public, anon, authenticated;

-- ---------- 5. fechar horário novo (prévia e reserva) ----------
create or replace function booking_quote_me(p_new int, p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  total int; per int; gross int; cq jsonb;
begin
  if not exists (select 1 from profiles where id = uid and role = 'teacher' and active) then
    raise exception 'Apenas professores podem usar cupom ao fechar horários.';
  end if;
  select count(*) + greatest(p_new, 0) into total from slots where teacher_id = uid and active;
  per := price_per_slot(total);
  gross := slots_cost_cents(total, greatest(p_new, 0));               -- só os horários NOVOS; os antigos já têm o pacote deles
  cq := apply_coupon(uid, p_code, gross, false, total, greatest(p_new, 0), 'new');
  return jsonb_build_object(
    'count', total, 'per_slot_cents', per, 'monthly_cents', gross, 'gross_cents', gross,
    'discount_cents', (cq->>'discount_cents')::int,
    'pay_cents', gross - (cq->>'discount_cents')::int,
    'coupon_code', cq->>'coupon_code');
end $$;
revoke execute on function booking_quote_me(int, text) from public, anon;
grant execute on function booking_quote_me(int, text) to authenticated;

drop function if exists book_slots(jsonb, uuid, int, text, text);
create or replace function book_slots(
  p jsonb, p_teacher uuid default null, p_amount_cents int default null,
  p_note text default null, p_coupon text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  target uuid;
  internal boolean := false;
  item jsonb;
  new_id uuid;
  new_ids uuid[] := '{}';
  new_charge uuid;
  tname text;
  aname text;
  total int;
  per int := 0;
  due int := 0;
  diff int := 0;
  disc int := 0;
  cq jsonb;
  v_coupon text := upper(trim(coalesce(p_coupon, '')));
  added int := jsonb_array_length(p);
begin
  if (p_amount_cents is not null or p_note is not null) and not is_admin() then
    raise exception 'Apenas administradores podem definir valor ou descrição.';
  end if;
  if v_coupon <> '' and p_teacher is not null then
    raise exception 'O cupom vale apenas quando o professor fecha os próprios horários.';
  end if;

  if p_teacher is null then
    target := uid;
  else
    if not is_admin() then raise exception 'Apenas administradores podem reservar para outra pessoa.'; end if;
    target := p_teacher;
    internal := (p_teacher = uid);
  end if;

  if internal then
    select name into tname from profiles where id = target and role = 'admin' and active;
  else
    select name into tname from profiles where id = target and role = 'teacher' and active;
  end if;
  if tname is null then raise exception 'Apenas professores cadastrados podem ter horários.'; end if;
  if p_amount_cents is not null and (p_amount_cents < 0 or p_amount_cents > 10000000) then
    raise exception 'Valor inválido.';
  end if;
  if added = 0 then raise exception 'Nenhum horário selecionado.'; end if;

  for item in select * from jsonb_array_elements(p) loop
    if (item->>'weekday')::int not between 1 and 6
       or (item->>'start')::time < time '09:00'
       or (item->>'start')::time > (case when (item->>'weekday')::int = 6 then time '17:00' else time '21:00' end)
       or extract(minute from (item->>'start')::time) <> 0 then
      raise exception 'Horário inválido.';
    end if;
    begin
      insert into slots (room_id, teacher_id, weekday, start_time, end_time)
      values ((item->>'room_id')::uuid, target, (item->>'weekday')::int,
              (item->>'start')::time, (item->>'start')::time + interval '1 hour')
      returning id into new_id;
      new_ids := new_ids || new_id;
      insert into slot_events (slot_id, kind, note, created_by)
      values (new_id, 'obs',
        case when p_teacher is null then 'Horário fechado.'
             when internal then 'Horário reservado pela administração (sem custo).'
             else 'Horário reservado pela administração.' end, uid);
    exception when unique_violation then
      raise exception 'Um dos horários acabou de ser ocupado. Atualize e escolha outro.';
    end;
  end loop;

  select count(*) into total from slots where teacher_id = target and active;

  if internal then
    diff := coalesce(p_amount_cents, 0);          -- administrador: sem custo, salvo valor preenchido por ele
  else
    per := price_per_slot(total);                  -- faixa de HOJE, contando todos os horários ativos
    due := slots_cost_cents(total, added);         -- paga só os horários novos, nas posições seguintes
    diff := coalesce(p_amount_cents, due);         -- admin pode definir um valor manual
  end if;

  if diff > 0 then
    if v_coupon <> '' then
      cq := apply_coupon(target, v_coupon, diff, true, total, added, 'new');
      disc := (cq->>'discount_cents')::int;
    end if;
    insert into charges (teacher_id, amount_cents, due_date, cycle, note, coupon_code, discount_cents, status, paid_at)
    values (target, diff - disc, today + 5, today::text,
            left(nullif(trim(p_note), ''), 120),
            cq->>'coupon_code', disc,
            case when diff - disc = 0 then 'paid' else 'pending' end,
            case when diff - disc = 0 then now() end)
    returning id into new_charge;
    update slots set charge_id = new_charge where id = any(new_ids);
    if cq->>'coupon_id' is not null then
      insert into coupon_uses (coupon_id, teacher_id, charge_id) values ((cq->>'coupon_id')::uuid, target, new_charge);
    end if;
  elsif v_coupon <> '' then
    raise exception 'Não há valor a cobrar para aplicar o cupom.';
  end if;

  -- O pacote de 4 semanas destes horários começa HOJE quando já está pago/liberado:
  -- reserva do administrador para um professor, ou pedido do professor que nasceu pago (cupom de 100%).
  if (not internal and is_admin()) or (new_charge is not null and diff - disc = 0) then
    update slots set paid_until = today + 27 where id = any(new_ids);
  end if;

  if p_teacher is null then
    perform notify_admins(
      'Novos horários fechados',
      tname || ' fechou ' || added || (case when added = 1 then ' horário' else ' horários' end)
        || '. Agora são ' || total || ' por semana. Valor dos novos: R$ ' || (due / 100)
        || coalesce(' (cupom ' || (cq->>'coupon_code') || ')', '') || '.');
  else
    select name into aname from profiles where id = uid;
    if internal then
      perform notify_admins(
        'Horários da administração',
        aname || ' reservou ' || added || (case when added = 1 then ' horário' else ' horários' end)
          || ' para si' || (case when diff > 0 then ', com cobrança de R$ ' || (diff / 100) else ', sem custo' end) || '.', uid);
    else
      perform notify_admins(
        'Horários reservados',
        aname || ' reservou ' || added || (case when added = 1 then ' horário' else ' horários' end)
          || ' para ' || tname || '. Agora são ' || total || ' por semana.', uid);
      perform notify_user(target, 'Horários reservados',
        'A Lyrics reservou ' || added || (case when added = 1 then ' horário' else ' horários' end)
          || ' para você. Confira na sua agenda.');
    end if;
  end if;

  return json_build_object('count', total, 'per_slot_cents', per, 'total_cents', due,
                           'charged_cents', greatest(diff - disc, 0), 'discount_cents', disc,
                           'coupon_code', cq->>'coupon_code', 'internal', internal);
end $$;
revoke execute on function book_slots(jsonb, uuid, int, text, text) from public, anon;
grant execute on function book_slots(jsonb, uuid, int, text, text) to authenticated;

-- ---------- 6. caixa e painel inicial ----------
create or replace function cash_summary() returns json
language plpgsql security definer set search_path = public as $$
declare
  goal int := 170000;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  cash int := cash_balance();
  n_slots int;
  paid_cycle boolean;
  teachers int; to_cash int; deposits int; expenses int; mine int; withdrawn int;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  select coalesce(sum(c.amount_cents), 0) into teachers from charges c join profiles p on p.id = c.teacher_id
   where c.status = 'paid' and p.role = 'teacher';
  select coalesce(sum(amount_cents) filter (where kind = 'aluno_caixa'), 0), coalesce(sum(amount_cents) filter (where kind = 'plano'), 0),
         coalesce(sum(amount_cents) filter (where kind = 'despesa'), 0), coalesce(sum(amount_cents) filter (where kind = 'aluno_meu'), 0),
         coalesce(sum(amount_cents) filter (where kind = 'retirada'), 0)
    into to_cash, deposits, expenses, mine, withdrawn from cash_ledger;
  select count(*) into n_slots from slots where teacher_id = auth.uid() and active;
  select exists (select 1 from cash_ledger where kind = 'plano'
                  and (created_at at time zone 'America/Sao_Paulo')::date > today - 28) into paid_cycle;

  return json_build_object(
    'goal_cents', goal, 'cash_cents', cash, 'reached', cash >= goal,
    'teachers_cents', teachers, 'students_to_cash_cents', to_cash, 'plan_deposits_cents', deposits, 'expenses_cents', expenses,
    'admin_balance_cents', mine - deposits - withdrawn,
    'my_slots', n_slots, 'my_plan_cents', plan_total_cents(n_slots),
    'plan_due', cash >= goal and n_slots > 0 and not paid_cycle,
    'entries', coalesce((select json_agg(json_build_object('id', l.id, 'kind', l.kind, 'amount_cents', l.amount_cents,
                                                           'note', l.note, 'at', l.created_at) order by l.created_at desc)
                         from cash_ledger l), '[]'::json));
end $$;
revoke execute on function cash_summary() from public, anon;
grant execute on function cash_summary() to authenticated;

create or replace function my_dashboard() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  m_start date := date_trunc('month', today)::date;
  m_end date := (date_trunc('month', today) + interval '1 month')::date;
  n_cycle text := to_char((date_trunc('month', today) + interval '1 month'), 'YYYY-MM');
  planned int; done int; missed int; students_n int; total int; renewed boolean;
  slots_json json;
begin
  if not exists (select 1 from profiles where id = uid and active) then
    raise exception 'Sem acesso.';
  end if;

  select count(*) into planned
  from slots s,
       generate_series(greatest(m_start, (s.created_at at time zone 'America/Sao_Paulo')::date), m_end - 1, interval '1 day') d
  where s.teacher_id = uid and s.active and extract(dow from d)::int = s.weekday;

  select count(*) filter (where e.kind = 'aula'), count(*) filter (where e.kind = 'falta')
    into done, missed
  from slot_events e join slots s on s.id = e.slot_id
  where s.teacher_id = uid and e.lesson_date >= m_start and e.lesson_date < m_end;

  select count(*) into students_n from students where owner_id = uid and active;
  select count(*) into total from slots where teacher_id = uid and active;

  select json_agg(json_build_object('id', id, 'weekday', weekday,
                                    'start', to_char(start_time, 'HH24:MI'), 'student', student)
                  order by weekday, start_time)
    into slots_json
  from slots where teacher_id = uid and active;

  renewed := exists (select 1 from charges where teacher_id = uid and cycle = n_cycle);

  return json_build_object(
    'month', to_char(today, 'YYYY-MM'), 'planned', planned, 'done', done, 'missed', missed,
    'students', students_n, 'slots', coalesce(slots_json, '[]'::json),
    'renewed', renewed, 'next_cycle', n_cycle, 'next_cents', plan_total_cents(total));
end $$;
revoke execute on function my_dashboard() from public, anon;
grant execute on function my_dashboard() to authenticated;

commit;

-- Conferência: deve mostrar 150, 290, 425, 550, 665, 770, 870 e 970 (em reais).
select n as horarios, plan_total_cents(n) / 100 as total_reais, price_per_slot(n) / 100.0 as media_por_horario
from generate_series(1, 8) n order by n;
