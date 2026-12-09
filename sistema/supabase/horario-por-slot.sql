-- Lyrics Hub — cada HORÁRIO tem o seu próprio pacote de 4 semanas.
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes TODOS os outros arquivos, inclusive v2-plano-4-semanas.sql, cupons.sql e corrigir-acentos.sql)
--
-- Regras (combinadas com o dono em 2026-11-30):
--  1. Cada horário vale 4 semanas (4 aulas), contadas do dia em que ELE foi contratado e pago. Horário novo no meio
--     do mês NÃO entra no pacote dos antigos: tem a sua própria contagem.
--  2. O preço de cada horário é a faixa do dia em que ele é contratado ou renovado, contando TODOS os horários ativos
--     do professor naquele dia: até 3 = R$ 150 · 4 a 6 = R$ 120 · 7 ou mais = R$ 100 (tabela em price_per_slot).
--     Os horários antigos mantêm o valor que já pagaram até a renovação de cada um.
--  3. Na renovação o professor escolhe quais horários renovar; cada um ganha +4 semanas a partir do SEU vencimento.
--  4. Quando um horário vence sem renovação, só ELE é liberado (os outros continuam).
--  5. profiles.plan_until continua existindo, mas agora é só o vencimento mais distante entre os horários ativos
--     (atualizado sozinho por um gatilho), para as telas antigas do administrador.
--
-- A aula adicional da "5ª semana" foi desligada: com pacotes por horário não existe mais "mês de 5 semanas".

-- ---------- 1. colunas e migração dos dados ----------
alter table slots add column if not exists paid_until date;          -- último dia pago deste horário (vazio = sem vencimento)
alter table slots add column if not exists charge_id uuid references charges(id) on delete set null; -- pedido que contratou o horário

create table if not exists charge_slots (                            -- horários que uma RENOVAÇÃO cobre
  charge_id uuid not null references charges(id) on delete cascade,
  slot_id uuid not null references slots(id) on delete cascade,
  primary key (charge_id, slot_id)
);
alter table charge_slots enable row level security;
revoke all on charge_slots from anon, authenticated;
grant all on charge_slots to service_role;

-- Quem já tinha plano: todos os horários ativos herdam o vencimento do plano de hoje.
update slots s set paid_until = p.plan_until
  from profiles p
 where p.id = s.teacher_id and p.role = 'teacher' and s.active and s.paid_until is null and p.plan_until is not null;

-- ---------- 2. plan_until = vencimento mais distante dos horários ativos ----------
create or replace function sync_plan_until() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid := coalesce(new.teacher_id, old.teacher_id); m date;
begin
  select max(paid_until) into m from slots where teacher_id = t and active and paid_until is not null;
  if m is not null then
    update profiles set plan_until = m where id = t and role = 'teacher' and plan_until is distinct from m;
  end if;
  return null;
end $$;
drop trigger if exists slots_sync_plan on slots;
create trigger slots_sync_plan after insert or update of paid_until, active on slots
  for each row execute function sync_plan_until();

-- ---------- 3. confirmar pagamento: estende SÓ os horários daquele pedido ----------
create or replace function confirm_order(p_charge uuid, p_method text default 'pix') returns void
language plpgsql security definer set search_path = public as $$
declare
  c charges%rowtype;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  if p_method not in ('pix', 'machine') then raise exception 'Forma de pagamento inválida.'; end if;
  update charges set status = 'paid', method = p_method, paid_at = now()
  where id = p_charge and status = 'pending'
  returning * into c;
  if not found then raise exception 'Pedido não encontrado ou já confirmado.'; end if;

  update profiles set active = true, pending_signup = false where id = c.teacher_id and pending_signup;

  if c.origin = 'teacher' and coalesce(c.note, '') not like 'Aula adicional%' then
    if exists (select 1 from charge_slots where charge_id = c.id) then
      -- renovação: +28 dias a partir do vencimento de cada horário (ou de hoje, se já tinha passado)
      update slots s
         set paid_until = case when s.paid_until >= today then s.paid_until + 28 else today + 27 end
       where s.active and s.id in (select slot_id from charge_slots where charge_id = c.id);
    else
      -- contratação nova: os horários deste pedido começam a contar hoje (28 dias)
      update slots set paid_until = today + 27
       where active and teacher_id = c.teacher_id
         and (charge_id = c.id or (charge_id is null and created_at = c.created_at));
    end if;
  end if;
end $$;

-- ---------- 4. renovação: o professor escolhe os horários ----------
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
  subtotal := k * per;

  -- Sem código digitado: cupom de preço promocional ainda valendo entra sozinho.
  if coalesce(trim(p_code), '') = '' then
    select * into pr from active_promo(p_uid);
    if found and pr.used < pr.cycles then
      d := k * (per - least(per, pr.cap));
      if d > 0 then
        return jsonb_build_object('count', k, 'active_count', n, 'per_slot_cents', per, 'subtotal_cents', subtotal,
          'discount_cents', d, 'total_cents', subtotal - d, 'cycle', (now() at time zone 'America/Sao_Paulo')::date::text,
          'coupon_code', pr.code, 'coupon_id', null::text, 'promo_auto', true, 'slots', to_jsonb(ids));
      end if;
    end if;
  end if;

  cq := apply_coupon(p_uid, p_code, subtotal, p_lock);
  return jsonb_build_object('count', k, 'active_count', n, 'per_slot_cents', per, 'subtotal_cents', subtotal,
    'discount_cents', (cq->>'discount_cents')::int, 'total_cents', subtotal - (cq->>'discount_cents')::int,
    'cycle', (now() at time zone 'America/Sao_Paulo')::date::text,
    'coupon_code', cq->>'coupon_code', 'coupon_id', cq->>'coupon_id', 'slots', to_jsonb(ids));
end $$;
revoke execute on function renewal_quote_slots(uuid, uuid[], text, boolean) from public, anon, authenticated;

create or replace function renewal_quote_slots_me(p_slots uuid[], p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'teacher' and active) then
    raise exception 'Apenas professores podem renovar.';
  end if;
  return renewal_quote_slots(auth.uid(), p_slots, p_code, false);
end $$;
revoke execute on function renewal_quote_slots_me(uuid[], text) from public, anon;
grant execute on function renewal_quote_slots_me(uuid[], text) to authenticated;

create or replace function renew_slots(p_slots uuid[], p_code text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  tname text; q jsonb; tot int; new_charge uuid; ids uuid[];
begin
  select name into tname from profiles where id = uid and role = 'teacher' and active;
  if tname is null then raise exception 'Apenas professores podem renovar.'; end if;

  q := renewal_quote_slots(uid, p_slots, p_code, true);
  tot := (q->>'total_cents')::int;
  select array_agg(x::uuid) into ids from jsonb_array_elements_text(q->'slots') x;

  insert into charges (teacher_id, amount_cents, due_date, cycle, note, coupon_code, discount_cents, status, paid_at)
  values (uid, tot, today + 5, q->>'cycle',
          'Renovação do plano · ' || (q->>'count') || (case when (q->>'count')::int = 1 then ' horário' else ' horários' end)
            || coalesce(' · cupom ' || (q->>'coupon_code'), ''),
          q->>'coupon_code', (q->>'discount_cents')::int,
          case when tot = 0 then 'paid' else 'pending' end,
          case when tot = 0 then now() end)
  returning id into new_charge;

  insert into charge_slots (charge_id, slot_id) select new_charge, unnest(ids);

  if q->>'coupon_id' is not null then
    insert into coupon_uses (coupon_id, teacher_id, charge_id) values ((q->>'coupon_id')::uuid, uid, new_charge);
  end if;

  -- Cobrança de R$ 0 (cupom de 100%) já nasce paga: estende os horários na hora.
  if tot = 0 then
    update slots s set paid_until = case when s.paid_until >= today then s.paid_until + 28 else today + 27 end
     where s.active and s.id = any(ids);
  end if;

  perform notify_admins('Renovação de horários',
    tname || ' pediu a renovação de ' || (q->>'count') || (case when (q->>'count')::int = 1 then ' horário' else ' horários' end)
      || ' por mais 4 semanas: R$ ' || (tot / 100) || coalesce(' (cupom ' || (q->>'coupon_code') || ')', '') || '.');

  return json_build_object('count', (q->>'count')::int, 'subtotal_cents', (q->>'subtotal_cents')::int,
                           'discount_cents', (q->>'discount_cents')::int, 'total_cents', tot, 'cycle', q->>'cycle');
end $$;
revoke execute on function renew_slots(uuid[], text) from public, anon;
grant execute on function renew_slots(uuid[], text) to authenticated;

-- Versões antigas (renovar TUDO de uma vez) continuam funcionando, agora por cima dos horários.
create or replace function renewal_quote_me(p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'teacher' and active) then
    raise exception 'Apenas professores podem renovar.';
  end if;
  return renewal_quote_slots(auth.uid(), array(select id from slots where teacher_id = auth.uid() and active), p_code, false);
end $$;
revoke execute on function renewal_quote_me(text) from public, anon;
grant execute on function renewal_quote_me(text) to authenticated;

create or replace function renew_plan(p_code text default null) returns json
language sql security definer set search_path = public as $$
  select renew_slots(array(select id from slots where teacher_id = auth.uid() and active), p_code);
$$;
revoke execute on function renew_plan(text) from public, anon;
grant execute on function renew_plan(text) to authenticated;

-- ---------- 5. fechar horário novo: paga só o horário novo, na faixa do dia ----------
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
  gross := greatest(p_new, 0) * per;               -- só os horários NOVOS; os antigos já têm o pacote deles
  cq := apply_coupon(uid, p_code, gross);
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
    due := added * per;                            -- paga só os horários novos
    diff := coalesce(p_amount_cents, due);         -- admin pode definir um valor manual
  end if;

  if diff > 0 then
    if v_coupon <> '' then
      cq := apply_coupon(target, v_coupon, diff, true);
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

-- A reserva do administrador já define o vencimento de cada horário; esta função antiga não faz mais nada.
create or replace function ensure_plan(p_teacher uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
end $$;

-- ---------- 6. fila do administrador: mostra os horários de cada pedido ----------
create or replace function pending_orders() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  return coalesce((
    select json_agg(o order by o.created_at) from (
      select c.id, p.name as teacher, p.email, p.phone, p.pending_signup as signup,
             c.amount_cents, c.discount_cents, c.coupon_code, c.note, c.created_at, c.cycle,
             case when c.note like 'Renovação do plano%' then 'renovacao'
                  when c.note like 'Aula adicional%' then 'adicional'
                  else 'novo' end as kind,
             coalesce((select json_agg(json_build_object('weekday', s.weekday, 'start', to_char(s.start_time, 'HH24:MI'))
                                       order by s.weekday, s.start_time)
                       from slots s
                       where s.active and (
                             s.charge_id = c.id
                          or s.id in (select slot_id from charge_slots where charge_id = c.id)
                          or (s.charge_id is null and s.teacher_id = c.teacher_id and s.created_at = c.created_at))), '[]'::json) as slots
      from charges c join profiles p on p.id = c.teacher_id
      where c.origin = 'teacher' and c.status = 'pending'
    ) o), '[]'::json);
end $$;

-- ---------- 7. vencimento: libera só o horário que venceu ----------
create or replace function expire_plans() returns json
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  n_slots int; n_orders int;
begin
  if auth.uid() is not null and not is_admin() then raise exception 'Apenas administradores.'; end if;

  with ended as (
    update slots set active = false, ended_at = now()
    where active and paid_until is not null and paid_until < today
    returning 1)
  select count(*) into n_slots from ended;

  with old as (
    select c.id, c.teacher_id, c.created_at from charges c join profiles p on p.id = c.teacher_id
    where c.origin = 'teacher' and c.status = 'pending' and p.pending_signup and c.created_at < now() - interval '3 days'),
  del_slots as (delete from slots where (teacher_id, created_at) in (select teacher_id, created_at from old) returning 1),
  del_uses as (delete from coupon_uses where charge_id in (select id from old) returning 1),
  del_charges as (delete from charges where id in (select id from old) returning teacher_id),
  upd as (update profiles set pending_signup = false where id in (select teacher_id from del_charges) returning 1)
  select count(*) into n_orders from del_charges;

  return json_build_object('horarios_liberados', n_slots, 'cadastros_cancelados', n_orders);
end $$;
revoke execute on function expire_plans() from public, anon;
grant execute on function expire_plans() to authenticated;

-- ---------- 8. situação do professor: agora com o vencimento de cada horário ----------
create or replace function my_plan() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  pu date;
begin
  select plan_until into pu from profiles where id = uid;
  return json_build_object(
    'plan_until', pu,
    'expired', pu is not null and pu < today,
    'has_slots', exists (select 1 from slots where teacher_id = uid and active),
    'slots', coalesce((
      select json_agg(json_build_object(
        'id', s.id, 'weekday', s.weekday, 'start', to_char(s.start_time, 'HH24:MI'), 'student', s.student,
        'paid_until', s.paid_until,
        'renewal_pending', exists (select 1 from charge_slots cs join charges c on c.id = cs.charge_id
                                    where cs.slot_id = s.id and c.status = 'pending'),
        'awaiting_payment', s.paid_until is null and exists (
            select 1 from charges c where c.status = 'pending' and c.origin = 'teacher' and c.teacher_id = s.teacher_id
               and (c.id = s.charge_id or (s.charge_id is null and c.created_at = s.created_at)))
      ) order by s.weekday, s.start_time)
      from slots s where s.teacher_id = uid and s.active), '[]'::json));
end $$;
revoke execute on function my_plan() from public, anon;
grant execute on function my_plan() to authenticated;

-- ---------- 9. aula adicional da "5ª semana": desligada ----------
create or replace function extra_lessons() returns json
language sql stable security definer set search_path = public as $$
  select '[]'::json;
$$;
revoke execute on function extra_lessons() from public, anon;
grant execute on function extra_lessons() to authenticated;
