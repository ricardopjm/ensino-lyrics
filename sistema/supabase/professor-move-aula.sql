-- Lyrics Hub — o PROFESSOR também pode mover uma aula do próprio horário fixo (só aquela data).
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes realocar-aula.sql e ate-3-alunos-por-horario.sql)
--
-- Regras do professor (combinadas com o dono em 2026-12-07):
--  1. Só aulas do PRÓPRIO horário, e só horário já pago (com vencimento definido).
--  2. Prazo de 24 horas é BLOQUEIO para o professor (para o administrador continua só um aviso).
--  3. Mesmo limite de data do administrador: dentro do período contratado; se a aula é da ÚLTIMA semana do
--     pacote, pode ir até 7 dias depois do fim do contrato.
--  4. Cada aula só pode ser movida uma vez. Para mover de novo, desfaz e move outra vez.
--  5. Professor também pode desfazer a própria mudança, desde que a data original ainda esteja a 24 h ou mais.
--  6. O horário livre/ocupado numa data (taken_on) passa a ser visível ao professor (só horas, sem nomes).
-- O administrador continua podendo tudo, como antes.

-- ---------- 1. mover uma aula ----------
create or replace function move_lesson(p_slot uuid, p_from date, p_to date, p_to_start time) returns json
language plpgsql security definer set search_path = public as $$
declare
  s slots%rowtype;
  adm boolean := is_admin();
  now_ts timestamptz := now();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  twd int := extract(dow from p_to)::int;
  from_ts timestamptz;
  to_ts timestamptz;
  to_end time := p_to_start + interval '1 hour';
  mv uuid;
  limit_date date;
  short_notice boolean;
begin
  select * into s from slots where id = p_slot and active;
  if not found then raise exception 'Horário não encontrado.'; end if;

  if not adm then
    if s.teacher_id is distinct from auth.uid() then
      raise exception 'Você só pode mover aulas do seu próprio horário.';
    end if;
    if s.paid_until is null then
      raise exception 'Este horário ainda não foi pago. Só dá para mover aulas depois da confirmação do pagamento.';
    end if;
  end if;

  if extract(dow from p_from)::int <> s.weekday then
    raise exception 'Essa data não é uma aula deste horário.';
  end if;
  if s.paid_until is not null and p_from > s.paid_until then
    raise exception 'Essa aula é depois do fim do pacote pago deste horário.';
  end if;

  from_ts := (p_from + s.start_time)::timestamp at time zone 'America/Sao_Paulo';
  if from_ts <= now_ts then
    raise exception 'Esta aula já começou ou já passou. Não é possível mover.';
  end if;
  short_notice := from_ts - now_ts < interval '24 hours';
  if short_notice and not adm then
    raise exception 'Para mover uma aula é preciso pedir com pelo menos 24 horas de antecedência. Fale com a Lyrics.';
  end if;

  if exists (select 1 from lesson_moves where slot_id = p_slot and from_date = p_from) then
    raise exception 'Esta aula já foi movida. Desfaça a mudança para mover de novo.';
  end if;

  if twd = 0 then raise exception 'A sala não abre aos domingos.'; end if;
  if p_to_start < time '09:00' or p_to_start > (case when twd = 6 then time '17:00' else time '21:00' end)
     or date_part('minute', p_to_start) <> 0 then
    raise exception 'A sala não funciona às %.', to_char(p_to_start, 'HH24:MI');
  end if;
  to_ts := (p_to + p_to_start)::timestamp at time zone 'America/Sao_Paulo';
  if to_ts <= now_ts then raise exception 'Escolha uma data e horário no futuro.'; end if;

  limit_date := case
    when s.paid_until is null then today + 28
    when p_from > s.paid_until - 7 then s.paid_until + 7
    else s.paid_until end;
  if p_to > limit_date then
    raise exception 'Só dá para mover dentro do período contratado, até %.', to_char(limit_date, 'DD/MM');
  end if;
  if p_to = p_from and p_to_start = s.start_time then raise exception 'Escolha um horário diferente do atual.'; end if;

  if exists (
    select 1 from slots x
     where x.active and x.room_id = s.room_id and x.weekday = twd and x.start_time = p_to_start
       and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = p_to)
  ) then raise exception 'O horário das % já é de um professor nesse dia.', to_char(p_to_start, 'HH24:MI'); end if;
  if exists (select 1 from avulsos a where a.room_id = s.room_id and a.date = p_to and a.start_time = p_to_start) then
    raise exception 'O horário das % tem uma reserva avulsa nesse dia.', to_char(p_to_start, 'HH24:MI');
  end if;

  begin
    insert into lesson_moves (slot_id, from_date, to_date, to_start, to_end, moved_by)
    values (p_slot, p_from, p_to, p_to_start, to_end, auth.uid())
    returning id into mv;
  exception when unique_violation then
    raise exception 'O horário das % acabou de ser ocupado. Atualize e escolha outro.', to_char(p_to_start, 'HH24:MI');
  end;

  insert into slot_events (slot_id, kind, note, created_by, lesson_date)
  values (p_slot, 'troca',
          'Aula de ' || to_char(p_from, 'DD/MM') || ' às ' || to_char(s.start_time, 'HH24:MI')
            || ' movida para ' || to_char(p_to, 'DD/MM') || ' às ' || to_char(p_to_start, 'HH24:MI') || '.'
            || case when not adm then ' (pedida pelo professor)'
                    when short_notice then ' (menos de 24 h de antecedência, autorizado pela administração)'
                    else '' end,
          auth.uid(), p_from);

  return json_build_object('id', mv, 'from_date', p_from, 'to_date', p_to, 'to_start', to_char(p_to_start, 'HH24:MI'),
                           'short_notice', short_notice);
end $$;
revoke execute on function move_lesson(uuid, date, date, time) from public, anon;
grant execute on function move_lesson(uuid, date, date, time) to authenticated;

-- ---------- 2. desfazer a mudança ----------
create or replace function undo_move(p_move uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m lesson_moves%rowtype;
  s slots%rowtype;
  adm boolean := is_admin();
  now_ts timestamptz := now();
  from_ts timestamptz;
begin
  select * into m from lesson_moves where id = p_move;
  if not found then raise exception 'Mudança não encontrada.'; end if;
  select * into s from slots where id = m.slot_id;
  if not adm and s.teacher_id is distinct from auth.uid() then
    raise exception 'Você só pode desfazer mudanças do seu próprio horário.';
  end if;

  if ((m.to_date + m.to_start)::timestamp at time zone 'America/Sao_Paulo') <= now_ts then
    raise exception 'A aula nova já começou ou já passou. Não é possível desfazer.';
  end if;
  from_ts := (m.from_date + s.start_time)::timestamp at time zone 'America/Sao_Paulo';
  if from_ts <= now_ts then
    raise exception 'A data original já passou. Mova a aula para outro horário.';
  end if;
  if not adm and from_ts - now_ts < interval '24 hours' then
    raise exception 'Faltam menos de 24 horas para a data original. Fale com a Lyrics.';
  end if;
  if exists (select 1 from avulsos a where a.room_id = s.room_id and a.date = m.from_date and a.start_time = s.start_time) then
    raise exception 'O horário original tem uma reserva avulsa nesse dia.';
  end if;

  delete from lesson_moves where id = p_move;
  insert into slot_events (slot_id, kind, note, created_by, lesson_date)
  values (m.slot_id, 'troca',
          'Mudança desfeita: a aula de ' || to_char(m.from_date, 'DD/MM') || ' voltou para o horário original.',
          auth.uid(), m.from_date);
end $$;
revoke execute on function undo_move(uuid) from public, anon;
grant execute on function undo_move(uuid) to authenticated;

-- ---------- 3. horários ocupados numa data (agora também para professores: só as horas, sem nomes) ----------
create or replace function taken_on(p_date date) returns json
language plpgsql security definer set search_path = public stable as $$
begin
  if auth.uid() is null then raise exception 'Entre para continuar.'; end if;
  if not is_admin() and not exists (select 1 from profiles where id = auth.uid() and role = 'teacher' and active) then
    raise exception 'Apenas professores e administradores.';
  end if;
  return coalesce((
    select json_agg(to_char(t, 'HH24:MI')) from (
      select s.start_time as t from slots s
       where s.active and s.weekday = extract(dow from p_date)::int
         and not exists (select 1 from lesson_moves m where m.slot_id = s.id and m.from_date = p_date)
      union
      select start_time from avulsos where date = p_date
      union
      select to_start from lesson_moves where to_date = p_date) x), '[]'::json);
end $$;
revoke execute on function taken_on(date) from public, anon;
grant execute on function taken_on(date) to authenticated;
