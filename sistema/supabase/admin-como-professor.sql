-- Lyrics Hub — o administrador que também dá aula pode aparecer na lista pública de professores.
-- Rode em: Supabase > SQL Editor > New query > Run  (depois do vitrine-professores.sql e do fechar-pedido-aula.sql)
-- Depois de rodar: entre como administrador > Conta > "Sua vitrine para alunos", escolha os instrumentos e salve.

-- Lista pública: professores E administradores que escolheram instrumentos e quiseram aparecer.
create or replace function public_teachers() returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(t order by t.name), '[]'::json) from (
    select id, name, instruments, bio
    from profiles
    where role in ('teacher', 'admin') and active and not pending_signup and listed
      and cardinality(instruments) > 0
  ) t;
$$;
revoke execute on function public_teachers() from public;
grant execute on function public_teachers() to anon, authenticated;

-- Pedido de aula também pode ser para o administrador que aparece na lista.
create or replace function request_lesson(p_teacher uuid, p_name text, p_whatsapp text, p_instrument text default null, p_message text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  digits text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 80 then raise exception 'Informe o seu nome.'; end if;
  if length(digits) < 10 or length(digits) > 13 then raise exception 'Informe um WhatsApp válido, com DDD.'; end if;
  if length(coalesce(p_message, '')) > 400 then raise exception 'Mensagem muito longa.'; end if;
  if not exists (select 1 from profiles where id = p_teacher and role in ('teacher', 'admin') and active and not pending_signup and listed) then
    raise exception 'Professor não disponível.';
  end if;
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

-- O administrador também edita a própria vitrine.
create or replace function update_my_showcase(p_instruments text[], p_bio text, p_listed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sem acesso.'; end if;
  if cardinality(coalesce(p_instruments, '{}')) > 8 then raise exception 'Escolha até 8 instrumentos.'; end if;
  if length(coalesce(p_bio, '')) > 280 then raise exception 'A apresentação pode ter até 280 caracteres.'; end if;
  update profiles set instruments = coalesce(p_instruments, '{}'), bio = nullif(trim(coalesce(p_bio, '')), ''), listed = coalesce(p_listed, true)
  where id = auth.uid() and role in ('teacher', 'admin');
  if not found then raise exception 'Perfil não encontrado.'; end if;
end $$;
revoke execute on function update_my_showcase(text[], text, boolean) from public, anon;
grant execute on function update_my_showcase(text[], text, boolean) to authenticated;
