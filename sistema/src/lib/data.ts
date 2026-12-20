import { MAX_SLOT_STUDENTS, CASH_GOAL_CENTS, PLAN_DAYS, addDaysISO, canMoveLesson, endOf, extraLessonCents, extraLessonDates, avulsoMoveLimit, hoursFor, isClosed, moveLimitDate, planEnd, recessEnd, shortNotice, pricePerSlot, newSlotsCents, renewalCents, promoDiscountCents, totalCents, todayISO } from '../config';
import { DEMO, supabase } from './supabase';

export type Role = 'admin' | 'teacher';
export type User = { id: string; role: Role; name: string };
export type Slot = {
  id: string; roomId: string; room: string; teacherId: string; teacher: string;
  weekday: number; start: string; end: string; student: string | null;
  studentId?: string | null; // primeiro aluno cadastrado neste horário
  students?: { id: string; name: string }[]; // todos os alunos do horário (até 3, todos do mesmo professor)
  paidUntil?: string | null; // último dia pago DESTE horário (cada horário tem o seu pacote de 4 semanas)
  since?: string | null;     // primeira data em que o dia/hora atual vale (depois de mudar o horário fixo)
};
export type Event = { id: string; kind: 'aula' | 'falta' | 'troca' | 'obs' | 'pagamento'; note: string; at: string };
export type Teacher = { id: string; name: string; email: string; phone: string; plan_until?: string | null };
export type Charge = {
  id: string; teacher: string; cents: number; due: string;
  status: 'pending' | 'paid' | 'overdue'; method: 'pix' | 'machine' | null; note?: string | null;
  origin?: 'teacher' | 'admin'; // 'teacher' pendente = pedido aguardando confirmação do pagamento
};

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const brl = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------- modo demonstração ----------
const demo = {
  users: {
    admin: { id: 'a1', role: 'admin', name: 'Admin Lyrics' } as User,
    teacher: { id: 't1', role: 'teacher', name: 'Marina Costa' } as User,
  },
  teachers: [
    { id: 't1', name: 'Marina Costa', email: 'marina@exemplo.com', phone: '(00) 00000-0000', plan_until: planEnd(addDaysISO(todayISO(), -10)) },
    { id: 't2', name: 'Paulo Ribeiro', email: 'paulo@exemplo.com', phone: '(00) 00000-0000', plan_until: planEnd(addDaysISO(todayISO(), -20)) },
  ] as Teacher[],
  slots: [
    { id: 's1', roomId: 'Sala', room: 'Sala', teacherId: 't1', teacher: 'Marina Costa', weekday: 1, start: '14:00', end: '15:00', student: 'Ana Souza', paidUntil: planEnd(addDaysISO(todayISO(), -10)) },
    { id: 's2', roomId: 'Sala', room: 'Sala', teacherId: 't2', teacher: 'Paulo Ribeiro', weekday: 1, start: '15:00', end: '16:00', student: 'Aluno B', paidUntil: planEnd(addDaysISO(todayISO(), -20)) },
    { id: 's3', roomId: 'Sala', room: 'Sala', teacherId: 't1', teacher: 'Marina Costa', weekday: 3, start: '10:00', end: '11:00', student: 'Bruno Lima', paidUntil: planEnd(addDaysISO(todayISO(), -24)) },
  ] as Slot[],
  events: {
    s1: [
      { id: 'e1', kind: 'aula', note: 'Aula realizada.', at: '2026-11-16T14:00:00' },
      { id: 'e2', kind: 'falta', note: 'Aluno avisou que faltaria.', at: '2026-11-09T14:00:00' },
    ],
  } as Record<string, Event[]>,
  charges: [
    { id: 'c1', teacher: 'Marina Costa', cents: 30000, due: '2026-12-05', status: 'pending', method: null },
    { id: 'c2', teacher: 'Paulo Ribeiro', cents: 15000, due: '2026-11-05', status: 'paid', method: 'pix' },
  ] as Charge[],
};

// Pedidos de professores na demonstração (cobrança pendente + o que foi reservado nela).
type DemoOrder = {
  slotIds: string[]; createdAt: string; discount: number; coupon: string | null;
  kind: 'novo' | 'renovacao' | 'adicional'; signup?: { email: string; phone: string }; avulsoIds?: string[];
};
const demoOrders: Record<string, DemoOrder> = {};
const demoNextMonth = () => new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 7);

// Cada horário tem o seu pacote de 4 semanas (demonstração). O vencimento do professor é o mais distante entre os horários.
function demoSyncPlan(teacherId: string) {
  const t = demo.teachers.find((x) => x.id === teacherId);
  const m = demo.slots.filter((x) => x.teacherId === teacherId && x.paidUntil).map((x) => x.paidUntil!).sort().pop();
  if (t && m) t.plan_until = m;
}
// Renovação/confirmação: +28 dias a partir do vencimento do horário (ou de hoje, se já tinha passado ou ainda não tinha pacote).
function demoExtendSlots(slotIds: string[]) {
  const today = todayISO();
  const teachers = new Set<string>();
  for (const sl of demo.slots) {
    if (!slotIds.includes(sl.id)) continue;
    sl.paidUntil = sl.paidUntil && sl.paidUntil >= today
      ? recessEnd(addDaysISO(sl.paidUntil, 1), addDaysISO(sl.paidUntil, PLAN_DAYS), sl.weekday)
      : recessEnd(today, planEnd(today), sl.weekday);
    teachers.add(sl.teacherId);
  }
  teachers.forEach(demoSyncPlan);
}
// Horário novo já liberado (reserva do administrador): o pacote começa hoje.
function demoStartSlots(slotIds: string[]) {
  const teachers = new Set<string>();
  for (const sl of demo.slots) if (slotIds.includes(sl.id)) { sl.paidUntil = recessEnd(todayISO(), planEnd(todayISO()), sl.weekday); teachers.add(sl.teacherId); }
  teachers.forEach(demoSyncPlan);
}

export const demoUser = (r: Role) => demo.users[r];

// Alunos de um horário no demo: a lista própria ou, se só tem o nome, o aluno cadastrado com esse nome.
function demoStudentsOf(sl: { student: string | null; teacherId: string; students?: { id: string; name: string }[] }) {
  if (sl.students) return sl.students;
  const one = sl.student ? demoStudents.find((x) => x.name === sl.student && x.owner === sl.teacherId) : undefined;
  return one ? [{ id: one.id, name: one.name }] : [];
}
function demoSetStudents(sl: Slot, list: { id: string; name: string }[]) {
  sl.students = list;
  sl.student = list.length ? list.map((x) => x.name).join(', ') : null;
  sl.studentId = list[0]?.id ?? null;
}

// ---------- API ----------
export async function loadProfile(id: string): Promise<User> {
  const { data, error } = await supabase.from('profiles').select('id, role, name, active, pending_signup').eq('id', id).single();
  if (error) throw error;
  // Cadastro novo aguardando o pagamento, ou professor desligado: não entra no sistema.
  if (!data.active) throw new Error(data.pending_signup ? 'pending' : 'inactive');
  return { id: data.id, role: data.role, name: data.name } as User;
}

export async function listSlots(user: User): Promise<Slot[]> {
  if (DEMO) return demo.slots.filter((s) => user.role === 'admin' || s.teacherId === user.id).map((s) => ({ ...s, students: demoStudentsOf(s) }));
  const base = 'id, room_id, weekday, start_time, end_time, student, student_id, paid_until, since, teacher_id, rooms(name), profiles(name)';
  const q = (cols: string) => supabase.from('slots').select(cols).eq('active', true).order('weekday').order('start_time');
  let { data, error } = await q(`${base}, slot_students(student_id, added_at, students(name))`);
  // Enquanto o SQL "ate-3-alunos-por-horario" não foi rodado no banco, a agenda continua abrindo (com um aluno por horário).
  if (error && /slot_students/.test(error.message)) ({ data, error } = await q(base));
  if (error) throw error;
  return (data as any[]).map((s) => {
    const students = ((s.slot_students ?? []) as any[])
      .sort((a, b) => String(a.added_at).localeCompare(String(b.added_at)))
      .map((x) => ({ id: x.student_id as string, name: (x.students?.name ?? '') as string }));
    return {
      id: s.id, roomId: s.room_id, room: s.rooms?.name ?? '', teacherId: s.teacher_id, teacher: s.profiles?.name ?? '',
      weekday: s.weekday, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5),
      student: students.length ? students.map((x) => x.name).join(', ') : s.student, studentId: students[0]?.id ?? s.student_id ?? null,
      students, paidUntil: s.paid_until ?? null, since: s.since ?? null,
    };
  });
}

export async function getSlot(id: string, user: User) {
  return (await listSlots(user)).find((s) => s.id === id) ?? null;
}

export async function listEvents(slotId: string): Promise<Event[]> {
  if (DEMO) return demo.events[slotId] ?? [];
  const { data, error } = await supabase
    .from('slot_events').select('id, kind, note, created_at').eq('slot_id', slotId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as any[]).map((e) => ({ id: e.id, kind: e.kind, note: e.note ?? '', at: e.created_at }));
}

// lessonDate: dia da aula (AAAA-MM-DD). Vazio = hoje.
export async function addEvent(slotId: string, kind: Event['kind'], note: string, user: User, lessonDate?: string) {
  if (DEMO) {
    (demo.events[slotId] ??= []).unshift({ id: String(Date.now()), kind, note, at: new Date().toISOString() });
    return;
  }
  const { error } = await supabase.from('slot_events').insert({
    slot_id: slotId, kind, note, created_by: user.id, ...(lessonDate ? { lesson_date: lessonDate } : {}),
  });
  if (error) throw error;
}

export async function listTeachers(): Promise<Teacher[]> {
  if (DEMO) return [...demo.teachers];
  const { data, error } = await supabase
    .from('profiles').select('id, name, email, phone, plan_until').eq('role', 'teacher').eq('active', true).order('name');
  if (error) throw error;
  return data as Teacher[];
}

// Só admins conseguem: a Edge Function e as regras do banco recusam qualquer outro.
export async function createTeacher(t: { name: string; email: string; phone: string; password: string }) {
  if (DEMO) {
    demo.teachers.push({ id: 't' + Date.now(), name: t.name, email: t.email, phone: t.phone });
    return;
  }
  const { data, error } = await supabase.functions.invoke('invite-teacher', { body: t });
  if (error) {
    // O motivo real vem no corpo da resposta (ex.: e-mail já cadastrado, WhatsApp sem DDD).
    try { const j = await (error as any).context?.json?.(); if (j?.error) throw new Error(j.error); } catch (e: any) { if (e?.message) throw e; }
    throw new Error('Não foi possível cadastrar. Confira os dados e tente de novo.');
  }
  if (data?.error) throw new Error(data.error);
}

export async function listCharges(): Promise<Charge[]> {
  if (DEMO) return demo.charges.map((c) => ({ ...c }));
  const { data, error } = await supabase
    .from('charges').select('id, amount_cents, due_date, status, method, note, origin, profiles(name, active)').order('due_date');
  if (error) throw error;
  // Cobrança ainda não paga de professor desligado (ou sem cadastro) não aparece: não há mais nada a receber dele.
  return (data as any[]).filter((c) => c.status === 'paid' || (c.profiles && c.profiles.active !== false)).map((c) => ({
    id: c.id, teacher: c.profiles?.name ?? '', cents: c.amount_cents, due: c.due_date,
    status: c.status, method: c.method, note: c.note, origin: c.origin,
  }));
}

// Apaga uma cobrança ainda não paga (o servidor recusa as pagas e os pedidos de professor, que saem pela fila).
export async function deleteCharge(id: string) {
  if (DEMO) {
    const i = demo.charges.findIndex((x) => x.id === id);
    if (i < 0) return;
    if (demo.charges[i].status === 'paid') throw new Error('Cobrança já paga não pode ser apagada.');
    demo.charges.splice(i, 1);
    for (let k = demoAvulsos.length - 1; k >= 0; k--) if (demoAvulsos[k].chargeId === id) demoAvulsos.splice(k, 1);
    return;
  }
  const { error } = await supabase.rpc('delete_charge', { p_id: id });
  if (error) throw new Error(error.message);
}

export async function markPaid(id: string, method: 'pix' | 'machine') {
  if (DEMO) {
    const c = demo.charges.find((x) => x.id === id);
    if (c) { c.status = 'paid'; c.method = method; }
    return;
  }
  const { error } = await supabase
    .from('charges').update({ status: 'paid', method, paid_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}


// ---------- disponibilidade pública e reserva ----------
export type Room = { id: string; name: string };
export type Availability = { rooms: Room[]; taken: { room_id: string; weekday: number; start: string; date?: string | null }[] };
export type Pick = { room_id: string; weekday: number; start: string };
export type BookResult = {
  count: number; per_slot_cents: number; total_cents: number; charged_cents: number; internal?: boolean;
  discount_cents?: number; coupon_code?: string | null;
};

// Funciona SEM login: só diz o que está ocupado, sem nomes.
export async function getAvailability(): Promise<Availability> {
  if (DEMO) {
    return {
      rooms: [{ id: 'Sala', name: 'Sala' }],
      // fixos + (só um dia) aulas movidas e avulsos dos próximos 28 dias
      taken: [
        ...demo.slots.map((s) => ({ room_id: s.roomId, weekday: s.weekday, start: s.start, date: null as string | null })),
        ...[...demoMoves.map((m) => ({ date: m.toDate, start: m.toStart })), ...demoAvulsos.map((a) => ({ date: a.date, start: a.start }))]
          .filter((x) => x.date >= todayISO() && x.date <= addDaysISO(todayISO(), 27))
          .map((x) => ({ room_id: 'Sala', weekday: new Date(x.date + 'T12:00:00').getDay(), start: x.start, date: x.date as string | null })),
      ],
    };
  }
  const { data, error } = await supabase.rpc('availability');
  if (error) throw error;
  return data as Availability;
}

// Preço calculado no servidor. No modo demonstração, repete a mesma regra.
export type BookOptions = {
  teacher?: { id: string; name: string }; // admin reservando para um professor
  internal?: boolean;                     // admin reservando para si mesmo (sem custo, salvo valor manual)
  amountCents?: number | null;            // valor manual (admin). Vazio = automático (professor) ou sem custo (si mesmo)
  note?: string;                          // descrição da cobrança, ex.: "Evento"
  coupon?: string;                        // cupom de desconto (só o professor, nos próprios horários)
};

export async function bookSlots(user: User, picks: Pick[], opts: BookOptions = {}): Promise<BookResult> {
  const internal = !!opts.internal;
  const who = opts.teacher ?? { id: user.id, name: user.name };
  if (!DEMO) {
    const { data, error } = await supabase.rpc('book_slots', {
      p: picks,
      p_teacher: internal ? user.id : opts.teacher?.id ?? null,
      p_amount_cents: opts.amountCents ?? null,
      p_note: opts.note?.trim() || null,
      p_coupon: opts.coupon?.trim() || null,
    });
    if (error) throw new Error(error.message);
    // Reserva do admin para um professor: abre o plano de 4 semanas se ele ainda não tem um vigente.
    if (opts.teacher) await supabase.rpc('ensure_plan', { p_teacher: opts.teacher.id });
    return data as BookResult;
  }
  for (const p of picks) {
    if (demo.slots.some((s) => s.roomId === p.room_id && s.weekday === p.weekday && s.start === p.start))
      throw new Error('Um dos horários acabou de ser ocupado. Atualize e escolha outro.');
  }
  for (const p of picks) {
    const limit = addDaysISO(todayISO(), 27);
    if (demoAvulsos.some((a) => a.start === p.start && new Date(a.date + 'T12:00:00').getDay() === p.weekday && a.date >= todayISO() && a.date <= limit))
      throw new Error('Este horário tem uma reserva avulsa nos próximos dias. Escolha outro.');
  }
  const newIds: string[] = [];
  for (const p of picks) {
    const sid = 's' + Math.random().toString(36).slice(2);
    newIds.push(sid);
    demo.slots.push({
      id: sid, roomId: p.room_id, room: p.room_id,
      teacherId: who.id, teacher: who.name, weekday: p.weekday, start: p.start,
      end: endOf(p.start), student: null,
    });
  }
  const total = demo.slots.filter((s) => s.teacherId === who.id).length;
  if (opts.teacher && user.role === 'admin') demoStartSlots(newIds);
  if (internal) {
    const own = opts.amountCents ?? 0;
    if (own > 0) {
      demo.charges.push({
        id: 'c' + Date.now(), teacher: who.name, cents: own, status: 'pending', method: null, note: opts.note?.trim() || null,
        due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10),
      });
    }
    return { count: total, per_slot_cents: 0, total_cents: 0, charged_cents: own, internal: true };
  }
  const per = pricePerSlot(total);
  const due = newSlotsCents(total, picks.length); // paga só os horários novos (nas posições seguintes); os antigos já têm o pacote deles
  const gross = opts.amountCents != null ? opts.amountCents : due;
  let discount = 0, usedCode: string | null = null;
  if (opts.coupon?.trim()) {
    const cp = demoFindCoupon(opts.coupon!.trim());
    if (!cp) throw new Error('Cupom inválido.');
    if (gross <= 0) throw new Error('Não há valor a cobrar para aplicar o cupom.');
    discount = demoDiscount(cp, gross, total, picks.length, 'new');
    usedCode = cp.code; cp.uses += 1;
    if (cp.kind === 'price') demoPromo[who.name] = { code: cp.code, cap: cp.value, cycles: cp.cycles ?? 1, used: 1 };
  }
  const diff = gross - discount;
  if (gross > 0 && diff === 0 && !(opts.teacher && user.role === 'admin')) demoStartSlots(newIds);
  if (gross > 0) {
    const cid = 'c' + Date.now();
    const selfOrder = !opts.teacher && user.role === 'teacher'; // professor fechando os próprios horários: precisa de confirmação
    demo.charges.push({
      id: cid, teacher: who.name, cents: diff, status: diff === 0 ? 'paid' : 'pending', method: null, note: opts.note?.trim() || null,
      due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), origin: selfOrder ? 'teacher' : 'admin',
    });
    if (selfOrder) demoOrders[cid] = { slotIds: newIds, createdAt: new Date().toISOString(), discount, coupon: usedCode, kind: 'novo' };
  }
  return { count: total, per_slot_cents: per, total_cents: due, charged_cents: diff, discount_cents: discount, coupon_code: usedCode };
}

// Desliga o professor: libera os horários dele, tira o acesso ao app e arquiva os alunos dele (no servidor, por gatilho).
// O histórico e as cobranças já geradas continuam guardados no financeiro.
export async function deleteTeacher(id: string) {
  if (DEMO) {
    demo.teachers = demo.teachers.filter((t) => t.id !== id);
    demo.slots = demo.slots.filter((s) => s.teacherId !== id);
    // Os alunos do professor excluído saem junto.
    for (let i = demoStudents.length - 1; i >= 0; i--) if (demoStudents[i].owner === id) demoStudents.splice(i, 1);
    return;
  }
  const a = await supabase.from('slots').update({ active: false }).eq('teacher_id', id);
  if (a.error) throw a.error;
  const b = await supabase.from('profiles').update({ active: false }).eq('id', id).eq('role', 'teacher');
  if (b.error) throw b.error;
}


// ---------- painel inicial ----------
export type TeacherDash = {
  role: 'teacher'; month: string; planned: number; done: number; missed: number; students: number;
  slots: { id: string; weekday: number; start: string; student: string | null }[];
  renewed: boolean; next_cycle: string; next_cents: number;
};
export type AdminDash = {
  role: 'admin'; capacity: number; occupied: number; teachers: number; students: number;
  received_cents: number; pending_cents: number; done_month: number; by_weekday: number[];
  today: { start: string; teacher: string; student: string | null }[];
};
export type Dash = TeacherDash | AdminDash;

export async function getDashboard(user: User): Promise<Dash> {
  if (DEMO) {
    if (user.role === 'admin') {
      return {
        role: 'admin', capacity: 74, occupied: demo.slots.length, teachers: demo.teachers.length,
        students: new Set(demo.slots.flatMap((s) => demoStudentsOf(s).map((x) => x.id))).size,
        received_cents: demo.charges.filter((c) => c.status === 'paid').reduce((a, c) => a + c.cents, 0),
        pending_cents: demo.charges.filter((c) => c.status !== 'paid').reduce((a, c) => a + c.cents, 0),
        done_month: 5, by_weekday: [0, 1, 2, 3, 4, 5, 6].map((d) => demo.slots.filter((s) => s.weekday === d).length),
        today: demo.slots.filter((s) => s.weekday === new Date().getDay())
          .map((s) => ({ start: s.start, teacher: s.teacher, student: s.student })),
      };
    }
    const mine = demo.slots.filter((s) => s.teacherId === user.id);
    return {
      role: 'teacher', month: new Date().toISOString().slice(0, 7), planned: 4, done: 3, missed: 0,
      students: new Set(mine.flatMap((s) => demoStudentsOf(s).map((x) => x.id))).size,
      slots: mine.map((s) => ({ id: s.id, weekday: s.weekday, start: s.start, student: s.student })),
      renewed: false, next_cycle: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 7),
      next_cents: totalCents(mine.length),
    };
  }
  const { data, error } = await supabase.rpc(user.role === 'admin' ? 'admin_dashboard' : 'my_dashboard');
  if (error) throw new Error(error.message);
  return { ...(data as object), role: user.role } as Dash;
}

// ---------- renovação com cupom ----------
export type Quote = {
  count: number; per_slot_cents: number; subtotal_cents: number; discount_cents: number;
  total_cents: number; cycle: string; coupon_code: string | null;
  active_count?: number; slots?: string[]; // horários ativos do professor e os horários que esta renovação cobre
};
export type Coupon = {
  id: string; code: string;
  kind: 'percent' | 'fixed' | 'price';  // price = preço promocional: `value` é o preço máximo por horário, em centavos
  value: number;
  expires_at: string | null; max_uses: number | null; active: boolean; uses: number;
  cycles?: number;                      // price: por quantos planos (de 4 semanas) o preço vale para cada professor
};

// Demonstração: um cupom de exemplo.
const demoCoupons: Coupon[] = [
  { id: 'k1', code: 'PROMO10', kind: 'percent', value: 10, expires_at: null, max_uses: null, active: true, uses: 0 },
  { id: 'k2', code: 'NATAL20', kind: 'percent', value: 20, expires_at: addDaysISO(todayISO(), 20), max_uses: 3, active: true, uses: 2 },
  { id: 'k4', code: '10PRIMEIROS', kind: 'price', value: 12000, cycles: 3, expires_at: null, max_uses: 10, active: true, uses: 1 },
  { id: 'k3', code: 'VELHO15', kind: 'fixed', value: 1500, expires_at: addDaysISO(todayISO(), -5), max_uses: null, active: true, uses: 1 },
];

// Promoção ativa de cada professor (demonstração): vale por vários planos seguidos, sem digitar o código de novo.
const demoPromo: Record<string, { code: string; cap: number; cycles: number; used: number }> = {
  'Marina Costa': { code: '10PRIMEIROS', cap: 12000, cycles: 3, used: 1 },
};

// Desconto do cupom sobre `base`. Cupom de preço: só nos 3 primeiros horários. `total` = horários do professor depois do pedido,
// `count` = horários do pedido, `mode` = horários novos ou renovação.
function demoDiscount(cp: Coupon, base: number, total: number, count: number = total, mode: 'new' | 'renew' = 'new'): number {
  if (cp.kind === 'price') {
    const d = promoDiscountCents(total, count, mode, cp.value);
    if (d <= 0) throw new Error('Este cupom não dá desconto para essa quantidade de horários.');
    return Math.min(d, base);
  }
  return cp.kind === 'percent' ? Math.floor((base * cp.value) / 100) : Math.min(cp.value, base);
}

// Estado do cupom: vencido pela data ou pelo número de usos, ele fica inativo sozinho.
export type CouponState = 'ativo' | 'expirado' | 'esgotado' | 'desativado';
export function couponState(k: Coupon): CouponState {
  if (!k.active) return 'desativado';
  if (k.expires_at && k.expires_at < todayISO()) return 'expirado';
  if (k.max_uses != null && k.uses >= k.max_uses) return 'esgotado';
  return 'ativo';
}
// Demonstração: procura o cupom e recusa os que já venceram ou esgotaram.
function demoFindCoupon(code: string): Coupon | undefined {
  const cp = demoCoupons.find((x) => x.code === code.trim().toUpperCase() && x.active);
  if (!cp) return undefined;
  const st = couponState(cp);
  if (st === 'expirado') throw new Error('Este cupom expirou.');
  if (st === 'esgotado') throw new Error('Este cupom esgotou.');
  return cp;
}

// Resumo do que o professor está comprando, com ou sem cupom. O servidor calcula o desconto.
export async function getRenewalQuote(user: User, code?: string, slotIds?: string[]): Promise<Quote> {
  if (!DEMO) {
    const { data, error } = slotIds
      ? await supabase.rpc('renewal_quote_slots_me', { p_slots: slotIds, p_code: code?.trim() || null })
      : await supabase.rpc('renewal_quote_me', { p_code: code?.trim() || null });
    if (error) throw new Error(error.message);
    return data as Quote;
  }
  const mine = demo.slots.filter((s) => s.teacherId === user.id);
  const chosen = slotIds ? mine.filter((s) => slotIds.includes(s.id)) : mine;
  if (chosen.length === 0) throw new Error('Escolha ao menos um horário para renovar.');
  const per = pricePerSlot(mine.length);
  const n = chosen.length, sub = renewalCents(mine.length, n);
  let disc = 0, used: string | null = null;
  if (code?.trim()) {
    const cp = demoFindCoupon(code.trim());
    if (!cp) throw new Error('Cupom inválido.');
    disc = demoDiscount(cp, sub, mine.length, n, 'renew');
    used = cp.code;
  } else {
    // Sem código: se o professor tem um cupom de preço ainda valendo, ele é aplicado sozinho na renovação.
    const pr = demoPromo[user.name];
    if (pr && pr.used < pr.cycles) {
      const d = promoDiscountCents(mine.length, n, 'renew', pr.cap);
      if (d > 0) { disc = d; used = pr.code; }
    }
  }
  return {
    count: n, per_slot_cents: per, subtotal_cents: sub, discount_cents: disc, total_cents: sub - disc,
    cycle: todayISO(), coupon_code: used, active_count: mine.length, slots: chosen.map((x) => x.id),
  };
}

// Gera a cobrança do próximo mês com os horários atuais (professor), com cupom opcional.
export async function renewPlan(user: User, code?: string, slotIds?: string[]) {
  if (DEMO) {
    const q = await getRenewalQuote(user, code, slotIds);
    const cid = 'c' + Date.now();
    demo.charges.push({
      id: cid, teacher: user.name, cents: q.total_cents, status: q.total_cents === 0 ? 'paid' : 'pending',
      method: null, note: `Renovação do plano · ${q.count} ${q.count === 1 ? 'horário' : 'horários'}` + (q.coupon_code ? ` · cupom ${q.coupon_code}` : ''),
      due: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), origin: 'teacher',
    });
    demoOrders[cid] = { slotIds: q.slots ?? [], createdAt: new Date().toISOString(), discount: q.discount_cents, coupon: q.coupon_code, kind: 'renovacao' };
    if (q.total_cents === 0) demoExtendSlots(q.slots ?? []);
    // Cupom de preço: a renovação automática consome um dos planos do cupom; o uso do cupom só conta na primeira vez.
    const cp = demoCoupons.find((x) => x.code === q.coupon_code);
    const pr = demoPromo[user.name];
    if (cp && pr && pr.code === cp.code) pr.used += 1;
    else if (cp) {
      cp.uses += 1;
      if (cp.kind === 'price') demoPromo[user.name] = { code: cp.code, cap: cp.value, cycles: cp.cycles ?? 1, used: 1 };
    }
    return;
  }
  const { error } = slotIds
    ? await supabase.rpc('renew_slots', { p_slots: slotIds, p_code: code?.trim() || null })
    : await supabase.rpc('renew_plan', { p_code: code?.trim() || null });
  if (error) throw new Error(error.message);
}

// ---------- cupons (administradores) ----------
export async function listCoupons(): Promise<Coupon[]> {
  if (DEMO) return demoCoupons.map((c) => ({ ...c }));
  const { data, error } = await supabase
    .from('coupons').select('id, code, kind, value, expires_at, max_uses, active, cycles, coupon_uses(count)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as any[]).map((c) => ({ ...c, uses: c.coupon_uses?.[0]?.count ?? 0 }));
}

export async function createCoupon(c: { code: string; kind: 'percent' | 'fixed' | 'price'; value: number; expires_at: string | null; max_uses: number | null; cycles?: number }) {
  const row: any = { ...c, code: c.code.trim().toUpperCase().replace(/\s+/g, '') };
  if (c.kind !== 'price') delete row.cycles;
  if (DEMO) { demoCoupons.unshift({ id: 'k' + Date.now(), active: true, uses: 0, ...row }); return; }
  const { error } = await supabase.from('coupons').insert(row);
  if (error) throw new Error(error.code === '23505' ? 'Já existe um cupom com esse código.' : error.message);
}

export async function setCouponActive(id: string, active: boolean) {
  if (DEMO) { const c = demoCoupons.find((x) => x.id === id); if (c) c.active = active; return; }
  const { error } = await supabase.from('coupons').update({ active }).eq('id', id);
  if (error) throw error;
}

// Cotação do fechamento de horários com cupom (professor). O servidor calcula tudo.
export type BookingQuote = {
  count: number; per_slot_cents: number; monthly_cents: number; gross_cents: number;
  discount_cents: number; pay_cents: number; coupon_code: string | null;
};
export async function getBookingQuote(user: User, newCount: number, code: string): Promise<BookingQuote> {
  if (!DEMO) {
    const { data, error } = await supabase.rpc('booking_quote_me', { p_new: newCount, p_code: code.trim() || null });
    if (error) throw new Error(error.message);
    return data as BookingQuote;
  }
  const total = demo.slots.filter((s) => s.teacherId === user.id).length + newCount;
  const per = pricePerSlot(total), due = newSlotsCents(total, newCount);   // só os horários novos pagam, nas posições seguintes
  const gross = due;
  let disc = 0, used: string | null = null;
  if (code.trim()) {
    const cp = demoFindCoupon(code.trim());
    if (!cp) throw new Error('Cupom inválido.');
    if (gross <= 0) throw new Error('Não há valor a cobrar para aplicar o cupom.');
    disc = demoDiscount(cp, gross, total, newCount, 'new');
    used = cp.code;
  }
  return { count: total, per_slot_cents: per, monthly_cents: due, gross_cents: gross, discount_cents: disc, pay_cents: gross - disc, coupon_code: used };
}

// ---------- alunos ----------
export type Student = {
  id: string; name: string; phone: string | null; note: string | null;
  slots: number; done: number; missed: number;
  schedule: { weekday: number; start: string }[]; // dias e horários fixos do aluno
};
export type HistoryItem = { id: string; kind: 'aula' | 'falta' | 'nota'; date: string; note: string };
export type ReportRow = {
  lesson_date: string; weekday: number; start: string; slot_id: string;
  student: string | null; student_id: string | null; status: 'aula' | 'falta' | null; note: string | null;
};

const demoStudents: { id: string; owner: string; name: string; phone: string | null; note: string | null }[] = [
  { id: 'a1', owner: 't1', name: 'Ana Souza', phone: null, note: 'Violão, nível iniciante.' },
  { id: 'a2', owner: 't1', name: 'Bruno Lima', phone: null, note: null },
  { id: 'a3', owner: 'a1', name: 'Carla Dias', phone: null, note: 'Aulas de teclado, às terças.' },
];
const demoNotes: { id: string; studentId: string; note: string; at: string }[] = [
  { id: 'n1', studentId: 'a1', note: 'Aprendeu os primeiros acordes.', at: '2026-11-16T15:00:00' },
];

// Alunos de uma pessoa, com quantos horários, aulas dadas e faltas cada um tem.
const bySchedule = (a: { weekday: number; start: string }, b: { weekday: number; start: string }) =>
  a.weekday - b.weekday || a.start.localeCompare(b.start);
const scheduleOf = (rows: any[] | null, studentId: string) =>
  (rows ?? []).filter((r) => r.student_id === studentId)
    .map((r) => ({ weekday: r.weekday as number, start: String(r.start_time).slice(0, 5) })).sort(bySchedule);

export async function listStudents(ownerId: string): Promise<Student[]> {
  if (DEMO) {
    return demoStudents.filter((s) => s.owner === ownerId).map((s) => ({
      id: s.id, name: s.name, phone: s.phone, note: s.note,
      slots: demo.slots.filter((x) => demoStudentsOf(x).some((y) => y.id === s.id)).length,
      schedule: demo.slots.filter((x) => demoStudentsOf(x).some((y) => y.id === s.id)).map((x) => ({ weekday: x.weekday, start: x.start })).sort(bySchedule),
      done: (demo.events['s1'] ?? []).filter((e) => e.kind === 'aula').length && s.name === 'Ana Souza' ? 1 : 0, missed: 0,
    }));
  }
  const { data, error } = await supabase
    .from('students').select('id, name, phone, note').eq('owner_id', ownerId).eq('active', true).order('name');
  if (error) throw error;
  const ids = (data as any[]).map((s) => s.id);
  if (ids.length === 0) return [];
  const [sl, ev] = await Promise.all([
    supabase.from('slot_students').select('student_id, slots!inner(weekday, start_time, active, teacher_id)').in('student_id', ids),
    supabase.from('slot_events').select('student_id, kind').in('student_id', ids).in('kind', ['aula', 'falta']),
  ]);
  const slotRows = ((sl.data ?? []) as any[]).filter((r) => r.slots?.active && r.slots.teacher_id === ownerId)
    .map((r) => ({ student_id: r.student_id, weekday: r.slots.weekday, start_time: r.slots.start_time }));
  const count = (rows: any[] | null, id: string, kind?: string) =>
    (rows ?? []).filter((r) => r.student_id === id && (!kind || r.kind === kind)).length;
  return (data as any[]).map((s) => ({
    ...s, slots: count(slotRows, s.id), done: count(ev.data, s.id, 'aula'), missed: count(ev.data, s.id, 'falta'),
    schedule: scheduleOf(slotRows, s.id),
  }));
}

export async function getStudent(id: string): Promise<Student | null> {
  if (DEMO) {
    const s = demoStudents.find((x) => x.id === id);
    return s ? { id: s.id, name: s.name, phone: s.phone, note: s.note, slots: 0, done: 0, missed: 0, schedule: [] } : null;
  }
  const { data, error } = await supabase.from('students').select('id, name, phone, note, owner_id').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [sl, ev] = await Promise.all([
    supabase.from('slot_students').select('student_id, slots!inner(weekday, start_time, active)').eq('student_id', id),
    supabase.from('slot_events').select('kind').eq('student_id', id).in('kind', ['aula', 'falta']),
  ]);
  const evs = (ev.data ?? []) as any[];
  const slotRows = ((sl.data ?? []) as any[]).filter((r) => r.slots?.active)
    .map((r) => ({ student_id: r.student_id, weekday: r.slots.weekday, start_time: r.slots.start_time }));
  return { id: data.id, name: data.name, phone: data.phone, note: data.note, slots: slotRows.length, schedule: scheduleOf(slotRows, id),
    done: evs.filter((e) => e.kind === 'aula').length, missed: evs.filter((e) => e.kind === 'falta').length };
}

export async function createStudent(user: User, s: { name: string; phone: string; note: string }) {
  const row = { name: s.name.trim(), phone: s.phone.trim() || null, note: s.note.trim() || null };
  if (DEMO) { demoStudents.push({ id: 'a' + Date.now(), owner: user.id, ...row }); return; }
  const { error } = await supabase.from('students').insert(row);
  if (error) throw new Error(error.message);
}

export async function updateStudent(id: string, s: { name: string; phone: string; note: string }) {
  const row = { name: s.name.trim(), phone: s.phone.trim() || null, note: s.note.trim() || null };
  if (DEMO) { const d = demoStudents.find((x) => x.id === id); if (d) Object.assign(d, row); return; }
  const { error } = await supabase.from('students').update(row).eq('id', id);
  if (error) throw new Error(error.message);
}

// Arquiva o aluno: some da lista e dos horários; o histórico fica guardado.
export async function archiveStudent(id: string) {
  if (DEMO) { const i = demoStudents.findIndex((x) => x.id === id); if (i >= 0) demoStudents.splice(i, 1); return; }
  const { error } = await supabase.rpc('archive_student', { p_student: id });
  if (error) throw new Error(error.message);
}

// Aulas, faltas e anotações do aluno, da mais recente para a mais antiga.
export async function getStudentHistory(id: string): Promise<HistoryItem[]> {
  if (DEMO) {
    return demoNotes.filter((n) => n.studentId === id)
      .map((n) => ({ id: n.id, kind: 'nota' as const, date: n.at.slice(0, 10), note: n.note }));
  }
  const [ev, nt] = await Promise.all([
    supabase.from('slot_events').select('id, kind, note, lesson_date, created_at').eq('student_id', id)
      .in('kind', ['aula', 'falta']),
    supabase.from('student_notes').select('id, note, created_at').eq('student_id', id),
  ]);
  if (ev.error) throw ev.error;
  if (nt.error) throw nt.error;
  const items: (HistoryItem & { at: string })[] = [
    ...((ev.data ?? []) as any[]).map((e) => ({ id: e.id, kind: e.kind, date: e.lesson_date, note: e.note ?? '', at: e.created_at })),
    ...((nt.data ?? []) as any[]).map((n) => ({ id: n.id, kind: 'nota' as const, date: n.created_at.slice(0, 10), note: n.note, at: n.created_at })),
  ];
  return items.sort((a, b) => (a.date === b.date ? b.at.localeCompare(a.at) : b.date.localeCompare(a.date)));
}

export async function addStudentNote(studentId: string, note: string) {
  if (DEMO) { demoNotes.unshift({ id: 'n' + Date.now(), studentId, note: note.trim(), at: new Date().toISOString() }); return; }
  const { error } = await supabase.from('student_notes').insert({ student_id: studentId, note: note.trim() });
  if (error) throw new Error(error.message);
}

// Relatório da semana (segunda a domingo) que contém a data. Datas em AAAA-MM-DD.
export async function getWeeklyReport(weekStart: string): Promise<ReportRow[]> {
  if (DEMO) {
    return demo.slots.filter((s) => s.teacherId === 't1' || s.teacherId === 'a1').map((s) => {
      const d = new Date(weekStart + 'T12:00:00');
      d.setDate(d.getDate() + ((s.weekday + 6) % 7));
      return { lesson_date: d.toISOString().slice(0, 10), weekday: s.weekday, start: s.start, slot_id: s.id,
        student: s.student, student_id: null, status: null, note: null };
    }).filter((r) => !isClosed(r.lesson_date));
  }
  const { data, error } = await supabase.rpc('weekly_report', { p_week_start: weekStart });
  if (error) throw new Error(error.message);
  return data as ReportRow[];
}

// Escolhe (ou tira, com null) o aluno de um horário.
export async function setSlotStudent(slotId: string, studentId: string | null) {
  if (DEMO) {
    const s = demo.slots.find((x) => x.id === slotId);
    const st = studentId ? demoStudents.find((x) => x.id === studentId) : null;
    if (s) demoSetStudents(s, st ? [{ id: st.id, name: st.name }] : []);
    return;
  }
  const { error } = await supabase.rpc('set_slot_student', { p_slot: slotId, p_student: studentId });
  if (error) throw new Error(error.message);
}

// Coloca mais um aluno no horário (até MAX_SLOT_STUDENTS, todos do mesmo professor dono do horário).
export async function addSlotStudent(slotId: string, studentId: string) {
  if (DEMO) {
    const s = demo.slots.find((x) => x.id === slotId);
    const st = demoStudents.find((x) => x.id === studentId);
    if (!s || !st) throw new Error('Aluno não encontrado.');
    if (st.owner !== s.teacherId) throw new Error('Aluno não encontrado.');
    const cur = demoStudentsOf(s);
    if (cur.some((x) => x.id === studentId)) return;
    if (cur.length >= MAX_SLOT_STUDENTS) throw new Error(`Este horário já tem ${MAX_SLOT_STUDENTS} alunos. Esse é o máximo.`);
    demoSetStudents(s, [...cur, { id: st.id, name: st.name }]);
    return;
  }
  const { error } = await supabase.rpc('add_slot_student', { p_slot: slotId, p_student: studentId });
  if (error) throw new Error(error.message);
}

export async function removeSlotStudent(slotId: string, studentId: string) {
  if (DEMO) {
    const s = demo.slots.find((x) => x.id === slotId);
    if (s) demoSetStudents(s, demoStudentsOf(s).filter((x) => x.id !== studentId));
    return;
  }
  const { error } = await supabase.rpc('remove_slot_student', { p_slot: slotId, p_student: studentId });
  if (error) throw new Error(error.message);
}

// ---------- pedidos aguardando confirmação do pagamento ----------
export type Order = {
  id: string; teacher: string; email: string | null; phone: string | null; signup: boolean;
  amount_cents: number; discount_cents: number; coupon_code: string | null;
  note: string | null; created_at: string; cycle: string; kind: 'renovacao' | 'novo' | 'adicional';
  slots: { weekday: number; start: string }[];
};

// Fila do administrador: pedidos de professores com pagamento ainda não conferido.
export async function listOrders(): Promise<Order[]> {
  if (DEMO) {
    return demo.charges.filter((c) => c.origin === 'teacher' && c.status === 'pending' && demoOrders[c.id]).map((c) => {
      const m = demoOrders[c.id];
      return {
        id: c.id, teacher: c.teacher, email: m.signup?.email ?? null, phone: m.signup?.phone || null, signup: !!m.signup,
        amount_cents: c.cents, discount_cents: m.discount, coupon_code: m.coupon, note: c.note ?? null,
        created_at: m.createdAt, cycle: m.kind === 'renovacao' ? demoNextMonth() : m.createdAt.slice(0, 7), kind: m.kind,
        slots: demo.slots.filter((s) => m.slotIds.includes(s.id)).map((s) => ({ weekday: s.weekday, start: s.start })),
      };
    });
  }
  const { data, error } = await supabase.rpc('pending_orders');
  if (error) throw new Error(error.message);
  return data as Order[];
}

// O administrador conferiu que o pagamento caiu: vira "Recebido" e entra no Financeiro.
export async function confirmOrder(id: string) {
  if (DEMO) {
    const c = demo.charges.find((x) => x.id === id);
    if (c) { c.status = 'paid'; c.method = 'pix'; }
    const m = demoOrders[id];
    if (c && m) {
      if (m.signup) {
        // Cadastro novo: libera o acesso e abre o plano de 4 semanas a partir de hoje.
        const tid = demo.slots.find((x) => m.slotIds.includes(x.id))?.teacherId ?? 'p' + Date.now();
        demo.teachers.push({ id: tid, name: c.teacher, email: m.signup.email, phone: m.signup.phone, plan_until: null });
        demoStartSlots(m.slotIds);
      } else if (m.kind === 'renovacao') {
        demoExtendSlots(m.slotIds);          // +4 semanas a partir do vencimento de cada horário renovado
      } else if (m.kind !== 'adicional') {
        demoStartSlots(m.slotIds);           // horário novo: o pacote dele começa hoje
      }
    }
    return;
  }
  const { error } = await supabase.rpc('confirm_order', { p_charge: id, p_method: 'pix' });
  if (error) throw new Error(error.message);
}

// Recusa: os horários do pedido voltam a ficar livres e o cupom é devolvido.
export async function rejectOrder(id: string) {
  if (DEMO) {
    const m = demoOrders[id];
    if (m) demo.slots = demo.slots.filter((s) => !m.slotIds.includes(s.id));
    if (m?.avulsoIds) for (const aid of m.avulsoIds) { const i = demoAvulsos.findIndex((a) => a.id === aid); if (i >= 0) demoAvulsos.splice(i, 1); }
    const back = demoCoupons.find((x) => x.code === m?.coupon); if (back && back.uses > 0) back.uses -= 1;
    demo.charges = demo.charges.filter((x) => x.id !== id);
    delete demoOrders[id];
    return;
  }
  const { error } = await supabase.rpc('reject_order', { p_charge: id });
  if (error) throw new Error(error.message);
}

// Quantos pedidos do professor ainda aguardam a confirmação.
export async function getMyPendingOrders(): Promise<{ count: number; total_cents: number }> {
  if (DEMO) {
    const mine = demo.charges.filter((c) => c.origin === 'teacher' && c.status === 'pending' && c.teacher === demo.users.teacher.name);
    return { count: mine.length, total_cents: mine.reduce((a, c) => a + c.cents, 0) };
  }
  const { data, error } = await supabase.rpc('my_pending_orders');
  if (error) throw new Error(error.message);
  return data as { count: number; total_cents: number };
}

// ---------- cadastro público do professor novo ----------
export type Pick2 = { room_id: string; weekday: number; start: string };
export type SignupQuote = {
  count: number; per_slot_cents: number; gross_cents: number; discount_cents: number; pay_cents: number; coupon_code: string | null;
};
export type SignupResult = {
  count: number; per_slot_cents: number; total_cents: number; charged_cents: number; discount_cents: number; coupon_code: string | null;
};

async function callSignup(body: object): Promise<any> {
  const { data, error } = await supabase.functions.invoke('signup-teacher', { body });
  // Erros da função vêm no corpo da resposta (status 4xx).
  if (error) {
    try { const j = await (error as any).context?.json?.(); if (j?.error) throw new Error(j.error); } catch (e: any) { if (e?.message) throw e; }
    throw new Error('Não foi possível concluir o cadastro. Tente novamente.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

// Preço com cupom para quem ainda não tem conta (sem criar nada).
export async function signupQuote(picks: Pick2[], coupon: string): Promise<SignupQuote> {
  if (DEMO) {
    const per = pricePerSlot(picks.length), gross = totalCents(picks.length);
    const cp = demoFindCoupon(coupon.trim());
    if (!cp) throw new Error('Cupom inválido.');
    const disc = demoDiscount(cp, gross, picks.length, picks.length, 'new');
    return { count: picks.length, per_slot_cents: per, gross_cents: gross, discount_cents: disc, pay_cents: gross - disc, coupon_code: cp.code };
  }
  return callSignup({ action: 'quote', picks, coupon: coupon.trim() || null });
}

// Cria a conta INATIVA, reserva os horários e gera o pedido para o administrador conferir.
export async function signupTeacher(f: { name: string; email: string; phone: string; password: string; picks: Pick2[]; coupon: string; instruments?: string[]; listed?: boolean }): Promise<SignupResult> {
  if (DEMO) {
    // Simulação: cria só o pedido na fila do administrador. Nenhuma conta real é criada.
    for (const p of f.picks) {
      if (demo.slots.some((s) => s.roomId === p.room_id && s.weekday === p.weekday && s.start === p.start))
        throw new Error('Um dos horários acabou de ser ocupado. Atualize e escolha outro.');
    }
    const tid = 'p' + Date.now();
    const ids: string[] = [];
    for (const p of f.picks) {
      const sid = 's' + Math.random().toString(36).slice(2); ids.push(sid);
      demo.slots.push({ id: sid, roomId: p.room_id, room: p.room_id, teacherId: tid, teacher: f.name, weekday: p.weekday, start: p.start, end: endOf(p.start), student: null });
    }
    const per = pricePerSlot(f.picks.length), due = totalCents(f.picks.length);
    let disc = 0, used: string | null = null;
    if (f.coupon.trim()) {
      const cp = demoFindCoupon(f.coupon.trim());
      if (!cp) throw new Error('Cupom inválido.');
      disc = demoDiscount(cp, due, f.picks.length, f.picks.length, 'new');
      used = cp.code; cp.uses += 1;
      if (cp.kind === 'price') demoPromo[f.name] = { code: cp.code, cap: cp.value, cycles: cp.cycles ?? 1, used: 1 };
    }
    const cid = 'c' + Date.now();
    demo.charges.push({ id: cid, teacher: f.name, cents: due - disc, status: 'pending', method: null,
      due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), origin: 'teacher' });
    demoOrders[cid] = { slotIds: ids, createdAt: new Date().toISOString(), discount: disc, coupon: used, kind: 'novo',
      signup: { email: f.email.trim().toLowerCase(), phone: f.phone } };
    return { count: f.picks.length, per_slot_cents: per, total_cents: due, charged_cents: due - disc, discount_cents: disc, coupon_code: used };
  }
  return callSignup({ action: 'create', ...f, coupon: f.coupon.trim() || null });
}

// Situação do plano do professor logado (vencido => botão "Contratar novo plano").
const DEMO_ME = 't1';
export type PlanSlot = {
  id: string; weekday: number; start: string; student: string | null;
  paid_until: string | null; renewal_pending: boolean; awaiting_payment: boolean;
};
export type MyPlan = { plan_until: string | null; expired: boolean; has_slots: boolean; slots: PlanSlot[] };
export async function getMyPlan(): Promise<MyPlan> {
  if (DEMO) {
    const t = demo.teachers.find((x) => x.id === DEMO_ME) ?? demo.teachers[0];
    const until = t?.plan_until ?? null;
    const slots: PlanSlot[] = demo.slots.filter((x) => x.teacherId === DEMO_ME).map((x) => ({
      id: x.id, weekday: x.weekday, start: x.start, student: x.student, paid_until: x.paidUntil ?? null,
      renewal_pending: Object.keys(demoOrders).some((k) => demoOrders[k].kind === 'renovacao' && demoOrders[k].slotIds.includes(x.id)
        && demo.charges.find((c) => c.id === k)?.status === 'pending'),
      awaiting_payment: !x.paidUntil,
    })).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
    return { plan_until: until, expired: !!until && until < todayISO(), has_slots: slots.length > 0, slots };
  }
  const { data, error } = await supabase.rpc('my_plan');
  if (error) throw new Error(error.message);
  const d = data as MyPlan;
  return { ...d, slots: d.slots ?? [] };
}

// ---------- horário avulso (reserva de um dia só, sem plano de 4 semanas) ----------
// Ex.: aluguel da sala para ensaio. Não gera plano nem horário fixo; vale para uma data específica.
export type Avulso = {
  id: string; roomId: string; date: string; start: string; end: string; who: string; note: string | null; cents: number;
  origDate?: string | null; origStart?: string | null; // data/horário originais, se a reserva já foi movida
  chargeId?: string | null; // cobrança ligada a esta reserva (só demonstração; no servidor a ligação fica na tabela)
};
// teacher: reserva para um professor. Sem valor digitado, a cobrança sai sozinha: 25% (1/4) do valor do horário dele, por hora.
export type AvulsoInput = {
  date: string; starts: string[]; who: string; note: string; amountCents: number | null;
  teacher?: { id: string; name: string } | null;
};

const demoAvulsos: Avulso[] = [
  { id: 'v1', roomId: 'Sala', date: addDaysISO(todayISO(), 3), start: '19:00', end: '20:00', who: 'Banda Exemplo', note: 'Ensaio', cents: 6000 },
];

// Horários já ocupados numa data: fixos daquele dia da semana + avulsos marcados nela.
export async function getTakenOn(date: string): Promise<string[]> {
  if (DEMO) {
    const wd = new Date(date + 'T12:00:00').getDay();
    return [
      // fixos do dia, menos as aulas movidas para fora nesta data
      ...demo.slots.filter((x) => x.weekday === wd && !demoMoves.some((m) => m.slotId === x.id && m.fromDate === date)).map((x) => x.start),
      ...demoAvulsos.filter((a) => a.date === date).map((a) => a.start),
      ...demoMoves.filter((m) => m.toDate === date).map((m) => m.toStart),
    ];
  }
  const { data, error } = await supabase.rpc('taken_on', { p_date: date });
  if (error) throw new Error(error.message);
  return (data as string[]) ?? [];
}

export async function bookAvulso(user: User, a: AvulsoInput): Promise<{ count: number; charged_cents: number }> {
  const who = a.who.trim() || a.teacher?.name || '';
  if (!who) throw new Error('Informe quem vai usar a sala.');
  if (a.starts.length === 0) throw new Error('Escolha ao menos um horário.');
  if (!DEMO) {
    const { data, error } = await supabase.rpc('book_avulso', {
      p_date: a.date, p_starts: a.starts, p_who: who, p_note: a.note.trim() || null, p_amount_cents: a.amountCents,
      p_teacher: a.teacher?.id ?? null,
    });
    if (error) throw new Error(error.message);
    return data as { count: number; charged_cents: number };
  }
  const wd = new Date(a.date + 'T12:00:00').getDay();
  if (a.date < todayISO()) throw new Error('Escolha uma data de hoje em diante.');
  const open = hoursFor(wd);
  const taken = await getTakenOn(a.date);
  for (const st of a.starts) {
    if (!open.includes(st)) throw new Error('A sala não funciona neste horário.');
    if (taken.includes(st)) throw new Error(`O horário das ${st} acabou de ser ocupado. Atualize e escolha outro.`);
  }
  // Para um professor, sem valor digitado: 25% do valor do horário dele (faixa pela quantidade de horários fixos), por hora.
  const teacherSlots = a.teacher ? demo.slots.filter((x) => x.teacherId === a.teacher!.id).length : 0;
  const auto = a.teacher ? extraLessonCents(Math.max(teacherSlots, 1)) * a.starts.length : 0;
  const totalCents = a.amountCents != null ? a.amountCents : auto;
  const per = Math.round(totalCents / a.starts.length);
  const chargeId = totalCents > 0 ? 'c' + Date.now() : null;
  for (const st of a.starts) {
    demoAvulsos.push({ id: 'v' + Math.random().toString(36).slice(2), roomId: 'Sala', date: a.date, start: st, end: endOf(st),
      who, note: a.note.trim() || null, cents: per, chargeId });
  }
  const total = totalCents;
  if (total > 0) {
    demo.charges.push({ id: chargeId!, teacher: who, cents: total, status: 'pending', method: null,
      note: `Horário avulso · ${a.date.split('-').reverse().join('/')}${a.note.trim() ? ' · ' + a.note.trim() : ''}`,
      due: a.date, origin: 'admin' });
  }
  return { count: a.starts.length, charged_cents: total };
}

// Reservas avulsas de hoje em diante (para o admin ver na agenda).
export async function listAvulsos(): Promise<Avulso[]> {
  if (DEMO) return demoAvulsos.filter((a) => a.date >= todayISO()).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
  const { data, error } = await supabase.from('avulsos')
    .select('id, room_id, date, start_time, end_time, who, note, amount_cents, orig_date, orig_start').gte('date', todayISO()).order('date').order('start_time');
  if (error) throw error;
  return (data as any[]).map((a) => ({ id: a.id, roomId: a.room_id, date: a.date, start: a.start_time.slice(0, 5),
    end: a.end_time.slice(0, 5), who: a.who, note: a.note, cents: a.amount_cents ?? 0,
    origDate: a.orig_date ?? null, origStart: a.orig_start ? a.orig_start.slice(0, 5) : null }));
}

// Apagar a reserva avulsa também apaga a cobrança dela, se ainda não foi paga e se não sobrou outra hora ligada a ela.
export async function deleteAvulso(id: string) {
  if (DEMO) {
    const i = demoAvulsos.findIndex((x) => x.id === id);
    if (i < 0) return;
    const cid = demoAvulsos[i].chargeId;
    demoAvulsos.splice(i, 1);
    if (cid && !demoAvulsos.some((x) => x.chargeId === cid)) {
      const j = demo.charges.findIndex((x) => x.id === cid && x.status !== 'paid' && x.origin === 'admin');
      if (j >= 0) demo.charges.splice(j, 1);
    }
    return;
  }
  const { error } = await supabase.rpc('delete_avulso', { p_id: id });
  if (error) throw new Error(error.message);
}

// ---------- mover UMA aula de um horário fixo (só o administrador, com 24 h de antecedência) ----------
// A mudança vale só para aquela data: o horário de origem fica livre nela e o novo horário da grade fica ocupado.
export type LessonMove = {
  id: string; slotId: string; teacher: string;
  fromDate: string; fromStart: string; toDate: string; toStart: string;
};
type DemoMove = { id: string; slotId: string; fromDate: string; toDate: string; toStart: string };
const demoMoves: DemoMove[] = [];

// Aulas movidas de hoje em diante. Administrador vê todas; professor, só as dele.
export async function listMoves(user: User): Promise<LessonMove[]> {
  if (DEMO) {
    return demoMoves
      .map((m) => {
        const sl = demo.slots.find((x) => x.id === m.slotId);
        return sl && (user.role === 'admin' || sl.teacherId === user.id)
          ? { id: m.id, slotId: m.slotId, teacher: sl.teacher, fromDate: m.fromDate, fromStart: sl.start, toDate: m.toDate, toStart: m.toStart }
          : null;
      })
      .filter((m): m is LessonMove => !!m && (m.toDate >= todayISO() || m.fromDate >= todayISO()))
      .sort((a, b) => (a.toDate + a.toStart).localeCompare(b.toDate + b.toStart));
  }
  const { data, error } = await supabase.rpc('list_moves');
  if (error) throw new Error(error.message);
  return (data as any[]).map((m) => ({
    id: m.id, slotId: m.slot_id, teacher: m.teacher, fromDate: m.from_date, fromStart: m.from_start, toDate: m.to_date, toStart: m.to_start,
  }));
}

export async function moveLesson(user: User, slot: Slot, fromDate: string, toDate: string, toStart: string): Promise<void> {
  // Administrador move qualquer aula; professor, só as do próprio horário e com 24 h de antecedência.
  if (user.role !== 'admin' && slot.teacherId !== user.id) throw new Error('Você só pode mover aulas do seu próprio horário.');
  if (user.role !== 'admin' && shortNotice(fromDate, slot.start) && canMoveLesson(fromDate, slot.start)) {
    throw new Error('Para mover uma aula é preciso pedir com pelo menos 24 horas de antecedência. Fale com a Lyrics.');
  }
  if (!DEMO) {
    const { error } = await supabase.rpc('move_lesson', { p_slot: slot.id, p_from: fromDate, p_to: toDate, p_to_start: toStart });
    if (error) throw new Error(error.message);
    return;
  }
  // Demonstração: repete as mesmas regras do servidor.
  if (new Date(fromDate + 'T12:00:00').getDay() !== slot.weekday) throw new Error('Essa data não é uma aula deste horário.');
  if (!canMoveLesson(fromDate, slot.start)) throw new Error('Esta aula já começou ou já passou. Não é possível mover.');
  if (demoMoves.some((m) => m.slotId === slot.id && m.fromDate === fromDate)) throw new Error('Esta aula já foi movida. Desfaça a mudança para mover de novo.');
  if (!hoursFor(new Date(toDate + 'T12:00:00').getDay()).includes(toStart)) throw new Error('A sala não funciona neste horário.');
  if (new Date(`${toDate}T${toStart}:00`).getTime() <= Date.now()) throw new Error('Escolha uma data e horário no futuro.');
  const limit = moveLimitDate(slot.paidUntil, fromDate);
  if (toDate > limit) throw new Error(`Só dá para mover dentro do período contratado, até ${limit.split('-').reverse().slice(0, 2).join('/')}.`);
  if (toDate === fromDate && toStart === slot.start) throw new Error('Escolha um horário diferente do atual.');
  if ((await getTakenOn(toDate)).includes(toStart)) throw new Error(`O horário das ${toStart} está ocupado nesse dia.`);
  demoMoves.push({ id: 'm' + Math.random().toString(36).slice(2), slotId: slot.id, fromDate, toDate, toStart });
  (demo.events[slot.id] ??= []).unshift({
    id: String(Date.now()), kind: 'troca', at: new Date().toISOString(),
    note: `Aula de ${fromDate.split('-').reverse().slice(0, 2).join('/')} às ${slot.start} movida para ${toDate.split('-').reverse().slice(0, 2).join('/')} às ${toStart}.${shortNotice(fromDate, slot.start) ? ' (menos de 24 h de antecedência, autorizado pela administração)' : ''}`,
  });
}

// Desfaz a mudança (a aula volta para a data original), enquanto a aula nova não começou.
export async function undoMove(user: User, m: LessonMove): Promise<void> {
  // Professor só vê (e desfaz) as próprias mudanças; com menos de 24 h para a data original, só a administração.
  if (user.role !== 'admin' && shortNotice(m.fromDate, m.fromStart)) {
    throw new Error('Faltam menos de 24 horas para a data original. Fale com a Lyrics.');
  }
  if (!DEMO) {
    const { error } = await supabase.rpc('undo_move', { p_move: m.id });
    if (error) throw new Error(error.message);
    return;
  }
  if (!canMoveLesson(m.toDate, m.toStart)) throw new Error('A aula nova já começou ou já passou. Não é possível desfazer.');
  const i = demoMoves.findIndex((x) => x.id === m.id);
  if (i >= 0) demoMoves.splice(i, 1);
}

// Muda o HORÁRIO FIXO (dia, hora ou os dois) daqui para frente. As regras estão em mudar-horario-fixo.sql.
export async function changeSlot(user: User, slot: Slot, weekday: number, start: string): Promise<void> {
  if (!DEMO) {
    const { error } = await supabase.rpc('change_slot', { p_slot: slot.id, p_weekday: weekday, p_start: start });
    if (error) throw new Error(error.message);
    return;
  }
  const sl = demo.slots.find((x) => x.id === slot.id);
  if (!sl) throw new Error('Horário não encontrado.');
  if (user.role !== 'admin' && sl.teacherId !== user.id) throw new Error('Você só pode mudar o seu próprio horário.');
  if (weekday === sl.weekday && start === sl.start) throw new Error('Escolha um dia ou horário diferente do atual.');
  if (demo.slots.some((x) => x.id !== sl.id && x.weekday === weekday && x.start === start)) throw new Error('Este horário já é de um professor.');
  let firstOld = todayISO();
  while (new Date(firstOld + 'T12:00:00').getDay() !== sl.weekday || isClosed(firstOld) || !canMoveLesson(firstOld, sl.start)) firstOld = addDaysISO(firstOld, 1);
  if (user.role !== 'admin' && shortNotice(firstOld, sl.start)) throw new Error('Faltam menos de 24 horas para a próxima aula. Fale com a Lyrics.');
  let firstNew = addDaysISO(firstOld, ((weekday + 6) % 7) - ((sl.weekday + 6) % 7));
  while (isClosed(firstNew) || !canMoveLesson(firstNew, start)) firstNew = addDaysISO(firstNew, 7);
  if (sl.paidUntil && firstOld <= sl.paidUntil) {
    let left = 0;
    for (let d = firstOld; d <= sl.paidUntil; d = addDaysISO(d, 7)) if (!isClosed(d)) left++;
    let end = firstNew;
    for (let k = 1; k < left;) { end = addDaysISO(end, 7); if (!isClosed(end)) k++; }
    sl.paidUntil = end;
  }
  for (let i = demoMoves.length - 1; i >= 0; i--) if (demoMoves[i].slotId === sl.id && demoMoves[i].fromDate >= firstOld) demoMoves.splice(i, 1);
  sl.weekday = weekday; sl.start = start; sl.end = `${String(Number(start.slice(0, 2)) + 1).padStart(2, '0')}:00`; sl.since = firstNew;
  demoSyncPlan(sl.teacherId);
}

// Mover uma reserva AVULSA (um dia só): mesma regra de 24 h (aviso) e prazo de 7 dias a partir da data original.
export async function moveAvulso(user: User, a: Avulso, toDate: string, toStart: string): Promise<void> {
  if (user.role !== 'admin') throw new Error('Apenas administradores podem mover reservas.');
  if (!DEMO) {
    const { error } = await supabase.rpc('move_avulso', { p_id: a.id, p_to: toDate, p_to_start: toStart });
    if (error) throw new Error(error.message);
    return;
  }
  const cur = demoAvulsos.find((x) => x.id === a.id);
  if (!cur) throw new Error('Reserva não encontrada.');
  if (!canMoveLesson(cur.date, cur.start)) throw new Error('Esta reserva já começou ou já passou. Não é possível mover.');
  const base = cur.origDate ?? cur.date;
  const limit = avulsoMoveLimit(base);
  if (toDate > limit) throw new Error(`O prazo para mover é de 7 dias (até ${limit.split('-').reverse().slice(0, 2).join('/')}). Depois disso o horário é perdido.`);
  if (new Date(`${toDate}T${toStart}:00`).getTime() <= Date.now()) throw new Error('Escolha uma data e horário no futuro.');
  if (!hoursFor(new Date(toDate + 'T12:00:00').getDay()).includes(toStart)) throw new Error('A sala não funciona neste horário.');
  if (toDate === cur.date && toStart === cur.start) throw new Error('Escolha um horário diferente do atual.');
  if ((await getTakenOn(toDate)).includes(toStart)) throw new Error(`O horário das ${toStart} está ocupado nesse dia.`);
  const origStart = cur.origStart ?? cur.start;
  cur.date = toDate; cur.start = toStart; cur.end = endOf(toStart);
  const back = toDate === base && toStart === origStart;
  cur.origDate = back ? null : base; cur.origStart = back ? null : origStart;
}

// ---------- relatório mensal da sala (administradores) ----------
export type MonthlyReport = {
  month: string;            // AAAA-MM
  generated_at: string;     // ISO
  room: { capacity: number; occupied: number; by_weekday: number[] };
  lessons: { done: number; missed: number; by_teacher: { teacher: string; slots: number; done: number; missed: number }[] };
  finance: {
    received_cents: number; pending_cents: number; discount_cents: number;
    charges: { teacher: string; note: string | null; cents: number; status: string; method: string | null; due: string }[];
  };
  coupons: { code: string; uses: number; discount_cents: number }[];
  avulsos: { date: string; start: string; who: string; note: string | null; cents: number }[];
  teachers: { name: string; plan_until: string | null; slots: number }[];
  cash: {
    opening_cents: number; closing_cents: number;
    in_teachers_cents: number; in_students_cents: number; in_plan_cents: number; out_expenses_cents: number;
    admin_kept_cents: number; admin_withdrawn_cents: number; admin_balance_cents: number;
    entries: LedgerEntry[];               // lançamentos do mês (alunos do admin, plano, retiradas, despesas)
  };
};

export async function getMonthlyReport(month: string): Promise<MonthlyReport> {
  if (!DEMO) {
    const { data, error } = await supabase.rpc('monthly_report', { p_month: month });
    if (error) throw new Error(error.message);
    return data as MonthlyReport;
  }
  const inMonth = (iso: string) => iso.slice(0, 7) === month;
  const events = Object.entries(demo.events).flatMap(([sid, list]) => list.map((e) => ({ ...e, sid }))).filter((e) => inMonth(e.at));
  const by = new Map<string, { teacher: string; slots: number; done: number; missed: number }>();
  demo.slots.forEach((x) => {
    const r = by.get(x.teacherId) ?? { teacher: x.teacher, slots: 0, done: 0, missed: 0 };
    r.slots += 1; by.set(x.teacherId, r);
  });
  events.forEach((e) => {
    const sl = demo.slots.find((x) => x.id === e.sid);
    const r = sl && by.get(sl.teacherId);
    if (r && e.kind === 'aula') r.done += 1;
    if (r && e.kind === 'falta') r.missed += 1;
  });
  const charges = demo.charges.filter((x) => inMonth(x.due));
  const sum = (st: (s: string) => boolean) => charges.filter((x) => st(x.status)).reduce((a, x) => a + x.cents, 0);
  return {
    month, generated_at: new Date().toISOString(),
    room: { capacity: 74, occupied: demo.slots.length,
      by_weekday: [0, 1, 2, 3, 4, 5, 6].map((d) => demo.slots.filter((x) => x.weekday === d).length) },
    lessons: { done: events.filter((e) => e.kind === 'aula').length, missed: events.filter((e) => e.kind === 'falta').length, by_teacher: [...by.values()] },
    finance: {
      received_cents: sum((x) => x === 'paid'), pending_cents: sum((x) => x !== 'paid'), discount_cents: 0,
      charges: charges.map((x) => ({ teacher: x.teacher, note: x.note ?? null, cents: x.cents, status: x.status, method: x.method, due: x.due })),
    },
    coupons: demoCoupons.filter((k) => k.uses > 0).map((k) => ({ code: k.code, uses: k.uses, discount_cents: 0 })),
    avulsos: demoAvulsos.filter((a) => inMonth(a.date)).map((a) => ({ date: a.date, start: a.start, who: a.who, note: a.note, cents: a.cents })),
    teachers: demo.teachers.map((t) => ({ name: t.name, plan_until: t.plan_until ?? null, slots: demo.slots.filter((x) => x.teacherId === t.id).length })),
    cash: demoCashReport(month),
  };
}

// ---------- caixa da sala ----------
// O caixa é ACUMULADO (não zera na virada do mês). Entra: pagamentos dos professores, dinheiro dos alunos do admin
// enquanto o caixa está abaixo da meta, e o depósito do plano do admin (depois da meta). Sai: despesas da sala.
// Depois da meta, o dinheiro dos alunos do admin fica com ele (saldo a retirar), menos o plano que deposita no caixa.
export type LedgerKind = 'aluno_caixa' | 'aluno_meu' | 'plano' | 'retirada' | 'despesa';
export type LedgerEntry = { id: string; kind: LedgerKind; amount_cents: number; note: string | null; at: string };
export type CashSummary = {
  goal_cents: number; cash_cents: number; reached: boolean;
  teachers_cents: number; students_to_cash_cents: number; plan_deposits_cents: number; expenses_cents: number;
  admin_balance_cents: number;            // quanto o admin pode retirar
  my_slots: number; my_plan_cents: number; plan_due: boolean; // plano a depositar neste ciclo de 4 semanas
  entries: LedgerEntry[];                 // mais recentes primeiro
};

const demoLedger: LedgerEntry[] = [];
const sumKind = (list: LedgerEntry[], k: LedgerKind) => list.filter((e) => e.kind === k).reduce((a, e) => a + e.amount_cents, 0);
const demoTeachersPaid = () => demo.charges.filter((x) => x.status === 'paid' && x.teacher !== demo.users.admin.name).reduce((a, x) => a + x.cents, 0);

export async function getCashSummary(): Promise<CashSummary> {
  if (!DEMO) {
    const { data, error } = await supabase.rpc('cash_summary');
    if (error) throw new Error(error.message);
    return data as CashSummary;
  }
  const teachers = demoTeachersPaid();
  const toCash = sumKind(demoLedger, 'aluno_caixa'), deposits = sumKind(demoLedger, 'plano'), exp = sumKind(demoLedger, 'despesa');
  const cash = teachers + toCash + deposits - exp;
  const mySlots = demo.slots.filter((x) => x.teacherId === demo.users.admin.id).length;
  const limit = addDaysISO(todayISO(), -27);
  const paidThisCycle = demoLedger.some((e) => e.kind === 'plano' && e.at.slice(0, 10) >= limit);
  return {
    goal_cents: CASH_GOAL_CENTS, cash_cents: cash, reached: cash >= CASH_GOAL_CENTS,
    teachers_cents: teachers, students_to_cash_cents: toCash, plan_deposits_cents: deposits, expenses_cents: exp,
    admin_balance_cents: sumKind(demoLedger, 'aluno_meu') - deposits - sumKind(demoLedger, 'retirada'),
    my_slots: mySlots, my_plan_cents: totalCents(mySlots),
    plan_due: cash >= CASH_GOAL_CENTS && mySlots > 0 && !paidThisCycle,
    entries: [...demoLedger].reverse(),
  };
}

// Lançamentos do caixa. Para 'aluno', o app decide o destino: caixa (abaixo da meta) ou saldo do admin (depois da meta).
export type CashAction = 'aluno' | 'plano' | 'retirada' | 'despesa';
export async function addCashEntry(action: CashAction, amountCents: number, note: string): Promise<LedgerEntry> {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new Error('Informe um valor maior que zero.');
  if (action === 'despesa' && !note.trim()) throw new Error('Descreva a despesa.');
  if (!DEMO) {
    const { data, error } = await supabase.rpc('add_cash_entry', { p_action: action, p_amount_cents: amountCents, p_note: note.trim() || null });
    if (error) throw new Error(error.message);
    return data as LedgerEntry;
  }
  const before = await getCashSummary();
  if (action === 'retirada' && amountCents > before.admin_balance_cents) throw new Error('A retirada é maior que o seu saldo.');
  const kind: LedgerKind = action === 'aluno' ? (before.reached ? 'aluno_meu' : 'aluno_caixa') : action;
  const entry: LedgerEntry = { id: 'l' + Date.now() + Math.random().toString(36).slice(2, 5), kind, amount_cents: amountCents,
    note: note.trim() || null, at: new Date().toISOString() };
  demoLedger.push(entry);
  return entry;
}

function demoCashReport(month: string): MonthlyReport['cash'] {
  const inM = (iso: string) => iso.slice(0, 7) === month;
  const before = (iso: string) => iso.slice(0, 7) < month;
  const teacherPaid = demo.charges.filter((x) => x.status === 'paid' && x.teacher !== demo.users.admin.name);
  const delta = (list: LedgerEntry[]) => sumKind(list, 'aluno_caixa') + sumKind(list, 'plano') - sumKind(list, 'despesa');
  const ledgerM = demoLedger.filter((e) => inM(e.at)), ledgerB = demoLedger.filter((e) => before(e.at));
  const inTeachers = teacherPaid.filter((x) => inM(x.due)).reduce((a, x) => a + x.cents, 0);
  const opening = teacherPaid.filter((x) => before(x.due)).reduce((a, x) => a + x.cents, 0) + delta(ledgerB);
  const inStudents = sumKind(ledgerM, 'aluno_caixa'), inPlan = sumKind(ledgerM, 'plano'), out = sumKind(ledgerM, 'despesa');
  return {
    opening_cents: opening, closing_cents: opening + inTeachers + inStudents + inPlan - out,
    in_teachers_cents: inTeachers, in_students_cents: inStudents, in_plan_cents: inPlan, out_expenses_cents: out,
    admin_kept_cents: sumKind(ledgerM, 'aluno_meu'), admin_withdrawn_cents: sumKind(ledgerM, 'retirada'),
    admin_balance_cents: sumKind(demoLedger, 'aluno_meu') - sumKind(demoLedger, 'plano') - sumKind(demoLedger, 'retirada'),
    entries: ledgerM,
  };
}

// ---------- aula adicional (5ª semana do mês) ----------
export type ExtraLesson = { date: string; weekday: number; start: string; cents: number };

// Aulas adicionais que o professor pode contratar agora (só existem quando o mês tem a 5ª semana).
export async function listExtraLessons(user: User): Promise<ExtraLesson[]> {
  if (!DEMO) {
    const { data, error } = await supabase.rpc('extra_lessons');
    if (error) throw new Error(error.message);
    return data as ExtraLesson[];
  }
  const t = demo.teachers.find((x) => x.id === user.id);
  if (!t?.plan_until || t.plan_until < todayISO()) return [];
  // Pediu a renovação: o plano novo já cobre essas datas, então a aula adicional deixa de ser oferecida.
  if (demo.charges.some((x) => x.teacher === user.name && x.status === 'pending' && (x.note ?? '').startsWith('Renovação do plano'))) return [];
  const mine = demo.slots.filter((x) => x.teacherId === user.id);
  const cents = extraLessonCents(mine.length);
  return extraLessonDates(t.plan_until, mine)
    .filter((e) => !demoAvulsos.some((a) => a.date === e.date && a.start === e.start && a.who === user.name))
    .map((e) => ({ ...e, cents }));
}

// Gera o pedido (aguardando confirmação do pagamento) e reserva a aula adicional naquele dia.
export async function buyExtraLesson(user: User, e: ExtraLesson): Promise<{ cents: number }> {
  if (!DEMO) {
    const { data, error } = await supabase.rpc('buy_extra_lesson', { p_date: e.date, p_start: e.start });
    if (error) throw new Error(error.message);
    return data as { cents: number };
  }
  const left = await listExtraLessons(user);
  const ok = left.find((x) => x.date === e.date && x.start === e.start);
  if (!ok) throw new Error('Esta aula adicional não está mais disponível.');
  const av: Avulso = { id: 'v' + Math.random().toString(36).slice(2), roomId: 'Sala', date: e.date, start: e.start, end: endOf(e.start),
    who: user.name, note: 'Aula adicional', cents: ok.cents };
  demoAvulsos.push(av);
  const cid = 'c' + Date.now();
  demo.charges.push({ id: cid, teacher: user.name, cents: ok.cents, status: 'pending', method: null,
    note: `Aula adicional · ${e.date.split('-').reverse().join('/')} ${e.start}`,
    due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), origin: 'teacher' });
  demoOrders[cid] = { slotIds: [], createdAt: new Date().toISOString(), discount: 0, coupon: null, kind: 'adicional', avulsoIds: [av.id] };
  return { cents: ok.cents };
}

// Exclui um lançamento do caixa (digitado errado, por exemplo). Recusa só se o saldo do administrador ficaria negativo.
export async function deleteCashEntry(id: string): Promise<void> {
  if (!DEMO) {
    const { error } = await supabase.rpc('delete_cash_entry', { p_id: id });
    if (error) throw new Error(error.message);
    return;
  }
  const i = demoLedger.findIndex((e) => e.id === id);
  if (i < 0) throw new Error('Lançamento não encontrado.');
  const [removed] = demoLedger.splice(i, 1);
  const after = await getCashSummary();
  // O caixa pode ficar negativo (é como se controla quanto precisa voltar); só o saldo do administrador não pode.
  if (after.admin_balance_cents < 0) {
    demoLedger.splice(i, 0, removed);
    throw new Error('Não dá para excluir: o seu saldo ficaria negativo por causa de retiradas já feitas.');
  }
}

// ---------- cupom de preço promocional: situação do professor ----------
export type MyPromo = { code: string; cap_cents: number; cycles: number; used: number; remaining: number };

// O professor tem um cupom de preço valendo por vários planos? `remaining` = quantas renovações ainda vêm com o preço do cupom.
export async function getMyPromo(user: User): Promise<MyPromo | null> {
  if (!DEMO) {
    const { data, error } = await supabase.rpc('my_promo');
    if (error) throw new Error(error.message);
    return (data as MyPromo | null) ?? null;
  }
  const pr = demoPromo[user.name];
  return pr ? { code: pr.code, cap_cents: pr.cap, cycles: pr.cycles, used: pr.used, remaining: Math.max(pr.cycles - pr.used, 0) } : null;
}


// ---------- vitrine de professores e interessados ----------
export const INSTRUMENTS = [
  'Violão', 'Guitarra', 'Baixo', 'Bateria', 'Teclado', 'Piano', 'Canto', 'Ukulele',
  'Violino', 'Saxofone', 'Flauta', 'Percussão', 'Teoria musical', 'Produção musical',
];

export type PublicTeacher = { id: string; name: string; instruments: string[]; bio: string | null };
export type LeadStatus = 'novo' | 'contatado' | 'fechado' | 'descartado';
export type Lead = {
  id: string; teacher_id: string; student_id: string | null; student_name: string; student_whatsapp: string; instrument: string | null; message: string | null;
  status: LeadStatus; created_at: string; teacher_name: string; teacher_phone?: string | null;
};
export type Showcase = { instruments: string[]; bio: string | null; listed: boolean; phone: string | null };

const demoShowcase: Record<string, Showcase> = {
  a1: { instruments: ['Guitarra'], bio: 'Administrador e professor.', listed: true, phone: '(12) 90000-0099' },
  t1: { instruments: ['Violão', 'Canto'], bio: 'Aulas para iniciantes e para quem quer subir de nível.', listed: true, phone: '(12) 90000-0001' },
  t2: { instruments: ['Bateria', 'Percussão'], bio: 'Groove, leitura e técnica, do básico ao palco.', listed: true, phone: '(12) 90000-0002' },
};
const demoLeads: Lead[] = [
  { id: 'l1', teacher_id: 't1', student_id: null, teacher_name: 'Marina Costa', teacher_phone: '(12) 90000-0001', student_name: 'Aluno Exemplo',
    student_whatsapp: '12900000000', instrument: 'Violão', message: 'Quero começar do zero.', status: 'novo', created_at: new Date().toISOString() },
];

export async function listPublicTeachers(): Promise<PublicTeacher[]> {
  if (DEMO) {
    const people = [...demo.teachers.map((t) => ({ id: t.id, name: t.name })), { id: demo.users.admin.id, name: demo.users.admin.name }];
    return people.filter((t) => demoShowcase[t.id]?.listed && demoShowcase[t.id].instruments.length)
      .map((t) => ({ id: t.id, name: t.name, instruments: demoShowcase[t.id].instruments, bio: demoShowcase[t.id].bio }));
  }
  const { data, error } = await supabase.rpc('public_teachers');
  if (error) throw error;
  return (data ?? []) as PublicTeacher[];
}

// O aluno pede contato. O WhatsApp do professor não passa por aqui.
export async function requestLesson(r: { teacherId: string; name: string; whatsapp: string; instrument: string; message: string }) {
  const digits = r.whatsapp.replace(/\D/g, '');
  if (r.name.trim().length < 2) throw new Error('Informe o seu nome.');
  if (digits.length < 10 || digits.length > 13) throw new Error('Informe um WhatsApp válido, com DDD.');
  if (DEMO) {
    const t = demo.teachers.find((x) => x.id === r.teacherId) ?? (r.teacherId === demo.users.admin.id ? demo.users.admin : undefined);
    demoLeads.unshift({ id: 'l' + Date.now(), teacher_id: r.teacherId, student_id: null, teacher_name: t?.name ?? '', teacher_phone: demoShowcase[r.teacherId]?.phone,
      student_name: r.name.trim(), student_whatsapp: digits, instrument: r.instrument || null, message: r.message.trim() || null,
      status: 'novo', created_at: new Date().toISOString() });
    return;
  }
  const { error } = await supabase.rpc('request_lesson', {
    p_teacher: r.teacherId, p_name: r.name, p_whatsapp: r.whatsapp, p_instrument: r.instrument || null, p_message: r.message || null,
  });
  if (error) throw new Error(error.message);
}

export async function listLeads(user: User): Promise<Lead[]> {
  if (DEMO) return demoLeads.filter((l) => user.role === 'admin' || l.teacher_id === user.id).map((l) => ({ ...l }));
  const { data, error } = await supabase.rpc('my_leads');
  if (error) throw error;
  return (data ?? []) as Lead[];
}

export async function setLeadStatus(id: string, status: LeadStatus) {
  if (DEMO) { const l = demoLeads.find((x) => x.id === id); if (l) l.status = status; return; }
  const { error } = await supabase.rpc('set_lead_status', { p_lead: id, p_status: status });
  if (error) throw new Error(error.message);
}

export async function getMyShowcase(user: User): Promise<Showcase> {
  if (DEMO) return { ...(demoShowcase[user.id] ?? { instruments: [], bio: null, listed: true, phone: null }) };
  const { data, error } = await supabase.rpc('my_showcase');
  if (error) throw error;
  return data as Showcase;
}

export async function saveMyShowcase(user: User, v: { instruments: string[]; bio: string; listed: boolean }) {
  if (DEMO) {
    demoShowcase[user.id] = { ...(demoShowcase[user.id] ?? { phone: null }), instruments: v.instruments, bio: v.bio.trim() || null, listed: v.listed };
    return;
  }
  const { error } = await supabase.rpc('update_my_showcase', { p_instruments: v.instruments, p_bio: v.bio, p_listed: v.listed });
  if (error) throw new Error(error.message);
}

// "Aluno fechou aulas": vira aluno ativo na lista do professor e, se escolhido, entra em um horário livre dele.
export async function closeLead(lead: Lead, slotId: string | null) {
  if (DEMO) {
    const l = demoLeads.find((x) => x.id === lead.id);
    if (!l) return;
    if (!l.student_id) {
      l.student_id = 'a' + Date.now();
      demoStudents.push({ id: l.student_id, owner: l.teacher_id, name: l.student_name, phone: l.student_whatsapp,
        note: `Veio pela lista de professores${l.instrument ? ` (${l.instrument})` : ''}.` });
    }
    if (slotId) {
      const sl = demo.slots.find((x) => x.id === slotId);
      if (sl && l.student_id) {
        const cur = demoStudentsOf(sl);
        if (!cur.some((x) => x.id === l.student_id)) {
          if (cur.length >= MAX_SLOT_STUDENTS) throw new Error(`Este horário já tem ${MAX_SLOT_STUDENTS} alunos. Esse é o máximo.`);
          demoSetStudents(sl, [...cur, { id: l.student_id, name: l.student_name }]);
        }
      }
    }
    l.status = 'fechado';
    return;
  }
  const { error } = await supabase.rpc('close_lead', { p_lead: lead.id, p_slot: slotId });
  if (error) throw new Error(error.message);
}

// ---------- acompanhar a aula (câmera): código fixo por aluno ----------
export type WatchInfo = { code: string; devices: number; recent: { at: string; result: 'live' | 'wait' | 'limit' }[] };
export type WatchResult =
  | { status: 'live'; student: string; until: string; stream: string | null }
  | { status: 'wait'; student: string; next: { date: string; start: string } | null }
  | { status: 'limit'; student: string }
  | { status: 'invalid' | 'blocked' };
export const WATCH_MAX_DEVICES = 4;

const demoWatch: Record<string, { code: string; devices: string[] }> = {};
const demoCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
const demoWatchOf = (id: string) => (demoWatch[id] ??= { code: demoCode(), devices: [] });

// O professor (dono do aluno) ou o administrador vê o código do aluno e quantos aparelhos já usaram.
export async function getWatchInfo(studentId: string): Promise<WatchInfo> {
  if (DEMO) { const w = demoWatchOf(studentId); return { code: w.code, devices: w.devices.length, recent: [] }; }
  const { data, error } = await supabase.rpc('watch_info', { p_student: studentId });
  if (error) throw new Error(error.message);
  return data as WatchInfo;
}

// Gera outro código: o antigo para de funcionar e os aparelhos são liberados.
export async function regenerateWatchCode(studentId: string): Promise<string> {
  if (DEMO) { const w = demoWatchOf(studentId); w.code = demoCode(); w.devices = []; return w.code; }
  const { data, error } = await supabase.rpc('regenerate_watch_code', { p_student: studentId });
  if (error) throw new Error(error.message);
  return data as string;
}

// Tela pública do responsável: sem login. O servidor confere a agenda na hora, então mudança de horário vale sozinha.
export async function watchLesson(code: string, device: string): Promise<WatchResult> {
  if (DEMO) {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const hit = demoStudents.find((s) => demoWatchOf(s.id).code === clean);
    if (!hit) return { status: 'invalid' };
    const w = demoWatchOf(hit.id);
    if (!w.devices.includes(device)) {
      if (w.devices.length >= WATCH_MAX_DEVICES) return { status: 'limit', student: hit.name.split(' ')[0] };
      w.devices.push(device);
    }
    return { status: 'wait', student: hit.name.split(' ')[0], next: null };
  }
  const { data, error } = await supabase.rpc('watch_lesson', { p_code: code, p_device: device });
  if (error) throw new Error(error.message);
  return data as WatchResult;
}
