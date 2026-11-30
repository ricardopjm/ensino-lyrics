-- Lyrics Hub — vitrine de professores + pedidos de aula ("interessados").
-- Rode em: Supabase > SQL Editor > New query > Run  (depois dos outros arquivos .sql)
--
-- Fluxo:
--  1. O professor informa instrumentos, uma frase sobre ele e se quer aparecer na lista (padrão: aparece).
--  2. O aluno (sem login) abre a lista pública, escolhe o professor e deixa nome + WhatsApp.
--  3. O pedido vira um "interessado" do professor. O WhatsApp do professor NUNCA vai para a página pública.
--  4. O professor (e o admin) veem os interessados no app e chamam o aluno pelo WhatsApp.
--     O admin ainda tem o botão "Avisar o professor" (abre o WhatsApp dele com o recado pronto).

alter table profiles add column if not exists instruments text[] not null default '{}';
alter table profiles add column if not exists bio text;
alter table profiles add column if not exists listed boolean not null default true;

create table if not exists student_leads (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references profiles(id) on delete cascade,
  student_name text not null,
  student_whatsapp text not null,
  instrument text,
  message text,
  status text not null default 'novo' check (status in ('novo','contatado','fechado','descartado')),
  created_at timestamptz not null default now()
);
create index if not exists student_leads_teacher on student_leads (teacher_id, created_at desc);

-- Ninguém lê a tabela direto: só pelas funções abaixo.
alter table student_leads enable row level security;
revoke all on student_leads from anon, authenticated;

-- Lista pública: só nome, instrumentos e apresentação. Sem telefone, sem e-mail.
create or replace function public_teachers() returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(t order by t.name), '[]'::json) from (
    select id, name, instruments, bio
    from profiles
    where role = 'teacher' and active and not pending_signup and listed
      and cardinality(instruments) > 0
  ) t;
$$;
revoke execute on function public_teachers() from public;
grant execute on function public_teachers() to anon, authenticated;

-- O aluno pede contato com um professor.
create or replace function request_lesson(p_teacher uuid, p_name text, p_whatsapp text, p_instrument text default null, p_message text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  digits text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 80 then raise exception 'Informe o seu nome.'; end if;
  if length(digits) < 10 or length(digits) > 13 then raise exception 'Informe um WhatsApp válido, com DDD.'; end if;
  if length(coalesce(p_message, '')) > 400 then raise exception 'Mensagem muito longa.'; end if;
  if not exists (select 1 from profiles where id = p_teacher and role = 'teacher' and active and not pending_signup and listed) then
    raise exception 'Professor não disponível.';
  end if;
  -- Evita repetição/spam: o mesmo WhatsApp só pede o mesmo professor 1 vez por hora; e no máximo 5 pedidos por dia.
  if exists (select 1 from student_leads where teacher_id = p_teacher and student_whatsapp = digits and created_at > now() - interval '1 hour') then
    raise exception 'Você já pediu contato com este professor. Aguarde a resposta no WhatsApp.';
  end if;
  if (select count(*) from student_leads where student_whatsapp = digits and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Limite de pedidos por dia atingido. Tente amanhã.';
  end if;
  insert into student_leads (teacher_id, student_name, student_whatsapp, instrument, message)
  values (p_teacher, trim(p_name), digits, nullif(trim(coalesce(p_instrument, '')), ''), nullif(trim(coalesce(p_message, '')), ''));
end $$;
revoke execute on function request_lesson(uuid, text, text, text, text) from public;
grant execute on function request_lesson(uuid, text, text, text, text) to anon, authenticated;

-- Interessados: o professor vê os dele; o admin vê todos (com o WhatsApp do professor, para avisá-lo).
create or replace function my_leads() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); adm boolean := is_admin();
begin
  if uid is null then raise exception 'Sem acesso.'; end if;
  return coalesce((
    select json_agg(r order by r.created_at desc) from (
      select l.id, l.student_name, l.student_whatsapp, l.instrument, l.message, l.status, l.created_at,
             p.name as teacher_name,
             case when adm then p.phone end as teacher_phone
      from student_leads l join profiles p on p.id = l.teacher_id
      where adm or l.teacher_id = uid
      limit 200
    ) r), '[]'::json);
end $$;
revoke execute on function my_leads() from public, anon;
grant execute on function my_leads() to authenticated;

create or replace function set_lead_status(p_lead uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('novo','contatado','fechado','descartado') then raise exception 'Status inválido.'; end if;
  update student_leads set status = p_status
  where id = p_lead and (teacher_id = auth.uid() or is_admin());
  if not found then raise exception 'Pedido não encontrado.'; end if;
end $$;
revoke execute on function set_lead_status(uuid, text) from public, anon;
grant execute on function set_lead_status(uuid, text) to authenticated;

-- O professor edita a própria vitrine.
create or replace function update_my_showcase(p_instruments text[], p_bio text, p_listed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sem acesso.'; end if;
  if cardinality(coalesce(p_instruments, '{}')) > 8 then raise exception 'Escolha até 8 instrumentos.'; end if;
  if length(coalesce(p_bio, '')) > 280 then raise exception 'A apresentação pode ter até 280 caracteres.'; end if;
  update profiles set instruments = coalesce(p_instruments, '{}'), bio = nullif(trim(coalesce(p_bio, '')), ''), listed = coalesce(p_listed, true)
  where id = auth.uid() and role = 'teacher';
end $$;
revoke execute on function update_my_showcase(text[], text, boolean) from public, anon;
grant execute on function update_my_showcase(text[], text, boolean) to authenticated;

create or replace function my_showcase() returns json
language sql security definer set search_path = public as $$
  select json_build_object('instruments', instruments, 'bio', bio, 'listed', listed, 'phone', phone)
  from profiles where id = auth.uid();
$$;
revoke execute on function my_showcase() from public, anon;
grant execute on function my_showcase() to authenticated;
