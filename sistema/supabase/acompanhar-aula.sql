-- Acompanhar a aula ao vivo (câmera): código fixo por aluno, que só abre no horário da aula.
-- O responsável NÃO tem acesso ao sistema: digita o código no site e o servidor confere a agenda NA HORA.
-- Por isso, mudou o horário (troca do fixo, aula movida, plano vencido, aluno arquivado), o código já vale para o novo horário.
-- Pode rodar de novo sem problema (idempotente). Rodar depois de alunos.sql e realocar-aula.sql.
--
-- Regras:
--  * código de 6 caracteres (letras e números, sem traço; sem 0/O/1/I/L para não confundir na leitura)
--  * no máximo 4 aparelhos por código (limita o repasse); trocar o código libera os aparelhos
--  * vale de 10 minutos antes do início até 10 minutos depois do fim da aula
--  * tentativas erradas são limitadas por aparelho e no total (impede adivinhar código)
--  * cada abertura fica registrada (watch_log)

-- ---------- 1. código no aluno ----------
alter table students add column if not exists watch_code text;

create or replace function new_watch_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- 31 caracteres, sem os que se confundem
  bytes bytea; code text; i int;
begin
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code := '';
    for i in 0..5 loop
      code := code || substr(alphabet, 1 + (get_byte(bytes, i) % 31), 1);
    end loop;
    exit when not exists (select 1 from students where watch_code = code);
  end loop;
  return code;
end $$;
revoke execute on function new_watch_code() from public, anon, authenticated;

-- alunos já cadastrados ganham o código
update students set watch_code = new_watch_code() where watch_code is null;

create unique index if not exists students_watch_code_key on students (watch_code);

-- aluno novo já nasce com código
create or replace function students_set_watch_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.watch_code is null then new.watch_code := new_watch_code(); end if;
  return new;
end $$;
drop trigger if exists students_watch_code on students;
create trigger students_watch_code before insert on students
  for each row execute function students_set_watch_code();

-- ---------- 2. aparelhos, tentativas e registro ----------
create table if not exists watch_devices (
  student_id uuid not null references students(id) on delete cascade,
  device text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (student_id, device)
);
create table if not exists watch_attempts (   -- só as tentativas com código errado
  id bigserial primary key,
  device text not null,
  at timestamptz not null default now()
);
create index if not exists watch_attempts_at on watch_attempts (at);
create table if not exists watch_log (
  id bigserial primary key,
  student_id uuid references students(id) on delete cascade,
  device text,
  result text not null,                       -- live | wait | limit
  at timestamptz not null default now()
);
create index if not exists watch_log_student on watch_log (student_id, at desc);

alter table watch_devices enable row level security;
alter table watch_attempts enable row level security;
alter table watch_log enable row level security;
revoke all on watch_devices, watch_attempts, watch_log from anon, authenticated;
grant all on watch_devices, watch_attempts, watch_log to service_role;

-- ---------- 3. as aulas de um aluno nos próximos dias (lê a agenda ao vivo) ----------
-- Horário fixo (menos o que foi movido para fora naquela data) + aulas movidas para a data.
create or replace function watch_schedule(p_student uuid, p_from int, p_to int)
returns table (d date, s time, e time)
language sql stable security definer set search_path = public as $$
  with st as (select * from students where id = p_student),
  base as (select (now() at time zone 'America/Sao_Paulo')::date as today)
  select (base.today + i)::date, x.start_time, x.end_time
    from base, st, generate_series(p_from, p_to) i
    join slots x on x.active
   where x.weekday = extract(dow from (base.today + i))::int
     and (x.student_id = st.id or (x.student_id is null and x.teacher_id = st.owner_id and lower(x.student) = lower(st.name)))
     and (x.paid_until is null or x.paid_until >= (base.today + i))
     and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = (base.today + i))
  union all
  select m.to_date, m.to_start, m.to_end
    from base, st, lesson_moves m
    join slots x on x.id = m.slot_id and x.active
   where (x.student_id = st.id or (x.student_id is null and x.teacher_id = st.owner_id and lower(x.student) = lower(st.name)))
     and m.to_date between base.today + p_from and base.today + p_to
$$;
revoke execute on function watch_schedule(uuid, int, int) from public, anon, authenticated;

-- ---------- 4. a função que o site chama (sem login) ----------
create or replace function watch_lesson(p_code text, p_device text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  dev text := left(coalesce(p_device, ''), 64);
  now_br timestamp := now() at time zone 'America/Sao_Paulo';
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  st students%rowtype;
  live_end time;
  nxt record;
  ndev int;
begin
  if char_length(dev) < 8 then return json_build_object('status', 'invalid'); end if;

  -- limpeza leve
  delete from watch_attempts where at < now() - interval '1 day';

  -- bloqueio: muitas tentativas erradas deste aparelho, ou de todos juntos
  if (select count(*) from watch_attempts where device = dev and at > now() - interval '15 minutes') >= 8
     or (select count(*) from watch_attempts where at > now() - interval '15 minutes') >= 100 then
    return json_build_object('status', 'blocked');
  end if;

  select s.* into st from students s
    join profiles p on p.id = s.owner_id
   where s.watch_code = code and s.active and p.active;
  if not found then
    insert into watch_attempts (device) values (dev);
    return json_build_object('status', 'invalid');
  end if;

  -- limite de 4 aparelhos por código
  if not exists (select 1 from watch_devices where student_id = st.id and device = dev) then
    select count(*) into ndev from watch_devices where student_id = st.id;
    if ndev >= 4 then
      insert into watch_log (student_id, device, result) values (st.id, dev, 'limit');
      return json_build_object('status', 'limit', 'student', split_part(st.name, ' ', 1));
    end if;
    insert into watch_devices (student_id, device) values (st.id, dev);
  else
    update watch_devices set last_seen = now() where student_id = st.id and device = dev;
  end if;

  select w.e into live_end from watch_schedule(st.id, 0, 14) w
   where w.d = today
     and now_br::time >= w.s - interval '10 minutes'
     and now_br::time <= w.e + interval '10 minutes'
   order by w.s limit 1;

  if live_end is not null then
    insert into watch_log (student_id, device, result) values (st.id, dev, 'live');
    -- Quando a câmera estiver configurada, é aqui que o endereço do vídeo volta junto (campo "stream").
    return json_build_object('status', 'live', 'student', split_part(st.name, ' ', 1), 'until', to_char(live_end, 'HH24:MI'), 'stream', null);
  end if;

  select w.d, w.s into nxt from watch_schedule(st.id, 0, 14) w where (w.d + w.s) > now_br order by w.d, w.s limit 1;
  insert into watch_log (student_id, device, result) values (st.id, dev, 'wait');
  return json_build_object('status', 'wait', 'student', split_part(st.name, ' ', 1),
    'next', case when nxt.d is null then null else json_build_object('date', nxt.d, 'start', to_char(nxt.s, 'HH24:MI')) end);
end $$;
revoke execute on function watch_lesson(text, text) from public;
grant execute on function watch_lesson(text, text) to anon, authenticated;

-- ---------- 5. o professor (dono do aluno) ou o administrador vê o código e gera outro ----------
create or replace function watch_info(p_student uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare st students%rowtype;
begin
  select * into st from students where id = p_student;
  if not found or not (is_admin() or st.owner_id = auth.uid()) then raise exception 'Sem permissão.'; end if;
  return json_build_object(
    'code', st.watch_code,
    'devices', (select count(*) from watch_devices where student_id = p_student),
    'recent', coalesce((select json_agg(r) from (
        select (at at time zone 'America/Sao_Paulo') as at, result
          from watch_log where student_id = p_student order by at desc limit 5) r), '[]'::json));
end $$;
revoke execute on function watch_info(uuid) from public, anon;
grant execute on function watch_info(uuid) to authenticated;

create or replace function regenerate_watch_code(p_student uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare st students%rowtype; code text;
begin
  select * into st from students where id = p_student;
  if not found or not (is_admin() or st.owner_id = auth.uid()) then raise exception 'Sem permissão.'; end if;
  code := new_watch_code();
  update students set watch_code = code where id = p_student;
  delete from watch_devices where student_id = p_student;   -- o código antigo morre e os aparelhos são liberados
  return code;
end $$;
revoke execute on function regenerate_watch_code(uuid) from public, anon;
grant execute on function regenerate_watch_code(uuid) to authenticated;
