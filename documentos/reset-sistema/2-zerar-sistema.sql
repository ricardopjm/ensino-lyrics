-- Lyrics Hub — PASSO 2: ZERA o sistema (apaga os dados de teste). SÓ rode depois de conferir o passo 1.
-- Rode em: Supabase > SQL Editor > New query > Run.
--
-- FICA: os perfis "Ricardo..." e "Leonardo..." (login, senha, vitrine), menos o perfil ricardo.albuquerque@live.com, que é apagado, o aluno "Cezar...", a sala e os cupons.
-- APAGA: interessados, horários fixos e avulsos, cobranças, caixa, usos de cupom, anotações e outros alunos,
--        e qualquer outro professor/usuário (os de teste).
-- Tudo roda numa transação só: se qualquer verificação falhar, NADA é apagado.
-- ESTA AÇÃO NÃO TEM DESFAZER. Se quiser uma cópia antes: Supabase > Database > Backups.

do $$
declare
  keep_profiles uuid[];
  keep_students uuid[];
  n_prof int; n_stu int;
begin
  select coalesce(array_agg(id), '{}') into keep_profiles from profiles where (name ilike 'Ricardo%' or name ilike 'Leonardo%') and lower(coalesce(email,'')) <> 'ricardo.albuquerque@live.com';
  select coalesce(array_agg(id), '{}') into keep_students from students where (name ilike 'Cezar%' or name ilike 'C_sar%');
  n_prof := cardinality(keep_profiles); n_stu := cardinality(keep_students);

  -- Travas de segurança: tem que ser exatamente 2 perfis e 1 aluno, e o aluno tem que ser de um perfil que fica.
  if n_prof <> 2 then raise exception 'Esperava 2 perfis (Ricardo e Leonardo) e achei %. Nada foi apagado.', n_prof; end if;
  if n_stu <> 1 then raise exception 'Esperava 1 aluno (César) e achei %. Nada foi apagado.', n_stu; end if;
  -- Se o César está no perfil antigo ricardo.albuquerque@live.com (que será apagado), ele passa para o seu perfil principal.
  update students set owner_id = (select id from profiles where name ilike 'Ricardo%' and id = any(keep_profiles) limit 1)
   where id = any(keep_students)
     and owner_id in (select id from profiles where lower(coalesce(email,'')) = 'ricardo.albuquerque@live.com');
  if exists (select 1 from students where id = any(keep_students) and not (owner_id = any(keep_profiles))) then
    raise exception 'O aluno César pertence a um perfil que seria apagado. Nada foi apagado.';
  end if;

  -- 1. pedidos de aula (interessados)
  delete from student_leads;

  -- 2. horários fixos (leva junto histórico de aulas, lembretes e vínculos de renovação) e avulsos
  delete from avulsos;
  delete from slots;

  -- 3. dinheiro: cobranças, usos de cupom e caixa
  delete from coupon_uses;
  delete from charges;
  delete from cash_ledger;

  -- 4. alunos de teste (o César fica) e as anotações deles
  delete from student_notes where student_id <> all(keep_students);
  delete from students where id <> all(keep_students);

  -- 5. usuários de teste (apagar o login leva o perfil junto)
  delete from push_tokens where user_id <> all(keep_profiles);
  delete from auth.users where id <> all(keep_profiles);

  -- 6. perfis que ficam: sem plano pendurado
  update profiles set plan_until = null, pending_signup = false where id = any(keep_profiles);
end $$;

-- Conferência final (deve mostrar 2 perfis, 1 aluno e o resto zerado):
select json_build_object(
  'perfis', (select json_agg(json_build_object('nome', name, 'papel', role)) from profiles),
  'alunos', (select coalesce(json_agg(name), '[]'::json) from students),
  'interessados', (select count(*) from student_leads),
  'horarios', (select count(*) from slots),
  'cobrancas', (select count(*) from charges),
  'caixa', (select count(*) from cash_ledger),
  'cupons_que_ficaram', (select coalesce(json_agg(code), '[]'::json) from coupons)
) as depois_de_zerar;
