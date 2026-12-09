-- Lyrics Hub — RECESSO DE FIM DE ANO (pedido do dono em 2026-12-08).
-- Rode em: Supabase > SQL Editor > New query > Run (depois do grade-ocupada.sql). Pode rodar de novo.
--
-- Regra: o estúdio fecha de 24/12 até o domingo antes da primeira segunda-feira de janeiro (em 2027: reabre 04/01).
--  * aula que cairia no recesso não conta: o pacote ganha uma semana para cada uma delas
--  * não dá para marcar avulso nem mover aula para um dia do recesso
--  * relatório, lembretes e câmera ignoram os dias fechados

create or replace function studio_closed(d date) returns boolean
language sql immutable as $$
  select case extract(month from d)::int
    when 12 then extract(day from d) >= 24
    when 1 then d < date_trunc('year', d)::date + ((8 - extract(isodow from date_trunc('year', d))::int) % 7)
    else false
  end
$$;

-- Novo fim do pacote: as aulas do dia da semana p_weekday entre p_from e p_end, empurradas para depois do recesso.
create or replace function recess_end(p_from date, p_end date, p_weekday int) returns date
language plpgsql immutable as $$
declare
  first date := p_from + ((p_weekday - extract(dow from p_from)::int + 7) % 7);
  n int;
  last_raw date;
  d date;
  k int := 0;
begin
  if p_end is null or first > p_end then return p_end; end if;
  n := (p_end - first) / 7 + 1;
  last_raw := first + 7 * (n - 1);
  d := first;
  loop
    if not studio_closed(d) then k := k + 1; end if;
    exit when k = n;
    d := d + 7;
  end loop;
  return p_end + (d - last_raw);
end $$;

-- ---------- ajuste, uma única vez, dos pacotes que já estavam pagos e atravessam o recesso ----------
create table if not exists one_time_fixes (name text primary key, done_at timestamptz not null default now());
alter table one_time_fixes enable row level security;
revoke all on one_time_fixes from anon, authenticated;

drop trigger if exists slots_recess on slots;

do $$
declare today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into one_time_fixes (name) values ('recesso-2026') on conflict do nothing;
  if found then
    update slots s set paid_until = recess_end(greatest(today, coalesce(s.since, today)), s.paid_until, s.weekday)
     where s.active and s.paid_until >= date '2026-12-24';
  end if;
end $$;

-- ---------- daqui para frente: contratação, confirmação e renovação já pulam o recesso ----------
create or replace function slots_recess() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  start date := today;
begin
  if new.paid_until is null then return new; end if;
  if tg_op = 'UPDATE' then
    -- só quando o pacote é estendido; a troca de horário fixo já faz a própria conta
    if new.weekday <> old.weekday or new.start_time <> old.start_time or new.since is distinct from old.since then return new; end if;
    if old.paid_until is not null and new.paid_until <= old.paid_until then return new; end if;
    if old.paid_until >= today then start := old.paid_until + 1; end if;
  end if;
  new.paid_until := recess_end(start, new.paid_until, new.weekday);
  return new;
end $$;
create trigger slots_recess before insert or update of paid_until on slots
  for each row execute function slots_recess();

-- ---------- nada pode ser marcado dentro do recesso ----------
create or replace function avulsos_check_recess() returns trigger
language plpgsql set search_path = public as $$
begin
  if studio_closed(new.date) then raise exception 'O estúdio está fechado no recesso de fim de ano.'; end if;
  return new;
end $$;
drop trigger if exists avulsos_check_recess on avulsos;
create trigger avulsos_check_recess before insert or update of date on avulsos
  for each row execute function avulsos_check_recess();

create or replace function lesson_moves_check_recess() returns trigger
language plpgsql set search_path = public as $$
begin
  if studio_closed(new.to_date) then raise exception 'O estúdio está fechado no recesso de fim de ano.'; end if;
  return new;
end $$;
drop trigger if exists lesson_moves_check_recess on lesson_moves;
create trigger lesson_moves_check_recess before insert or update of to_date on lesson_moves
  for each row execute function lesson_moves_check_recess();

-- ---------- troca de horário fixo, relatório, câmera e lembretes ignorando o recesso ----------
create or replace function change_slot(p_slot uuid, p_weekday int, p_start time) returns json
language plpgsql security definer set search_path = public as $$
declare
  s slots%rowtype;
  prev slot_changes%rowtype;
  adm boolean := is_admin();
  now_ts timestamptz := now();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  first_old date;
  first_new date;
  n int := 0;
  k int;
  new_paid date;
  horizon date;
  o_wd int;
  o_start time;
  names constant text[] := array['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
begin
  select * into s from slots where id = p_slot and active for update;
  if not found then raise exception 'Horário não encontrado.'; end if;
  if not adm then
    if s.teacher_id is distinct from auth.uid() then raise exception 'Você só pode mudar o seu próprio horário.'; end if;
    if s.paid_until is null then raise exception 'Este horário ainda não foi pago. Só dá para mudar depois da confirmação do pagamento.'; end if;
  end if;

  if p_weekday not between 1 and 6 then raise exception 'A sala não abre aos domingos.'; end if;
  if p_start < time '09:00' or p_start > (case when p_weekday = 6 then time '17:00' else time '21:00' end)
     or date_part('minute', p_start) <> 0 then
    raise exception 'A sala não funciona às %.', to_char(p_start, 'HH24:MI');
  end if;
  if p_weekday = s.weekday and p_start = s.start_time then raise exception 'Escolha um dia ou horário diferente do atual.'; end if;

  -- próxima aula no horário atual
  first_old := greatest(today, coalesce(s.since, today));
  while extract(dow from first_old)::int <> s.weekday
        or studio_closed(first_old)
        or ((first_old + s.start_time)::timestamp at time zone 'America/Sao_Paulo') <= now_ts loop
    first_old := first_old + 1;
  end loop;
  if not adm and ((first_old + s.start_time)::timestamp at time zone 'America/Sao_Paulo') - now_ts < interval '24 hours' then
    raise exception 'Faltam menos de 24 horas para a próxima aula. Fale com a Lyrics.';
  end if;

  -- primeira aula no novo horário: na mesma semana da próxima aula; se já passou, na semana seguinte
  first_new := date_trunc('week', first_old)::date + ((p_weekday + 6) % 7);
  while studio_closed(first_new)
        or ((first_new + p_start)::timestamp at time zone 'America/Sao_Paulo') <= now_ts loop
    first_new := first_new + 7;
  end loop;

  -- aulas que faltavam: só as de dias em que o estúdio abre; o novo fim é a última delas no novo dia
  if s.paid_until is not null and first_old <= s.paid_until then
    select count(*) into n from generate_series(first_old, s.paid_until, interval '7 days') g where not studio_closed(g::date);
  end if;
  new_paid := s.paid_until;
  if n > 0 then
    new_paid := first_new;
    k := 1;
    while k < n loop
      new_paid := new_paid + 7;
      if not studio_closed(new_paid) then k := k + 1; end if;
    end loop;
  end if;
  horizon := greatest(coalesce(new_paid, today + 27), first_new);

  delete from lesson_moves where slot_id = p_slot and from_date >= first_old;

  if exists (select 1 from slots x where x.active and x.id <> s.id and x.room_id = s.room_id
              and x.weekday = p_weekday and x.start_time = p_start) then
    raise exception 'Este horário já é de um professor.';
  end if;
  if exists (select 1 from avulsos a where a.room_id = s.room_id and a.start_time = p_start
              and extract(dow from a.date)::int = p_weekday and a.date between first_new and horizon) then
    raise exception 'Este horário tem uma reserva avulsa nas próximas semanas.';
  end if;
  if exists (select 1 from lesson_moves m where m.slot_id <> s.id and m.to_start = p_start
              and extract(dow from m.to_date)::int = p_weekday and m.to_date between first_new and horizon) then
    raise exception 'Outra aula foi movida para este horário nas próximas semanas.';
  end if;

  -- se uma mudança anterior ainda não tinha começado a valer, o "antigo" continua sendo o de antes dela
  o_wd := s.weekday; o_start := s.start_time;
  select * into prev from slot_changes where slot_id = p_slot and from_date > today order by changed_at limit 1;
  if found then
    o_wd := prev.old_weekday; o_start := prev.old_start;
    delete from slot_changes where slot_id = p_slot and from_date > today;
  end if;
  insert into slot_changes (slot_id, from_date, old_weekday, old_start, changed_by)
  values (p_slot, first_new, o_wd, o_start, auth.uid());

  begin
    update slots set weekday = p_weekday, start_time = p_start, end_time = p_start + interval '1 hour',
                     since = first_new, paid_until = new_paid
     where id = p_slot;
  exception when unique_violation then
    raise exception 'Este horário acabou de ser ocupado. Atualize e escolha outro.';
  end;

  insert into slot_events (slot_id, kind, note, created_by)
  values (p_slot, 'troca',
          'Horário fixo mudou de ' || names[s.weekday + 1] || ' ' || to_char(s.start_time, 'HH24:MI')
            || ' para ' || names[p_weekday + 1] || ' ' || to_char(p_start, 'HH24:MI')
            || ', a partir de ' || to_char(first_new, 'DD/MM') || '.',
          auth.uid());

  return json_build_object('since', first_new, 'paid_until', new_paid);
end $$;
revoke execute on function change_slot(uuid, int, time) from public, anon;
grant execute on function change_slot(uuid, int, time) to authenticated;

create or replace function weekly_report(p_week_start date) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  ws date := date_trunc('week', p_week_start)::date;
begin
  if not exists (select 1 from profiles where id = uid and active) then raise exception 'Sem acesso.'; end if;
  return coalesce((
    select json_agg(r order by r.lesson_date, r.start) from (
      select d::date as lesson_date, coalesce(h.old_weekday, s.weekday) as weekday,
             to_char(coalesce(h.old_start, s.start_time), 'HH24:MI') as start,
             s.id as slot_id, s.student, s.student_id, e.kind as status, e.note
      from slots s
      cross join generate_series(ws, ws + 6, interval '1 day') d
      left join lateral (
        select c.old_weekday, c.old_start from slot_changes c
        where c.slot_id = s.id and c.from_date > d::date
        order by c.from_date, c.changed_at limit 1) h on true
      left join lateral (
        select ev.kind, ev.note from slot_events ev
        where ev.slot_id = s.id and ev.lesson_date = d::date and ev.kind in ('aula', 'falta')
        order by ev.created_at desc limit 1) e on true
      where s.teacher_id = uid and (s.active or s.ended_at is not null)
        and extract(dow from d)::int = coalesce(h.old_weekday, s.weekday)
        and not studio_closed(d::date)
        and d::date >= (s.created_at at time zone 'America/Sao_Paulo')::date
        and (s.ended_at is null or d::date <= (s.ended_at at time zone 'America/Sao_Paulo')::date)
    ) r), '[]'::json);
end $$;
revoke execute on function weekly_report(date) from public, anon;
grant execute on function weekly_report(date) to authenticated;

create or replace function watch_schedule(p_student uuid, p_from int, p_to int)
returns table (d date, s time, e time)
language sql stable security definer set search_path = public as $$
  with st as (select * from students where id = p_student),
  base as (select (now() at time zone 'America/Sao_Paulo')::date as today),
  mine as (
    select x.* from slots x, st
     where x.active and (
       exists (select 1 from slot_students ss where ss.slot_id = x.id and ss.student_id = st.id)
       or (x.student_id is null and x.teacher_id = st.owner_id and lower(x.student) = lower(st.name))
     )
  )
  select (base.today + i)::date, x.start_time, x.end_time
    from base, generate_series(p_from, p_to) i
    join mine x on true
   where x.weekday = extract(dow from (base.today + i))::int
     and (x.since is null or (base.today + i) >= x.since)
     and not studio_closed((base.today + i)::date)
     and (x.paid_until is null or x.paid_until >= (base.today + i))
     and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = (base.today + i))
  union all
  select m.to_date, m.to_start, m.to_end
    from base, lesson_moves m
    join mine x on x.id = m.slot_id
   where m.to_date between base.today + p_from and base.today + p_to
$$;
revoke execute on function watch_schedule(uuid, int, int) from public, anon, authenticated;

create or replace function due_reminders(p_now timestamp)
returns table (slot_id uuid, teacher_id uuid, teacher_name text, start_time time, student text, day date)
language sql stable security definer set search_path = public as $$
  select x.slot_id, x.teacher_id, x.teacher_name, x.start_time, x.student, p_now::date from (
    -- aulas fixas de hoje, menos as movidas para outra data
    select s.id as slot_id, s.teacher_id, p.name as teacher_name, s.start_time, s.student
      from slots s
      join profiles p on p.id = s.teacher_id and p.active
     where s.active
       and s.weekday = extract(dow from p_now)::int
       and not exists (select 1 from lesson_moves m where m.slot_id = s.id and m.from_date = p_now::date)
    union all
    -- aulas movidas PARA hoje
    select s.id, s.teacher_id, p.name, m.to_start, s.student
      from lesson_moves m
      join slots s on s.id = m.slot_id and s.active
      join profiles p on p.id = s.teacher_id and p.active
     where m.to_date = p_now::date
  ) x
  where x.start_time > p_now::time
    and not studio_closed(p_now::date)
    and (x.start_time - p_now::time) <= interval '5 hours'
    and not exists (select 1 from reminders_sent r where r.slot_id = x.slot_id and r.day = p_now::date)
$$;
revoke execute on function due_reminders(timestamp) from public, anon, authenticated;

-- ---------- conferência: como ficaram os pacotes ----------
select p.name as professor,
       (array['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'])[s.weekday + 1] || ' ' || to_char(s.start_time, 'HH24:MI') as horario,
       to_char(s.paid_until, 'DD/MM/YYYY') as vai_ate
  from slots s join profiles p on p.id = s.teacher_id
 where s.active and s.paid_until is not null
 order by p.name, s.weekday, s.start_time;
