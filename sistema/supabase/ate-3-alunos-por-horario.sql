-- Até 3 alunos no mesmo horário (o mesmo professor pode colocar mais de um aluno na mesma aula).
-- Pode rodar de novo sem problema (idempotente). Rodar depois de alunos.sql, fechar-pedido-aula.sql e acompanhar-aula.sql.
--
-- Como fica:
--  * tabela slot_students: quais alunos estão em cada horário (no máximo 3, travado no banco)
--  * slots.student e slots.student_id continuam existindo como RESUMO (nomes juntos por vírgula e o primeiro aluno),
--    então dashboards, avisos, relatório semanal e o resto do sistema seguem funcionando sem mudar
--  * a câmera (watch_schedule) passa a achar a aula de qualquer um dos alunos do horário
-- Limite desta versão: o registro de aula dada/falta continua sendo do horário (grupo), não de cada aluno.

-- ---------- 1. tabela ----------
create table if not exists slot_students (
  slot_id uuid not null references slots(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (slot_id, student_id)
);
create index if not exists slot_students_student on slot_students (student_id);

alter table slot_students enable row level security;
drop policy if exists slot_students_read on slot_students;
create policy slot_students_read on slot_students for select using (
  is_admin() or exists (select 1 from slots s where s.id = slot_id and s.teacher_id = auth.uid())
);
revoke all on slot_students from anon, authenticated;
grant select on slot_students to authenticated;      -- só leitura: quem muda são as funções abaixo
grant all on slot_students to service_role;

-- quem já estava em um horário continua nele
insert into slot_students (slot_id, student_id)
  select id, student_id from slots where student_id is not null and active
  on conflict do nothing;

-- ---------- 2. limite de 3 por horário ----------
create or replace function slot_students_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from slot_students where slot_id = new.slot_id) >= 3 then
    raise exception 'Este horário já tem 3 alunos. Esse é o máximo.';
  end if;
  return new;
end $$;
drop trigger if exists slot_students_limit_trg on slot_students;
create trigger slot_students_limit_trg before insert on slot_students
  for each row execute function slot_students_limit();

-- ---------- 3. resumo no horário (nomes juntos e primeiro aluno) ----------
create or replace function sync_slot_students(p_slot uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update slots set
    student = (select string_agg(st.name, ', ' order by ss.added_at, st.name)
                 from slot_students ss join students st on st.id = ss.student_id where ss.slot_id = p_slot),
    student_id = (select ss.student_id from slot_students ss where ss.slot_id = p_slot order by ss.added_at, ss.student_id limit 1)
  where id = p_slot;
end $$;
revoke execute on function sync_slot_students(uuid) from public, anon, authenticated;

-- ---------- 4. colocar e tirar aluno de um horário ----------
create or replace function add_slot_student(p_slot uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
declare towner uuid;
begin
  select teacher_id into towner from slots where id = p_slot and active;
  if towner is null or (towner <> auth.uid() and not is_admin()) then raise exception 'Horário não encontrado.'; end if;
  if not exists (select 1 from students where id = p_student and owner_id = towner and active) then
    raise exception 'Aluno não encontrado.';
  end if;
  if exists (select 1 from slot_students where slot_id = p_slot and student_id = p_student) then return; end if;
  insert into slot_students (slot_id, student_id) values (p_slot, p_student);
  perform sync_slot_students(p_slot);
end $$;
revoke execute on function add_slot_student(uuid, uuid) from public, anon;
grant execute on function add_slot_student(uuid, uuid) to authenticated;

create or replace function remove_slot_student(p_slot uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
declare towner uuid;
begin
  select teacher_id into towner from slots where id = p_slot;
  if towner is null or (towner <> auth.uid() and not is_admin()) then raise exception 'Horário não encontrado.'; end if;
  delete from slot_students where slot_id = p_slot and student_id = p_student;
  perform sync_slot_students(p_slot);
end $$;
revoke execute on function remove_slot_student(uuid, uuid) from public, anon;
grant execute on function remove_slot_student(uuid, uuid) to authenticated;

-- Compatibilidade com a versão antiga: null esvazia o horário; um aluno vira o único do horário.
create or replace function set_slot_student(p_slot uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
declare towner uuid;
begin
  select teacher_id into towner from slots where id = p_slot;
  if towner is null or (towner <> auth.uid() and not is_admin()) then raise exception 'Horário não encontrado.'; end if;
  if p_student is not null and not exists (select 1 from students where id = p_student and owner_id = towner and active) then
    raise exception 'Aluno não encontrado.';
  end if;
  delete from slot_students where slot_id = p_slot;
  if p_student is not null then insert into slot_students (slot_id, student_id) values (p_slot, p_student); end if;
  perform sync_slot_students(p_slot);
  if p_student is null then update slots set student = null, student_id = null where id = p_slot; end if;
end $$;
revoke execute on function set_slot_student(uuid, uuid) from public, anon;
grant execute on function set_slot_student(uuid, uuid) to authenticated;

-- ---------- 5. arquivar aluno, renomear aluno e desativar horário ----------
create or replace function archive_student(p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  update students set active = false where id = p_student and owner_id = auth.uid();
  if not found then raise exception 'Aluno não encontrado.'; end if;
  for r in select slot_id from slot_students where student_id = p_student loop
    delete from slot_students where slot_id = r.slot_id and student_id = p_student;
    perform sync_slot_students(r.slot_id);
    update slots set student = null where id = r.slot_id and student_id is null;   -- horário ficou sem aluno
  end loop;
  update slots set student_id = null, student = null where student_id = p_student;  -- registros antigos
end $$;
revoke execute on function archive_student(uuid) from public, anon;
grant execute on function archive_student(uuid) to authenticated;

create or replace function students_sync_name() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.name is distinct from old.name then
    for r in select slot_id from slot_students where student_id = new.id loop
      perform sync_slot_students(r.slot_id);
    end loop;
    update slots set student = new.name where student_id = new.id
      and not exists (select 1 from slot_students ss where ss.slot_id = slots.id);   -- horário antigo, sem a tabela nova
  end if;
  return new;
end $$;

-- Horário desativado (pedido recusado, etc.) fica sem alunos.
create or replace function slots_clear_students() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.active and not new.active then delete from slot_students where slot_id = new.id; end if;
  return new;
end $$;
drop trigger if exists slots_clear_students_trg on slots;
create trigger slots_clear_students_trg after update of active on slots
  for each row execute function slots_clear_students();

-- ---------- 6. "Aluno fechou aulas": entra no horário sem tirar quem já está (até 3) ----------
create or replace function close_lead(p_lead uuid, p_slot uuid default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  l student_leads%rowtype;
  sid uuid;
  sl slots%rowtype;
begin
  select * into l from student_leads where id = p_lead for update;
  if not found or (l.teacher_id <> auth.uid() and not is_admin()) then raise exception 'Pedido não encontrado.'; end if;

  sid := l.student_id;
  if sid is not null then
    update students set active = true where id = sid and owner_id = l.teacher_id;
    if not found then sid := null; end if;
  end if;
  if sid is null then
    insert into students (owner_id, name, phone, note)
    values (l.teacher_id, l.student_name, l.student_whatsapp,
            'Veio pela lista de professores' || coalesce(' (' || l.instrument || ')', '') || '.')
    returning id into sid;
  end if;

  if p_slot is not null then
    select * into sl from slots where id = p_slot and teacher_id = l.teacher_id and active;
    if not found then raise exception 'Horário não encontrado.'; end if;
    if not exists (select 1 from slot_students where slot_id = p_slot and student_id = sid) then
      insert into slot_students (slot_id, student_id) values (p_slot, sid);   -- o banco recusa o 4º aluno
      perform sync_slot_students(p_slot);
    end if;
  end if;

  update student_leads set status = 'fechado', student_id = sid where id = p_lead;
  return json_build_object('student_id', sid);
end $$;
revoke execute on function close_lead(uuid, uuid) from public, anon;
grant execute on function close_lead(uuid, uuid) to authenticated;

-- ---------- 7. câmera: a aula vale para qualquer aluno do horário ----------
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
     and (x.paid_until is null or x.paid_until >= (base.today + i))
     and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = (base.today + i))
  union all
  select m.to_date, m.to_start, m.to_end
    from base, lesson_moves m
    join mine x on x.id = m.slot_id
   where m.to_date between base.today + p_from and base.today + p_to
$$;
revoke execute on function watch_schedule(uuid, int, int) from public, anon, authenticated;
