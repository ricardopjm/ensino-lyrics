-- Lyrics Hub — a grade de reserva mostra como OCUPADO também a aula movida e o horário avulso.
-- Rode em: Supabase > SQL Editor > New query > Run (depois do mudar-horario-fixo.sql). Pode rodar de novo.
--
-- Antes a grade só olhava os horários fixos: uma aula movida para quarta 14h aparecia como livre,
-- e dava para contratar por cima. Agora vale para administrador, professores e visitantes.
-- Um plano ocupa 4 semanas, então conta tudo o que está marcado nos próximos 28 dias.
-- Depois que a data passa, o horário volta a ficar livre sozinho.

-- ---------- 1. grade pública (o campo "date" vem preenchido quando é só um dia) ----------
create or replace function availability() returns json
language sql security definer set search_path = public stable as $$
  with agora as (select (now() at time zone 'America/Sao_Paulo') as t),
  ocupado as (
    select room_id, weekday, start_time, null::date as date from slots where active
    union all
    select s.room_id, extract(dow from m.to_date)::int, m.to_start, m.to_date
      from lesson_moves m join slots s on s.id = m.slot_id and s.active, agora
     where (m.to_date + m.to_start) > agora.t and m.to_date <= agora.t::date + 27
    union all
    select a.room_id, extract(dow from a.date)::int, a.start_time, a.date
      from avulsos a, agora
     where (a.date + a.start_time) > agora.t and a.date <= agora.t::date + 27
  )
  select json_build_object(
    'rooms', coalesce((select json_agg(json_build_object('id', id, 'name', name) order by name) from rooms), '[]'::json),
    'taken', coalesce((select json_agg(json_build_object(
        'room_id', room_id, 'weekday', weekday, 'start', to_char(start_time, 'HH24:MI'), 'date', date)
        order by date nulls first) from ocupado), '[]'::json)
  )
$$;
grant execute on function availability() to anon, authenticated;

-- ---------- 2. o banco também recusa contratar por cima ----------
-- (o gatilho slots_check_avulso já roda a cada horário novo; agora confere as aulas movidas também)
create or replace function slots_check_avulso() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  agora timestamp := now() at time zone 'America/Sao_Paulo';
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.active and exists (
    select 1 from avulsos a
    where a.room_id = new.room_id and a.start_time = new.start_time
      and extract(dow from a.date)::int = new.weekday
      and a.date between today and today + 27) then
    raise exception 'Este horário tem uma reserva avulsa nos próximos dias. Escolha outro.';
  end if;
  if new.active and exists (
    select 1 from lesson_moves m join slots s on s.id = m.slot_id and s.active
    where s.room_id = new.room_id and m.to_start = new.start_time
      and extract(dow from m.to_date)::int = new.weekday
      and (m.to_date + m.to_start) > agora and m.to_date <= today + 27) then
    raise exception 'Este horário tem uma aula remarcada nos próximos dias. Escolha outro.';
  end if;
  return new;
end $$;
