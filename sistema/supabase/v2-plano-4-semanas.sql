-- Lyrics Hub — versão 2: plano de 4 semanas, horário avulso e relatório mensal.
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes todos os arquivos anteriores, até cadastro.sql e cupons.sql)
--
-- ATENÇÃO: este arquivo foi escrito junto com a nova versão do app, mas AINDA NÃO FOI EXECUTADO
-- no seu Supabase. Rode primeiro num projeto de teste (ou confira o resultado depois de rodar).
-- O app novo chama estas funções: ensure_plan, taken_on, book_avulso, delete_avulso, monthly_report.
--
-- Resumo do que muda:
--  1. O plano vale 4 SEMANAS (28 dias) contadas do dia em que o pagamento é confirmado (não do começo do mês).
--  2. Renovação: soma mais 28 dias ao fim do plano vigente (ou começa hoje, se já venceu).
--  3. Reserva do admin para um professor abre o plano de 4 semanas (ensure_plan).
--  4. Horário avulso: reserva de um dia só (ensaio, aluguel), sem plano.
--  5. Relatório mensal da sala para o administrador (PDF gerado pelo app).

-- ---------- 1. confirmar pagamento: plano de 28 dias a partir de hoje ----------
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

  -- 4 semanas: se o plano ainda vale, soma mais 28 dias ao fim dele; senão, começa hoje (hoje + 27 = 28 dias).
  update profiles
     set plan_until = case when plan_until is not null and plan_until >= today then plan_until + 28
                           else today + 27 end
   where id = c.teacher_id and c.origin = 'teacher' and coalesce(c.note, '') not like 'Aula adicional%';
end $$;

-- ---------- 2. renovação em ciclos de 4 semanas ----------
-- "cycle" passa a guardar a data em que o novo período começa (AAAA-MM-DD), em vez do mês.
create or replace function renewal_quote(p_uid uuid, p_code text, p_lock boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  pu date;
  period_start date;
  total int; per int; subtotal int;
  cq jsonb;
  pr record;
  d int;
begin
  select plan_until into pu from profiles where id = p_uid;
  period_start := case when pu is not null and pu >= today then pu + 1 else today end;
  select count(*) into total from slots where teacher_id = p_uid and active;
  if total = 0 then raise exception 'Você ainda não tem horários para renovar.'; end if;
  per := price_per_slot(total);
  subtotal := total * per;

  -- Sem código digitado: se o professor tem um cupom de preço ainda valendo, ele entra sozinho na renovação.
  if coalesce(trim(p_code), '') = '' then
    select * into pr from active_promo(p_uid);
    if found and pr.used < pr.cycles then
      d := total * (per - least(per, pr.cap));
      if d > 0 then
        return jsonb_build_object(
          'count', total, 'per_slot_cents', per, 'subtotal_cents', subtotal,
          'discount_cents', d, 'total_cents', subtotal - d, 'cycle', period_start::text,
          'coupon_code', pr.code, 'coupon_id', null::text, 'promo_auto', true);
      end if;
    end if;
  end if;

  cq := apply_coupon(p_uid, p_code, subtotal, p_lock);
  return jsonb_build_object(
    'count', total, 'per_slot_cents', per, 'subtotal_cents', subtotal,
    'discount_cents', (cq->>'discount_cents')::int,
    'total_cents', subtotal - (cq->>'discount_cents')::int,
    'cycle', period_start::text,
    'coupon_code', cq->>'coupon_code', 'coupon_id', cq->>'coupon_id');
end $$;
revoke execute on function renewal_quote(uuid, text, boolean) from public, anon, authenticated;

create or replace function renew_plan(p_code text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  tname text;
  q jsonb;
  n_cycle text;
  new_charge uuid;
  tot int;
begin
  select name into tname from profiles where id = uid and role = 'teacher' and active;
  if tname is null then raise exception 'Apenas professores podem renovar o plano.'; end if;

  q := renewal_quote(uid, p_code, true);
  n_cycle := q->>'cycle';
  tot := (q->>'total_cents')::int;
  if exists (select 1 from charges where teacher_id = uid and cycle = n_cycle) then
    raise exception 'Este período do plano já foi renovado.';
  end if;

  insert into charges (teacher_id, amount_cents, due_date, cycle, note, coupon_code, discount_cents, status, paid_at)
  values (uid, tot, today + 5, n_cycle,
          'Renovação do plano' || coalesce(' · cupom ' || (q->>'coupon_code'), ''),
          q->>'coupon_code', (q->>'discount_cents')::int,
          case when tot = 0 then 'paid' else 'pending' end,
          case when tot = 0 then now() end)
  returning id into new_charge;

  if q->>'coupon_id' is not null then
    insert into coupon_uses (coupon_id, teacher_id, charge_id) values ((q->>'coupon_id')::uuid, uid, new_charge);
  end if;

  -- Cobrança de R$ 0 (cupom de 100%) já nasce paga: estende o plano na hora.
  if tot = 0 then
    update profiles
       set plan_until = case when plan_until is not null and plan_until >= today then plan_until + 28 else today + 27 end
     where id = uid;
  end if;

  perform notify_admins('Plano renovado',
    tname || ' pediu a renovação por mais 4 semanas: ' || (q->>'count') || ' por semana, R$ ' || (tot / 100)
      || coalesce(' (cupom ' || (q->>'coupon_code') || ')', '') || '.');

  return json_build_object('count', (q->>'count')::int, 'subtotal_cents', (q->>'subtotal_cents')::int,
                           'discount_cents', (q->>'discount_cents')::int, 'total_cents', tot, 'cycle', n_cycle);
end $$;
revoke execute on function renew_plan(text) from public, anon;
grant execute on function renew_plan(text) to authenticated;

-- ---------- 3. reserva do admin para um professor: abre o plano de 4 semanas ----------
-- Só abre se o professor ainda não tem um plano vigente (não estende planos em andamento).
create or replace function ensure_plan(p_teacher uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  update profiles set plan_until = today + 27
   where id = p_teacher and role = 'teacher' and (plan_until is null or plan_until < today);
end $$;
revoke execute on function ensure_plan(uuid) from public, anon;
grant execute on function ensure_plan(uuid) to authenticated;

-- ---------- 4. horário avulso (um dia só, sem plano) ----------
create table if not exists avulsos (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms(id),
  date date not null,
  start_time time not null,
  end_time time not null,
  who text not null,
  note text,
  amount_cents int not null default 0 check (amount_cents >= 0),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists avulsos_no_double_booking on avulsos (room_id, date, start_time);

alter table avulsos enable row level security;
drop policy if exists avulsos_admin on avulsos;
create policy avulsos_admin on avulsos for all using (is_admin()) with check (is_admin());
grant select, insert, update, delete on avulsos to authenticated;
grant all on avulsos to service_role;

-- Um horário fixo novo não pode cair num avulso que já está marcado nas próximas 4 semanas.
create or replace function slots_check_avulso() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.active and exists (
    select 1 from avulsos a
    where a.room_id = new.room_id and a.start_time = new.start_time
      and extract(dow from a.date)::int = new.weekday
      and a.date between today and today + 27) then
    raise exception 'Este horário tem uma reserva avulsa nos próximos dias. Escolha outro.';
  end if;
  return new;
end $$;
drop trigger if exists slots_check_avulso on slots;
create trigger slots_check_avulso before insert on slots for each row execute function slots_check_avulso();

-- Horários ocupados numa data (fixos daquele dia da semana + avulsos). Só administradores.
create or replace function taken_on(p_date date) returns json
language plpgsql security definer set search_path = public stable as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  return coalesce((
    select json_agg(to_char(t, 'HH24:MI')) from (
      select start_time as t from slots where active and weekday = extract(dow from p_date)::int
      union
      select start_time from avulsos where date = p_date) x), '[]'::json);
end $$;
revoke execute on function taken_on(date) from public, anon;
grant execute on function taken_on(date) to authenticated;

-- p_starts = ["19:00", "20:00"]; p_amount_cents = valor total (vazio = sem cobrança).
create or replace function book_avulso(p_date date, p_starts jsonb, p_who text, p_note text default null, p_amount_cents int default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  wd int := extract(dow from p_date)::int;
  room uuid;
  st text;
  n int := 0;
  total int := coalesce(p_amount_cents, 0);
  per int;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  if p_date < today then raise exception 'Escolha uma data de hoje em diante.'; end if;
  if wd = 0 then raise exception 'A sala não abre aos domingos.'; end if;
  if coalesce(trim(p_who), '') = '' then raise exception 'Informe quem vai usar a sala.'; end if;
  if jsonb_array_length(p_starts) = 0 then raise exception 'Escolha ao menos um horário.'; end if;
  select id into room from rooms order by name limit 1;
  per := total / jsonb_array_length(p_starts);

  for st in select jsonb_array_elements_text(p_starts) loop
    if st::time < time '09:00' or st::time > (case when wd = 6 then time '17:00' else time '21:00' end) then
      raise exception 'A sala não funciona às %.', st;
    end if;
    if exists (select 1 from slots where active and room_id = room and weekday = wd and start_time = st::time) then
      raise exception 'O horário das % já é de um professor nesse dia.', st;
    end if;
    begin
      insert into avulsos (room_id, date, start_time, end_time, who, note, amount_cents, created_by)
      values (room, p_date, st::time, st::time + interval '1 hour', trim(p_who), nullif(trim(p_note), ''), per, uid);
    exception when unique_violation then
      raise exception 'O horário das % acabou de ser ocupado. Atualize e escolha outro.', st;
    end;
    n := n + 1;
  end loop;

  if total > 0 then
    insert into charges (teacher_id, amount_cents, due_date, cycle, note, origin)
    values (uid, total, p_date, to_char(p_date, 'YYYY-MM'),
            'Horário avulso · ' || to_char(p_date, 'DD/MM') || ' · ' || trim(p_who) || coalesce(' · ' || nullif(trim(p_note), ''), ''),
            'admin');
  end if;

  return json_build_object('count', n, 'charged_cents', total);
end $$;
revoke execute on function book_avulso(date, jsonb, text, text, int) from public, anon;
grant execute on function book_avulso(date, jsonb, text, text, int) to authenticated;

create or replace function delete_avulso(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  delete from avulsos where id = p_id;
end $$;
revoke execute on function delete_avulso(uuid) from public, anon;
grant execute on function delete_avulso(uuid) to authenticated;

-- ---------- 5. relatório mensal da sala (administradores) ----------
-- p_month = 'AAAA-MM'. O app transforma este JSON em PDF.
create or replace function monthly_report(p_month text) returns json
language plpgsql security definer set search_path = public as $$
declare
  m_start date := to_date(p_month || '-01', 'YYYY-MM-DD');
  m_end date := (to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month')::date;
  result json;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;

  select json_build_object(
    'month', p_month,
    'generated_at', now(),
    'room', json_build_object(
      'capacity', 74,
      'occupied', (select count(*) from slots where active),
      'by_weekday', (select json_agg((select count(*) from slots s where s.active and s.weekday = d) order by d)
                     from generate_series(0, 6) d)),
    'lessons', json_build_object(
      'done', (select count(*) from slot_events where kind = 'aula' and lesson_date >= m_start and lesson_date < m_end),
      'missed', (select count(*) from slot_events where kind = 'falta' and lesson_date >= m_start and lesson_date < m_end),
      'by_teacher', coalesce((
        select json_agg(json_build_object('teacher', p.name,
          'slots', (select count(*) from slots s where s.teacher_id = p.id and s.active),
          'done', (select count(*) from slot_events e join slots s on s.id = e.slot_id
                    where s.teacher_id = p.id and e.kind = 'aula' and e.lesson_date >= m_start and e.lesson_date < m_end),
          'missed', (select count(*) from slot_events e join slots s on s.id = e.slot_id
                      where s.teacher_id = p.id and e.kind = 'falta' and e.lesson_date >= m_start and e.lesson_date < m_end))
          order by p.name)
        from profiles p where p.role = 'teacher' and p.active), '[]'::json)),
    'finance', json_build_object(
      'received_cents', coalesce((select sum(amount_cents) from charges
                                   where status = 'paid' and paid_at >= m_start and paid_at < m_end), 0),
      'pending_cents', coalesce((select sum(amount_cents) from charges
                                  where status <> 'paid' and created_at >= m_start and created_at < m_end), 0),
      'discount_cents', coalesce((select sum(discount_cents) from charges
                                   where created_at >= m_start and created_at < m_end), 0),
      'charges', coalesce((
        select json_agg(json_build_object('teacher', p.name, 'note', c.note, 'cents', c.amount_cents,
                                          'status', c.status, 'method', c.method, 'due', c.due_date)
                        order by c.created_at)
        from charges c join profiles p on p.id = c.teacher_id
        where (c.created_at >= m_start and c.created_at < m_end) or (c.paid_at >= m_start and c.paid_at < m_end)), '[]'::json)),
    'coupons', coalesce((
      select json_agg(json_build_object('code', k.code, 'uses', k.uses, 'discount_cents', k.disc))
      from (select ch.coupon_code as code, count(*) as uses, coalesce(sum(ch.discount_cents), 0) as disc
            from charges ch
            where ch.coupon_code is not null and ch.created_at >= m_start and ch.created_at < m_end
            group by ch.coupon_code) k), '[]'::json),
    'avulsos', coalesce((
      select json_agg(json_build_object('date', a.date, 'start', to_char(a.start_time, 'HH24:MI'), 'who', a.who,
                                        'note', a.note, 'cents', a.amount_cents) order by a.date, a.start_time)
      from avulsos a where a.date >= m_start and a.date < m_end), '[]'::json),
    'cash', cash_report(p_month),
    'teachers', coalesce((
      select json_agg(json_build_object('name', p.name, 'plan_until', p.plan_until,
                                        'slots', (select count(*) from slots s where s.teacher_id = p.id and s.active))
                      order by p.name)
      from profiles p where p.role = 'teacher' and p.active), '[]'::json)
  ) into result;

  return result;
end $$;
revoke execute on function monthly_report(text) from public, anon;
grant execute on function monthly_report(text) to authenticated;

-- ---------- 6. caixa da sala ----------
-- O caixa é ACUMULADO (não zera na virada do mês). Meta: R$ 1.700 (se mudar, mude também CASH_GOAL_CENTS em src/config.ts).
--  Entra no caixa: planos pagos pelos professores + dinheiro dos alunos do administrador enquanto o caixa está
--  abaixo da meta ('aluno_caixa') + depósito do plano do administrador depois da meta ('plano').
--  Sai do caixa: despesas da sala ('despesa').
--  Saldo do administrador: alunos dele depois da meta ('aluno_meu') − plano depositado − retiradas.
create table if not exists cash_ledger (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('aluno_caixa', 'aluno_meu', 'plano', 'retirada', 'despesa')),
  amount_cents int not null check (amount_cents > 0),
  note text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
alter table cash_ledger enable row level security;
drop policy if exists cash_ledger_admin on cash_ledger;
create policy cash_ledger_admin on cash_ledger for select using (is_admin());
grant select on cash_ledger to authenticated;
grant all on cash_ledger to service_role;

-- Caixa até um instante (sem p_until = agora).
create or replace function cash_balance(p_until timestamptz default null) returns int
language sql security definer set search_path = public stable as $$
  select (coalesce((select sum(c.amount_cents) from charges c join profiles p on p.id = c.teacher_id
                     where c.status = 'paid' and p.role = 'teacher' and (p_until is null or c.paid_at < p_until)), 0)
        + coalesce((select sum(case when l.kind in ('aluno_caixa', 'plano') then l.amount_cents
                                    when l.kind = 'despesa' then -l.amount_cents else 0 end)
                     from cash_ledger l where p_until is null or l.created_at < p_until), 0))::int
$$;
revoke execute on function cash_balance(timestamptz) from public, anon, authenticated;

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
    'my_slots', n_slots, 'my_plan_cents', n_slots * price_per_slot(n_slots),
    'plan_due', cash >= goal and n_slots > 0 and not paid_cycle,
    'entries', coalesce((select json_agg(json_build_object('id', l.id, 'kind', l.kind, 'amount_cents', l.amount_cents,
                                                           'note', l.note, 'at', l.created_at) order by l.created_at desc)
                         from cash_ledger l), '[]'::json));
end $$;
revoke execute on function cash_summary() from public, anon;
grant execute on function cash_summary() to authenticated;

-- p_action: 'aluno' (o servidor decide: caixa ou administrador), 'plano', 'retirada' ou 'despesa'.
create or replace function add_cash_entry(p_action text, p_amount_cents int, p_note text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  goal int := 170000;
  s json := cash_summary();   -- também confere que quem chama é administrador
  cash int := (s->>'cash_cents')::int;
  k text;
  amount int := p_amount_cents;
  rec cash_ledger%rowtype;
begin
  if amount is null or amount <= 0 then raise exception 'Informe um valor maior que zero.'; end if;
  if p_action = 'aluno' then
    k := case when cash >= goal then 'aluno_meu' else 'aluno_caixa' end;
  elsif p_action = 'plano' then
    if not (s->>'plan_due')::boolean then raise exception 'O plano deste ciclo não está pendente.'; end if;
    k := 'plano'; amount := (s->>'my_plan_cents')::int;   -- o valor do plano vem do servidor
  elsif p_action = 'retirada' then
    if amount > (s->>'admin_balance_cents')::int then raise exception 'A retirada é maior que o seu saldo.'; end if;
    k := 'retirada';
  elsif p_action = 'despesa' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Descreva a despesa.'; end if;
    k := 'despesa';
  else
    raise exception 'Ação inválida.';
  end if;
  insert into cash_ledger (kind, amount_cents, note, created_by) values (k, amount, nullif(trim(p_note), ''), auth.uid())
  returning * into rec;
  return json_build_object('id', rec.id, 'kind', rec.kind, 'amount_cents', rec.amount_cents, 'note', rec.note, 'at', rec.created_at);
end $$;
revoke execute on function add_cash_entry(text, int, text) from public, anon;
grant execute on function add_cash_entry(text, int, text) to authenticated;

-- Parte do relatório mensal: saldo no início e no fim, entradas, despesas e o que é do administrador.
create or replace function cash_report(p_month text) returns json
language plpgsql security definer set search_path = public as $$
declare
  m_start timestamptz := to_date(p_month || '-01', 'YYYY-MM-DD') at time zone 'America/Sao_Paulo';
  m_end timestamptz := (to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month') at time zone 'America/Sao_Paulo';
  in_teachers int; in_students int; in_plan int; out_exp int; kept int; withdrawn int; bal int;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  select coalesce(sum(c.amount_cents), 0) into in_teachers from charges c join profiles p on p.id = c.teacher_id
   where c.status = 'paid' and p.role = 'teacher' and c.paid_at >= m_start and c.paid_at < m_end;
  select coalesce(sum(amount_cents) filter (where kind = 'aluno_caixa'), 0), coalesce(sum(amount_cents) filter (where kind = 'plano'), 0),
         coalesce(sum(amount_cents) filter (where kind = 'despesa'), 0), coalesce(sum(amount_cents) filter (where kind = 'aluno_meu'), 0),
         coalesce(sum(amount_cents) filter (where kind = 'retirada'), 0)
    into in_students, in_plan, out_exp, kept, withdrawn from cash_ledger where created_at >= m_start and created_at < m_end;
  select coalesce(sum(amount_cents) filter (where kind = 'aluno_meu'), 0) - coalesce(sum(amount_cents) filter (where kind = 'plano'), 0)
         - coalesce(sum(amount_cents) filter (where kind = 'retirada'), 0) into bal from cash_ledger;

  return json_build_object(
    'opening_cents', cash_balance(m_start), 'closing_cents', cash_balance(m_end),
    'in_teachers_cents', in_teachers, 'in_students_cents', in_students, 'in_plan_cents', in_plan, 'out_expenses_cents', out_exp,
    'admin_kept_cents', kept, 'admin_withdrawn_cents', withdrawn, 'admin_balance_cents', bal,
    'entries', coalesce((select json_agg(json_build_object('id', l.id, 'kind', l.kind, 'amount_cents', l.amount_cents,
                                                           'note', l.note, 'at', l.created_at) order by l.created_at)
                         from cash_ledger l where l.created_at >= m_start and l.created_at < m_end), '[]'::json));
end $$;
revoke execute on function cash_report(text) from public, anon;
grant execute on function cash_report(text) to authenticated;

-- ---------- 7. aula adicional (5ª semana do mês) ----------
-- O professor só contrata plano. Quando a próxima aula depois do fim do plano cai na 5ª ocorrência do dia da semana
-- no mês (dia 29 em diante), ele pode contratar essa aula a mais por 1/4 do valor do plano do horário.
-- A aula adicional vira um pedido (como os outros) e reserva o horário naquele dia (tabela avulsos).
alter table avulsos add column if not exists charge_id uuid references charges(id) on delete cascade;

create or replace function extra_lessons() returns json
language plpgsql security definer set search_path = public stable as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  pu date;
  n int;
  cents int;
begin
  select plan_until into pu from profiles where id = uid and role = 'teacher' and active;
  if pu is null or pu < today then return '[]'::json; end if;
  -- Pediu a renovação: o plano novo já cobre essas datas, então a aula adicional deixa de ser oferecida.
  if exists (select 1 from charges where teacher_id = uid and status = 'pending' and note like 'Renovação do plano%') then
    return '[]'::json;
  end if;
  select count(*) into n from slots where teacher_id = uid and active;
  if n = 0 then return '[]'::json; end if;
  cents := round(price_per_slot(n) / 4.0)::int;

  return coalesce((
    select json_agg(json_build_object('date', x.d, 'weekday', x.wd, 'start', x.st, 'cents', cents) order by x.d, x.st)
    from (
      select (pu + (((s.weekday - extract(dow from pu)::int + 6) % 7) + 1)) as d, s.weekday as wd, to_char(s.start_time, 'HH24:MI') as st, s.start_time
      from slots s where s.teacher_id = uid and s.active) x
    where extract(day from x.d) >= 29
      and not exists (select 1 from avulsos a where a.date = x.d and a.start_time = x.start_time)
      and not exists (select 1 from slots o where o.active and o.teacher_id <> uid
                      and o.weekday = x.wd and o.start_time = x.start_time)), '[]'::json);
end $$;
revoke execute on function extra_lessons() from public, anon;
grant execute on function extra_lessons() to authenticated;

create or replace function buy_extra_lesson(p_date date, p_start text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tname text;
  room uuid;
  item json;
  cents int;
  new_charge uuid;
begin
  select name into tname from profiles where id = uid and role = 'teacher' and active;
  if tname is null then raise exception 'Apenas professores podem contratar aula adicional.'; end if;

  select e into item from json_array_elements(extra_lessons()) e
   where (e->>'date')::date = p_date and e->>'start' = p_start limit 1;
  if item is null then raise exception 'Esta aula adicional não está mais disponível.'; end if;
  cents := (item->>'cents')::int;
  select id into room from rooms order by name limit 1;

  insert into charges (teacher_id, amount_cents, due_date, cycle, note, status, origin)
  values (uid, cents, (now() at time zone 'America/Sao_Paulo')::date + 5, to_char(p_date, 'YYYY-MM'),
          'Aula adicional · ' || to_char(p_date, 'DD/MM') || ' ' || p_start, 'pending', 'teacher')
  returning id into new_charge;

  insert into avulsos (room_id, date, start_time, end_time, who, note, amount_cents, created_by, charge_id)
  values (room, p_date, p_start::time, p_start::time + interval '1 hour', tname, 'Aula adicional', cents, uid, new_charge);

  perform notify_admins('Aula adicional', tname || ' pediu uma aula adicional em ' || to_char(p_date, 'DD/MM') || ' às ' || p_start
    || ': R$ ' || (cents / 100) || '.');
  return json_build_object('cents', cents);
end $$;
revoke execute on function buy_extra_lesson(date, text) from public, anon;
grant execute on function buy_extra_lesson(date, text) to authenticated;

-- Fila do administrador: agora também mostra o tipo "adicional".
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
                       where s.teacher_id = c.teacher_id and s.created_at = c.created_at and s.active), '[]'::json) as slots
      from charges c join profiles p on p.id = c.teacher_id
      where c.origin = 'teacher' and c.status = 'pending'
    ) o), '[]'::json);
end $$;

-- Recusar um pedido também cancela a aula adicional reservada.
create or replace function reject_order(p_charge uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c charges%rowtype;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  select * into c from charges where id = p_charge and origin = 'teacher' and status = 'pending' for update;
  if not found then raise exception 'Pedido não encontrado ou já confirmado.'; end if;

  delete from avulsos where charge_id = c.id;
  delete from slots where teacher_id = c.teacher_id and created_at = c.created_at;
  delete from coupon_uses where charge_id = c.id;
  delete from charges where id = c.id;
  update profiles set pending_signup = false where id = c.teacher_id and pending_signup;
end $$;

-- ---------- 8. cupom de preço promocional (vale por vários planos) ----------
-- Novo tipo de cupom 'price': em `value` fica o preço máximo por horário, em centavos (ex.: 12000 = R$ 120).
-- Reduz só quem paga mais que isso: 1 a 3 horários (R$ 150) caem para R$ 120; 4 a 6 (R$ 120) e mais de 6 (R$ 100) seguem a tabela.
-- `cycles` = por quantos planos de 4 semanas vale (o primeiro + as renovações). Nas renovações o preço entra sozinho,
-- sem digitar o código e sem olhar validade/limite de usos do cupom (esses só valem para a ENTRADA do professor).
-- Passou dos `cycles` planos: o professor paga o preço cheio da tabela.
-- Quantos planos o professor já usou = quantas cobranças dele têm o código do cupom (recusar o pedido apaga a cobrança e devolve o plano).
alter table coupons add column if not exists cycles int not null default 1 check (cycles between 1 and 12);
alter table coupons drop constraint if exists coupons_kind_check;
alter table coupons add constraint coupons_kind_check check (kind in ('percent', 'fixed', 'price'));

-- Descobre quantos horários formam um pedido completo de valor p_base (n × preço por horário daquele patamar).
create or replace function slots_for_base(p_base int) returns int
language plpgsql stable set search_path = public as $$
declare n int;
begin
  for n in 1..300 loop
    if n * price_per_slot(n) = p_base then return n; end if;
  end loop;
  return null;
end $$;
revoke execute on function slots_for_base(int) from public, anon, authenticated;

-- Regra do cupom (a mesma de antes, agora com o tipo 'price').
create or replace function apply_coupon(p_uid uuid, p_code text, p_base int, p_lock boolean default false) returns jsonb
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
    n := slots_for_base(p_base);
    if n is null then raise exception 'Este cupom só vale para o plano completo.'; end if;
    per := price_per_slot(n);
    disc := n * (per - least(per, cp.value));
    if disc <= 0 then raise exception 'Este cupom não dá desconto para essa quantidade de horários.'; end if;
  else
    disc := case cp.kind when 'percent' then p_base * cp.value / 100 else least(cp.value, p_base) end;
  end if;
  return jsonb_build_object('coupon_id', cp.id, 'coupon_code', cp.code, 'discount_cents', disc);
end $$;
revoke execute on function apply_coupon(uuid, text, int, boolean) from public, anon, authenticated;

-- Promoção de preço do professor: o cupom 'price' que ele já usou e quantos planos já consumiu.
create or replace function active_promo(p_uid uuid) returns table (code text, cap int, cycles int, used int)
language sql stable security definer set search_path = public as $$
  select cp.code, cp.value, cp.cycles,
         (select count(*)::int from charges ch where ch.teacher_id = p_uid and ch.coupon_code = cp.code)
  from coupon_uses cu join coupons cp on cp.id = cu.coupon_id
  where cu.teacher_id = p_uid and cp.kind = 'price'
  order by cu.created_at desc limit 1
$$;
revoke execute on function active_promo(uuid) from public, anon, authenticated;

-- Para o aviso na tela inicial do professor: "o cupom vale para mais N renovações".
create or replace function my_promo() returns json
language plpgsql security definer set search_path = public as $$
declare
  pr record;
begin
  select * into pr from active_promo(auth.uid());
  if not found then return null; end if;
  return json_build_object('code', pr.code, 'cap_cents', pr.cap, 'cycles', pr.cycles, 'used', pr.used,
                           'remaining', greatest(pr.cycles - pr.used, 0));
end $$;
revoke execute on function my_promo() from public, anon;
grant execute on function my_promo() to authenticated;

-- ---------- 9. professor excluído leva os alunos junto ----------
-- Quando um professor é desligado (active vira false), os alunos dele são arquivados na hora: somem das listas e da contagem.
create or replace function teacher_deactivated() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update students set active = false where owner_id = new.id and active;
  return new;
end $$;
drop trigger if exists teacher_deactivated_trg on profiles;
create trigger teacher_deactivated_trg after update of active on profiles
  for each row when (old.active and not new.active and new.role = 'teacher')
  execute function teacher_deactivated();

-- Limpeza de uma vez: alunos que ficaram de professores que já foram excluídos.
update students set active = false
 where active and owner_id in (select id from profiles where role = 'teacher' and not active and not pending_signup);

-- A contagem de alunos do administrador só considera alunos de quem está ativo (professores ativos e o próprio admin).
create or replace function admin_dashboard() returns json
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  m_start date := date_trunc('month', today)::date;
  m_end date := (date_trunc('month', today) + interval '1 month')::date;
  capacity int;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  select count(*) * 74 into capacity from rooms;
  return json_build_object(
    'capacity', capacity,
    'occupied', (select count(*) from slots where active),
    'teachers', (select count(*) from profiles where role = 'teacher' and active),
    'students', (select count(*) from students s join profiles p on p.id = s.owner_id where s.active and p.active),
    'received_cents', (select coalesce(sum(amount_cents), 0) from charges
                       where status = 'paid' and paid_at >= m_start and paid_at < m_end),
    'pending_cents', (select coalesce(sum(amount_cents), 0) from charges where status <> 'paid'),
    'done_month', (select count(*) from slot_events where kind = 'aula' and lesson_date >= m_start and lesson_date < m_end),
    'by_weekday', (select json_agg(c order by d) from (
        select g.d, (select count(*) from slots s where s.active and s.weekday = g.d) c
        from generate_series(0, 6) as g(d)) x),
    'today', coalesce((select json_agg(json_build_object(
        'start', to_char(s.start_time, 'HH24:MI'), 'teacher', p.name, 'student', s.student) order by s.start_time)
      from slots s join profiles p on p.id = s.teacher_id
      where s.active and s.weekday = extract(dow from today)::int), '[]'::json));
end $$;

-- ---------- 10. excluir lançamento do caixa ----------
-- Apaga um lançamento (despesa, pagamento de aluno, plano depositado ou retirada) e recalcula tudo.
-- O caixa pode ficar negativo (mostra quanto precisa voltar); se o saldo do administrador ficaria negativo, a exclusão é recusada e nada muda.
create or replace function delete_cash_entry(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s json;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  delete from cash_ledger where id = p_id;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  s := cash_summary();
  if (s->>'admin_balance_cents')::int < 0 then
    raise exception 'Não dá para excluir: o seu saldo ficaria negativo por causa de retiradas já feitas.';
  end if;
end $$;
revoke execute on function delete_cash_entry(uuid) from public, anon;
grant execute on function delete_cash_entry(uuid) to authenticated;

-- Faz a API do Supabase enxergar as funções novas na hora.
notify pgrst, 'reload schema';
