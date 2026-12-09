-- Lyrics Hub — "Aluno fechou aulas": o pedido vira aluno ativo do professor (e, se quiser, já entra num horário).
-- Rode em: Supabase > SQL Editor > New query > Run  (depois do vitrine-professores.sql e do alunos.sql)

alter table student_leads add column if not exists student_id uuid references students(id) on delete set null;

-- Agora a lista de interessados também informa de quem é o pedido e se já virou aluno.
create or replace function my_leads() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); adm boolean := is_admin();
begin
  if uid is null then raise exception 'Sem acesso.'; end if;
  return coalesce((
    select json_agg(r order by r.created_at desc) from (
      select l.id, l.teacher_id, l.student_id, l.student_name, l.student_whatsapp, l.instrument, l.message, l.status, l.created_at,
             p.name as teacher_name,
             case when adm then p.phone end as teacher_phone
      from student_leads l join profiles p on p.id = l.teacher_id
      where adm or l.teacher_id = uid
      limit 200
    ) r), '[]'::json);
end $$;
revoke execute on function my_leads() from public, anon;
grant execute on function my_leads() to authenticated;

-- Fecha o pedido: cria o aluno na lista do professor (uma vez só) e, se informado, coloca o aluno em um horário livre dele.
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
  -- Se o aluno já existia (e foi arquivado), reativa; se não existe, cria.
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
    if sl.student_id is not null and sl.student_id <> sid then raise exception 'Este horário já tem outro aluno.'; end if;
    update slots set student_id = sid, student = l.student_name where id = p_slot;
  end if;

  update student_leads set status = 'fechado', student_id = sid where id = p_lead;
  return json_build_object('student_id', sid);
end $$;
revoke execute on function close_lead(uuid, uuid) from public, anon;
grant execute on function close_lead(uuid, uuid) to authenticated;
