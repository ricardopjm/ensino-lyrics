-- Lyrics Hub — o administrador pode MOVER UMA AULA de um horário fixo, só naquela data.
-- Rode em: Supabase > SQL Editor > New query > Run
-- (precisa ter rodado antes TODOS os outros arquivos, inclusive v2-plano-4-semanas.sql e horario-por-slot.sql)
--
-- Regras (combinadas com o dono em 2026-12-02):
--  1. Só o administrador move aulas. O professor não tem esse poder.
--  2. Prazo de 24 horas: é a regra combinada com os PROFESSORES (pedir a mudança com 24 horas ou mais de antecedência).
--     Para o administrador não é bloqueio: ele decide. O app avisa "fora do prazo" e o histórico registra isso.
--     O sistema só recusa mover uma aula que já começou ou já passou.
--  2b. Horário AVULSO (um dia só) também pode ser movido, com a mesma regra de 24 horas (aviso, o administrador decide)
--     e um PRAZO DE 7 DIAS contado da data ORIGINAL da reserva. Passou disso, o professor perde o horário.
--  3. Mover afeta SÓ aquela data: o horário fixo continua o mesmo nas outras semanas. Naquela data o horário de origem
--     fica livre (aparece livre para horário avulso) e o novo horário da grade fica ocupado pelo professor.
--  4. O novo horário tem que estar livre naquela data (sem professor, sem avulso e sem outra aula movida para lá),
--     dentro do funcionamento da sala e no futuro.
--     PRAZO: só dentro do período contratado daquele horário (até paid_until). Se a aula é da ÚLTIMA semana do pacote,
--     pode ir até 7 dias depois do fim. Assim o professor não empurra as aulas sempre para frente e o pacote renova.
--     Sem vencimento definido: próximos 28 dias.
--  5. Cada aula só pode ser movida uma vez. Para mover de novo, desfaça a mudança e mova outra vez.
--  6. Fica registrado no histórico do horário (tipo "troca") e o lembrete de aula vai para a data nova.
--
-- Não mexe em pagamento: a aula movida continua valendo como uma das 4 aulas do pacote daquele horário.

-- ---------- 1. tabela ----------
create table if not exists lesson_moves (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references slots(id) on delete cascade,
  from_date date not null,              -- data original da aula
  to_date date not null,                -- nova data
  to_start time not null,               -- novo horário de início
  to_end time not null,
  moved_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (slot_id, from_date)
);
-- A sala é uma só: dois destinos no mesmo dia e horário não podem existir.
create unique index if not exists lesson_moves_no_double_booking on lesson_moves (to_date, to_start);

alter table lesson_moves enable row level security;
revoke all on lesson_moves from anon, authenticated;
grant all on lesson_moves to service_role;
-- Leitura e escrita só pelas funções abaixo (security definer); sem política para o app.

-- ---------- 2. mover uma aula ----------
create or replace function move_lesson(p_slot uuid, p_from date, p_to date, p_to_start time) returns json
language plpgsql security definer set search_path = public as $$
declare
  s slots%rowtype;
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
  if not is_admin() then raise exception 'Apenas administradores podem mover aulas.'; end if;

  select * into s from slots where id = p_slot and active;
  if not found then raise exception 'Horário não encontrado.'; end if;

  if extract(dow from p_from)::int <> s.weekday then
    raise exception 'Essa data não é uma aula deste horário.';
  end if;
  if s.paid_until is not null and p_from > s.paid_until then
    raise exception 'Essa aula é depois do fim do pacote pago deste horário.';
  end if;

  -- só aulas futuras. Menos de 24 h é permitido ao administrador (fica registrado no histórico).
  from_ts := (p_from + s.start_time)::timestamp at time zone 'America/Sao_Paulo';
  if from_ts <= now_ts then
    raise exception 'Esta aula já começou ou já passou. Não é possível mover.';
  end if;
  short_notice := from_ts - now_ts < interval '24 hours';

  if exists (select 1 from lesson_moves where slot_id = p_slot and from_date = p_from) then
    raise exception 'Esta aula já foi movida. Desfaça a mudança para mover de novo.';
  end if;

  -- destino
  if twd = 0 then raise exception 'A sala não abre aos domingos.'; end if;
  if p_to_start < time '09:00' or p_to_start > (case when twd = 6 then time '17:00' else time '21:00' end)
     or date_part('minute', p_to_start) <> 0 then
    raise exception 'A sala não funciona às %.', to_char(p_to_start, 'HH24:MI');
  end if;
  to_ts := (p_to + p_to_start)::timestamp at time zone 'America/Sao_Paulo';
  if to_ts <= now_ts then raise exception 'Escolha uma data e horário no futuro.'; end if;
  -- só dentro do período contratado; se a aula é da ÚLTIMA semana do pacote, pode passar até 7 dias do fim.
  -- (evita jogar aulas sempre para frente e impedir a renovação). Sem vencimento: próximos 28 dias.
  limit_date := case
    when s.paid_until is null then today + 28
    when p_from > s.paid_until - 7 then s.paid_until + 7
    else s.paid_until end;
  if p_to > limit_date then
    raise exception 'Só dá para mover dentro do período contratado, até %.', to_char(limit_date, 'DD/MM');
  end if;
  if p_to = p_from and p_to_start = s.start_time then raise exception 'Escolha um horário diferente do atual.'; end if;

  -- o novo horário precisa estar livre naquela data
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
            || case when short_notice then ' (menos de 24 h de antecedência, autorizado pela administração)' else '' end,
          auth.uid(), p_from);

  return json_build_object('id', mv, 'from_date', p_from, 'to_date', p_to, 'to_start', to_char(p_to_start, 'HH24:MI'),
                           'short_notice', short_notice);
end $$;
revoke execute on function move_lesson(uuid, date, date, time) from public, anon;
grant execute on function move_lesson(uuid, date, date, time) to authenticated;

-- ---------- 3. desfazer a mudança (volta a aula para a data original) ----------
-- Só se a aula nova ainda não começou, a original ainda está no futuro e o horário original continua livre.
create or replace function undo_move(p_move uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m lesson_moves%rowtype;
  s slots%rowtype;
  now_ts timestamptz := now();
begin
  if not is_admin() then raise exception 'Apenas administradores podem mover aulas.'; end if;
  select * into m from lesson_moves where id = p_move;
  if not found then raise exception 'Mudança não encontrada.'; end if;
  select * into s from slots where id = m.slot_id;

  if ((m.to_date + m.to_start)::timestamp at time zone 'America/Sao_Paulo') <= now_ts then
    raise exception 'A aula nova já começou ou já passou. Não é possível desfazer.';
  end if;
  if ((m.from_date + s.start_time)::timestamp at time zone 'America/Sao_Paulo') <= now_ts then
    raise exception 'A data original já passou. Mova a aula para outro horário.';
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

-- ---------- 4. aulas movidas, de hoje em diante ----------
-- Administrador vê todas; professor vê só as dele.
create or replace function list_moves() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(r order by r.to_date, r.to_start), '[]'::json) from (
    select m.id, m.slot_id, m.from_date, to_char(s.start_time, 'HH24:MI') as from_start,
           m.to_date, to_char(m.to_start, 'HH24:MI') as to_start, p.name as teacher
      from lesson_moves m
      join slots s on s.id = m.slot_id
      join profiles p on p.id = s.teacher_id
     where (m.to_date >= (now() at time zone 'America/Sao_Paulo')::date
            or m.from_date >= (now() at time zone 'America/Sao_Paulo')::date)
       and (is_admin() or s.teacher_id = auth.uid())
  ) r
$$;
revoke execute on function list_moves() from public, anon;
grant execute on function list_moves() to authenticated;

-- ---------- 5. horários ocupados numa data: considera as aulas movidas ----------
create or replace function taken_on(p_date date) returns json
language plpgsql security definer set search_path = public stable as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  return coalesce((
    select json_agg(to_char(t, 'HH24:MI')) from (
      -- fixos do dia da semana, menos os que foram movidos PARA FORA nesta data
      select s.start_time as t from slots s
       where s.active and s.weekday = extract(dow from p_date)::int
         and not exists (select 1 from lesson_moves m where m.slot_id = s.id and m.from_date = p_date)
      union
      select start_time from avulsos where date = p_date
      union
      -- aulas movidas PARA esta data
      select to_start from lesson_moves where to_date = p_date) x), '[]'::json);
end $$;
revoke execute on function taken_on(date) from public, anon;
grant execute on function taken_on(date) to authenticated;

-- ---------- 6. horário avulso: aceita horário liberado por aula movida e PREÇO AUTOMÁTICO para professor ----------
-- Quando o administrador reserva um avulso PARA UM PROFESSOR (p_teacher) e não digita valor, a cobrança sai sozinha:
-- 25% (1/4) do valor do horário dele, pela faixa de quantos horários fixos ele tem (até 3: R$ 150 -> R$ 37,50 ·
-- 4 a 6: R$ 120 -> R$ 30 · 7 ou mais: R$ 100 -> R$ 25), por hora reservada. Valor digitado vale no lugar (0 = sem cobrança).
-- Sem professor (ensaio de banda etc.), continua como antes: só cobra se o valor for digitado.
drop function if exists book_avulso(date, jsonb, text, text, int);
create or replace function book_avulso(p_date date, p_starts jsonb, p_who text, p_note text default null,
                                       p_amount_cents int default null, p_teacher uuid default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  wd int := extract(dow from p_date)::int;
  room uuid;
  st text;
  n int := 0;
  total int;
  per int;
  tname text;
  nslots int;
  unit int;
  who text := nullif(trim(p_who), '');
  aid uuid;
  ids uuid[] := '{}';
  cid uuid;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  if p_date < today then raise exception 'Escolha uma data de hoje em diante.'; end if;
  if wd = 0 then raise exception 'A sala não abre aos domingos.'; end if;
  if jsonb_array_length(p_starts) = 0 then raise exception 'Escolha ao menos um horário.'; end if;

  if p_teacher is not null then
    select name into tname from profiles where id = p_teacher and role = 'teacher' and active;
    if tname is null then raise exception 'Professor não encontrado.'; end if;
    who := coalesce(who, tname);
    select count(*) into nslots from slots where teacher_id = p_teacher and active;
    unit := round(price_per_slot(greatest(nslots, 1)) / 4.0)::int;      -- 25% do valor do horário dele
    total := coalesce(p_amount_cents, unit * jsonb_array_length(p_starts));
  else
    total := coalesce(p_amount_cents, 0);
  end if;
  if who is null then raise exception 'Informe quem vai usar a sala.'; end if;

  select id into room from rooms order by name limit 1;
  per := total / jsonb_array_length(p_starts);

  for st in select jsonb_array_elements_text(p_starts) loop
    if st::time < time '09:00' or st::time > (case when wd = 6 then time '17:00' else time '21:00' end) then
      raise exception 'A sala não funciona às %.', st;
    end if;
    if exists (
      select 1 from slots x
       where x.active and x.room_id = room and x.weekday = wd and x.start_time = st::time
         and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = p_date)
    ) then
      raise exception 'O horário das % já é de um professor nesse dia.', st;
    end if;
    if exists (select 1 from lesson_moves m where m.to_date = p_date and m.to_start = st::time) then
      raise exception 'O horário das % tem uma aula movida para esse dia.', st;
    end if;
    begin
      insert into avulsos (room_id, date, start_time, end_time, who, note, amount_cents, created_by)
      values (room, p_date, st::time, st::time + interval '1 hour', who, nullif(trim(p_note), ''), per, uid)
      returning id into aid;
      ids := ids || aid;
    exception when unique_violation then
      raise exception 'O horário das % acabou de ser ocupado. Atualize e escolha outro.', st;
    end;
    n := n + 1;
  end loop;

  if total > 0 then
    insert into charges (teacher_id, amount_cents, due_date, cycle, note, origin)
    values (coalesce(p_teacher, uid), total, p_date, to_char(p_date, 'YYYY-MM'),
            'Horário avulso · ' || to_char(p_date, 'DD/MM') || ' · ' || who || coalesce(' · ' || nullif(trim(p_note), ''), ''),
            'admin')
    returning id into cid;
    update avulsos set charge_id = cid where id = any(ids);   -- liga a cobrança às reservas, para apagar junto
  end if;

  return json_build_object('count', n, 'charged_cents', total, 'unit_cents', unit);
end $$;
revoke execute on function book_avulso(date, jsonb, text, text, int, uuid) from public, anon;
grant execute on function book_avulso(date, jsonb, text, text, int, uuid) to authenticated;

-- Um horário fixo novo também não pode cair num destino de aula movida nas próximas 4 semanas.
create or replace function slots_check_avulso() returns trigger
language plpgsql security definer set search_path = public as $$
declare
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
    select 1 from lesson_moves m
    where m.to_start = new.start_time
      and extract(dow from m.to_date)::int = new.weekday
      and m.to_date between today and today + 27) then
    raise exception 'Este horário tem uma aula movida para os próximos dias. Escolha outro.';
  end if;
  return new;
end $$;

-- ---------- 7. lembrete de aula: vai para a data nova ----------
create or replace function due_reminders(p_now timestamp)
returns table (slot_id uuid, teacher_id uuid, teacher_name text, start_time time, student text, day date)
language sql stable security definer set search_path = public as $$
  select x.slot_id, x.teacher_id, x.teacher_name, x.start_time, x.student, p_now::date from (
    -- aulas fixas de hoje, menos as movidas para outra data
    select s.id as slot_id, s.teacher_id, p.name as teacher_name, s.start_time, s.student
      from slots s
      join profiles p on p.id = s.teacher_id and p.active
     where s.active
       and s.weekday = extract(dow from p_now)::int
       and not exists (select 1 from lesson_moves m where m.slot_id = s.id and m.from_date = p_now::date)
    union all
    -- aulas movidas PARA hoje
    select s.id, s.teacher_id, p.name, m.to_start, s.student
      from lesson_moves m
      join slots s on s.id = m.slot_id and s.active
      join profiles p on p.id = s.teacher_id and p.active
     where m.to_date = p_now::date
  ) x
  where x.start_time > p_now::time
    and (x.start_time - p_now::time) <= interval '5 hours'
    and not exists (select 1 from reminders_sent r where r.slot_id = x.slot_id and r.day = p_now::date)
$$;
revoke execute on function due_reminders(timestamp) from public, anon, authenticated;

-- ---------- 8. mover um horário AVULSO (um dia só) ----------
-- Prazo: até 7 dias depois da data ORIGINAL da reserva. Mexer de novo continua contando da data original,
-- então não dá para empurrar a reserva para sempre. Voltar para o dia/horário original é permitido.
alter table avulsos add column if not exists orig_date date;    -- data original, se a reserva já foi movida
alter table avulsos add column if not exists orig_start time;

create or replace function move_avulso(p_id uuid, p_to date, p_to_start time) returns json
language plpgsql security definer set search_path = public as $$
declare
  a avulsos%rowtype;
  now_ts timestamptz := now();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  twd int := extract(dow from p_to)::int;
  from_ts timestamptz;
  to_ts timestamptz;
  base date;
  limit_date date;
  short_notice boolean;
begin
  if not is_admin() then raise exception 'Apenas administradores podem mover reservas.'; end if;

  select * into a from avulsos where id = p_id;
  if not found then raise exception 'Reserva não encontrada.'; end if;

  from_ts := (a.date + a.start_time)::timestamp at time zone 'America/Sao_Paulo';
  if from_ts <= now_ts then raise exception 'Esta reserva já começou ou já passou. Não é possível mover.'; end if;
  short_notice := from_ts - now_ts < interval '24 hours';   -- só aviso: o administrador decide

  base := coalesce(a.orig_date, a.date);
  limit_date := base + 7;
  if p_to > limit_date then
    raise exception 'O prazo para mover é de 7 dias (até %). Depois disso o horário é perdido.', to_char(limit_date, 'DD/MM');
  end if;

  if twd = 0 then raise exception 'A sala não abre aos domingos.'; end if;
  if p_to_start < time '09:00' or p_to_start > (case when twd = 6 then time '17:00' else time '21:00' end)
     or date_part('minute', p_to_start) <> 0 then
    raise exception 'A sala não funciona às %.', to_char(p_to_start, 'HH24:MI');
  end if;
  to_ts := (p_to + p_to_start)::timestamp at time zone 'America/Sao_Paulo';
  if to_ts <= now_ts then raise exception 'Escolha uma data e horário no futuro.'; end if;
  if p_to = a.date and p_to_start = a.start_time then raise exception 'Escolha um horário diferente do atual.'; end if;

  if exists (
    select 1 from slots x
     where x.active and x.room_id = a.room_id and x.weekday = twd and x.start_time = p_to_start
       and not exists (select 1 from lesson_moves m where m.slot_id = x.id and m.from_date = p_to)
  ) then raise exception 'O horário das % já é de um professor nesse dia.', to_char(p_to_start, 'HH24:MI'); end if;
  if exists (select 1 from lesson_moves m where m.to_date = p_to and m.to_start = p_to_start) then
    raise exception 'O horário das % tem uma aula movida para esse dia.', to_char(p_to_start, 'HH24:MI');
  end if;

  begin
    update avulsos
       set date = p_to, start_time = p_to_start, end_time = p_to_start + interval '1 hour',
           orig_date  = case when p_to = base and p_to_start = coalesce(orig_start, a.start_time) then null else base end,
           orig_start = case when p_to = base and p_to_start = coalesce(orig_start, a.start_time) then null
                             else coalesce(a.orig_start, a.start_time) end
     where id = p_id;
  exception when unique_violation then
    raise exception 'O horário das % acabou de ser ocupado. Atualize e escolha outro.', to_char(p_to_start, 'HH24:MI');
  end;

  return json_build_object('id', p_id, 'date', p_to, 'start', to_char(p_to_start, 'HH24:MI'), 'short_notice', short_notice);
end $$;
revoke execute on function move_avulso(uuid, date, time) from public, anon;
grant execute on function move_avulso(uuid, date, time) to authenticated;


-- ---------- 9. apagar um horário avulso apaga também a cobrança dele ----------
-- O professor paga antes e tem 7 dias para mover; se o horário é apagado, a cobrança pendente não faz mais sentido.
-- Só some cobrança criada pelo administrador (origin 'admin'), ainda NÃO paga e sem outra hora ligada a ela.
-- Cobrança já paga fica no financeiro. Reservas feitas antes desta versão não têm cobrança ligada: a cobrança fica.
create or replace function delete_avulso(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  select charge_id into cid from avulsos where id = p_id;
  delete from avulsos where id = p_id;
  if cid is not null and not exists (select 1 from avulsos where charge_id = cid) then
    delete from charges where id = cid and status <> 'paid' and origin = 'admin';
  end if;
end $$;
revoke execute on function delete_avulso(uuid) from public, anon;
grant execute on function delete_avulso(uuid) to authenticated;

-- ---------- 10. apagar cobrança que não vale mais ----------
-- O professor paga ANTES de usar a sala, então "a receber" só existe como lembrete de um lançamento recente.
-- (a) O administrador pode apagar uma cobrança ainda não paga. Cobrança PAGA nunca é apagada (é registro de dinheiro que entrou).
--     Pedido de professor aguardando confirmação sai pela fila (Recusar pedido), não por aqui.
--     Se a cobrança é de um horário avulso, a reserva ligada a ela some junto.
create or replace function delete_charge(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c charges%rowtype;
begin
  if not is_admin() then raise exception 'Apenas administradores.'; end if;
  select * into c from charges where id = p_id;
  if not found then return; end if;
  if c.status = 'paid' then raise exception 'Cobrança já paga não pode ser apagada.'; end if;
  if c.origin = 'teacher' then raise exception 'Este é um pedido do professor: use "Recusar pedido" na fila de confirmação.'; end if;
  delete from charges where id = p_id;
end $$;
revoke execute on function delete_charge(uuid) from public, anon;
grant execute on function delete_charge(uuid) to authenticated;

-- (b) Professor desligado (active = false): as cobranças dele ainda não pagas somem, e os alunos continuam sendo arquivados.
create or replace function teacher_deactivated() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update students set active = false where owner_id = new.id and active;
  delete from charges where teacher_id = new.id and status <> 'paid';
  return new;
end $$;

-- Limpeza de uma vez: cobranças não pagas de professores que já foram desligados.
delete from charges
 where status <> 'paid'
   and teacher_id in (select id from profiles where role = 'teacher' and not active and not pending_signup);
