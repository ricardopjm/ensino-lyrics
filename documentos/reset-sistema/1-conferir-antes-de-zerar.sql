-- Lyrics Hub — PASSO 1: só CONFERE o que vai ficar e o que vai ser apagado. Não apaga nada.
-- Rode em: Supabase > SQL Editor > New query > Run. Leia o resultado (uma linha em JSON) antes de rodar o passo 2.
--
-- Fica:  os perfis cujo nome começa com "Ricardo" ou "Leonardo" (menos o perfil ricardo.albuquerque@live.com, que será apagado)  e  o aluno cujo nome começa com "Cezar" ou "César".
-- Tudo o mais é considerado teste. Se a lista "perfis_que_ficam" não mostrar exatamente você e o Leonardo,
-- ou "alunos_que_ficam" não mostrar só o César, NÃO rode o passo 2: me mande o resultado.

select json_build_object(
  'perfis_que_ficam', (select coalesce(json_agg(json_build_object('nome', name, 'email', email, 'papel', role)), '[]'::json)
                         from profiles where (name ilike 'Ricardo%' or name ilike 'Leonardo%') and lower(coalesce(email,'')) <> 'ricardo.albuquerque@live.com'),
  'perfis_que_serao_apagados', (select coalesce(json_agg(json_build_object('nome', name, 'email', email, 'papel', role)), '[]'::json)
                         from profiles where not ((name ilike 'Ricardo%' or name ilike 'Leonardo%') and lower(coalesce(email,'')) <> 'ricardo.albuquerque@live.com')),
  'alunos_que_ficam', (select coalesce(json_agg(json_build_object('nome', name, 'professor_dono', (select name from profiles p where p.id = s.owner_id))), '[]'::json)
                         from students s where (name ilike 'Cezar%' or name ilike 'C_sar%')),
  'alunos_que_serao_apagados', (select coalesce(json_agg(name), '[]'::json) from students where not ((name ilike 'Cezar%' or name ilike 'C_sar%'))),
  'sera_apagado_tudo_isto', json_build_object(
    'interessados', (select count(*) from student_leads),
    'horarios_fixos', (select count(*) from slots),
    'cobrancas', (select count(*) from charges),
    'lancamentos_do_caixa', (select count(*) from cash_ledger),
    'horarios_avulsos', (select count(*) from avulsos),
    'usos_de_cupom', (select count(*) from coupon_uses),
    'anotacoes_de_alunos', (select count(*) from student_notes)),
  'fica_como_esta', json_build_object(
    'cupons', (select coalesce(json_agg(code), '[]'::json) from coupons),
    'sala', (select count(*) from rooms))
) as conferencia;
