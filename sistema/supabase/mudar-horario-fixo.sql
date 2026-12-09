-- Lyrics Hub — mudar o HORÁRIO FIXO (dia, hora ou os dois), pelo administrador ou pelo próprio professor.
-- Rode em: Supabase > SQL Editor > New query > Run (depois do professor-move-aula.sql). Pode rodar de novo.
--
-- Regras (pedido do dono em 2026-12-07):
--  * vale daqui para frente; o pacote pago continua com o MESMO número de aulas que faltavam
--  * professor: só o próprio horário, já pago, e com 24 h de antecedência da próxima aula (administrador pode tudo)
--  * mudanças de uma aula só que ainda não aconteceram são substituídas pelo novo horário fixo
--  * as aulas que já passaram continuam no dia antigo (relatório e contagem não mudam)

alter table slots add column if not exists since date;   -- primeira data em que o dia/hora atual vale (vazio = sempre valeu)

create table if not exists slot_changes (                -- dia/hora antigos, para o relatório das semanas passadas
  id bigserial primary key,
  slot_id uuid not null references slots(id) on delete cascade,
  from_date date not null,
  old_weekday int not null,
  old_start time not null,
  changed_by uuid references profiles(id),
  changed_at timestamptz not null default now()
);
create index if not exists slot_changes_slot on slot_changes (slot_id, from_date);
alter table slot_changes enable row level security;
revoke all on slot_changes from anon, authenticated;
grant all on slot_changes to service_role;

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
        or ((first_old + s.start_time)::timestamp at time zone 'America/Sao_Paulo') <= now_ts loop
    first_old := first_old + 1;
  end loop;
  if not adm and ((first_old + s.start_time)::timestamp at time zone 'America/Sao_Paulo') - now_ts < interval '24 hours' then
    raise exception 'Faltam menos de 24 horas para a próxima aula. Fale com a Lyrics.';
  end if;

  -- primeira aula no novo horário: na mesma semana da próxima aula; se já passou, na semana seguinte
  first_new := date_trunc('week', first_old)::date + ((p_weekday + 6) % 7);
  while ((first_new + p_start)::timestamp at time zone 'America/Sao_Paulo') <= now_ts loop
    first_new := first_new + 7;
  end loop;

  if s.paid_until is not null and first_old <= s.paid_until then n := (s.paid_until - first_old) / 7 + 1; end if;
  new_paid := case when n > 0 then first_new + 7 * (n - 1) else s.paid_until end;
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

-- não deixa mover uma "aula" de antes de o novo horário começar a valer
create or replace function lesson_moves_check_since() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from slots where id = new.slot_id and since is not null and new.from_date < since) then
    raise exception 'Essa data não é uma aula deste horário.';
  end if;
  return new;
end $$;
drop trigger if exists lesson_moves_check_since on lesson_moves;
create trigger lesson_moves_check_since before insert on lesson_moves
  for each row execute function lesson_moves_check_since();

-- relatório da semana: datas anteriores à mudança continuam no dia/hora antigos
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
        and d::date >= (s.created_at at time zone 'America/Sao_Paulo')::date
        and (s.ended_at is null or d::date <= (s.ended_at at time zone 'America/Sao_Paulo')::date)
    ) r), '[]'::json);
end $$;
revoke execute on function weekly_report(date) from public, anon;
grant execute on function weekly_report(date) to authenticated;

-- câmera: o novo horário só vale a partir da primeira data dele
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
     and (x.paid_until is null or x.paid_until >= (base.today + i))
     and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = (base.today + i))
  union all
  select m.to_date, m.to_start, m.to_end
    from base, lesson_moves m
    join mine x on x.id = m.slot_id
   where m.to_date between base.today + p_from and base.today + p_to
$$;
revoke execute on function watch_schedule(uuid, int, int) from public, anon, authenticated;
