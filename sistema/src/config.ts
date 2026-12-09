// Regras do negócio. Para mudar preços ou horários, mude só aqui
// (e a função price_per_slot no supabase/schema.sql, que repete a mesma regra no servidor).

// O plano vale 4 SEMANAS (4 aulas por horário), contadas a partir do dia em que o pagamento é confirmado.
// Não depende do começo do mês: se confirmou dia 25, vai até dia 21 do mês seguinte (28 dias).
export const PLAN_WEEKS = 4;
export const PLAN_DAYS = PLAN_WEEKS * 7;

// Datas locais em AAAA-MM-DD.
export const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayISO = () => isoOf(new Date());
export const addDaysISO = (iso: string, days: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return isoOf(d);
};
export const fmtBR = (iso: string) => iso.split('-').reverse().join('/');
// Último dia do plano que começa em `start` (28 dias contando o primeiro).
export const planEnd = (start: string) => addDaysISO(start, PLAN_DAYS - 1);

// RECESSO DE FIM DE ANO: o estúdio fecha de 24/12 até o domingo antes da primeira segunda-feira de janeiro.
// Aula que cairia no recesso não conta: o pacote ganha uma semana. (Mesma regra em supabase/recesso-fim-de-ano.sql.)
const weekdayOf = (iso: string) => new Date(iso + 'T12:00:00').getDay();
export const isClosed = (iso: string) => {
  const month = iso.slice(5, 7);
  if (month === '12') return Number(iso.slice(8)) >= 24;
  if (month !== '01') return false;
  let monday = `${iso.slice(0, 4)}-01-01`;
  while (weekdayOf(monday) !== 1) monday = addDaysISO(monday, 1);
  return iso < monday;
};
// Próximo recesso (ou o atual): para avisar com antecedência.
export const nextRecess = (from = todayISO()) => {
  let start = from;
  while (!isClosed(start)) start = addDaysISO(start, 1);
  let end = start;
  while (isClosed(addDaysISO(end, 1))) end = addDaysISO(end, 1);
  return { start, end, soon: start <= addDaysISO(from, 30) };
};
// Fim do pacote com as aulas do recesso empurradas para depois.
export function recessEnd(from: string, end: string, weekday: number) {
  let first = from;
  while (weekdayOf(first) !== weekday) first = addDaysISO(first, 1);
  if (first > end) return end;
  let n = 0, lastRaw = first;
  for (let d = first; d <= end; d = addDaysISO(d, 7)) { n++; lastRaw = d; }
  let d = first, k = 0;
  for (;;) {
    if (!isClosed(d)) k++;
    if (k === n) break;
    d = addDaysISO(d, 7);
  }
  return addDaysISO(end, Math.round((Date.parse(d) - Date.parse(lastRaw)) / 864e5));
}
// Data da primeira das 4 aulas do pacote que termina em `paidUntil` (sem contar o recesso).
export function planStart(paidUntil: string, weekday: number) {
  let d = paidUntil, n = 0;
  for (;;) {
    if (weekdayOf(d) === weekday && !isClosed(d) && ++n === PLAN_WEEKS) return d;
    d = addDaysISO(d, -1);
  }
}

// Valor do plano de 4 semanas por horário semanal, conforme a quantidade de horários fechados.
export const TIERS = [
  { upTo: 3, cents: 15000, text: 'Até 3 horários' },
  { upTo: 6, cents: 12000, text: 'De 4 a 6 horários' },
  { upTo: Infinity, cents: 10000, text: 'Acima de 6 horários' },
];

export const pricePerSlot = (count: number) =>
  count <= 0 ? 0 : TIERS.find((t) => count <= t.upTo)!.cents;

export const totalCents = (count: number) => count * pricePerSlot(count);

// Mover uma aula (só o administrador). O prazo de 24 horas é a regra combinada com os PROFESSORES:
// para o administrador não bloqueia, só avisa que está fora do prazo. Aula que já começou/passou não se move.
// Horário avulso (um dia só) não se move: só horários fixos de pacote.
export const MOVE_MIN_HOURS = 24;
export const hoursUntilLesson = (date: string, start: string, now = new Date()) =>
  (new Date(`${date}T${start}:00`).getTime() - now.getTime()) / 36e5;
export const canMoveLesson = (date: string, start: string) => hoursUntilLesson(date, start) > 0;
export const shortNotice = (date: string, start: string) => hoursUntilLesson(date, start) < MOVE_MIN_HOURS;
// Professor: o prazo de 24 horas é BLOQUEIO (para o administrador é só um aviso). O servidor confere de novo.
export const canTeacherMove = (date: string, start: string) => hoursUntilLesson(date, start) >= MOVE_MIN_HOURS;

// Reserva avulsa (um dia só): pode ir até 7 dias depois da data ORIGINAL. Passou disso, perde o horário.
export const AVULSO_MOVE_DAYS = 7;
export const avulsoMoveLimit = (originalDate: string) => addDaysISO(originalDate, AVULSO_MOVE_DAYS);

// Última data para onde uma aula pode ser movida: dentro do pacote pago; se a aula é da última semana do pacote,
// até 7 dias depois do fim. Sem vencimento: 28 dias. (O servidor confere de novo.)
export const moveLimitDate = (paidUntil: string | null | undefined, fromDate: string) =>
  !paidUntil ? addDaysISO(todayISO(), 28)
    : fromDate > addDaysISO(paidUntil, -7) ? addDaysISO(paidUntil, 7) : paidUntil;

// Próximas aulas de um horário fixo (datas), até o fim do pacote pago ou, sem vencimento, 4 semanas.
export function nextLessonDates(weekday: number, paidUntil?: string | null, max = 5, since?: string | null) {
  const out: string[] = [];
  const limit = paidUntil && paidUntil >= todayISO() ? paidUntil : addDaysISO(todayISO(), PLAN_DAYS - 1);
  for (let i = 0; i <= PLAN_DAYS * 2 && out.length < max; i++) {
    const iso = addDaysISO(todayISO(), i);
    if (iso > limit) break;
    if (new Date(iso + 'T12:00:00').getDay() === weekday && !(since && iso < since) && !isClosed(iso)) out.push(iso);
  }
  return out;
}

// Grade de horários, em blocos de 1 hora.
// Segunda a sexta: 9h às 22h. Sábado: 9h às 18h. Domingo fechado.
export const OPEN_WEEKDAYS = [1, 2, 3, 4, 5, 6];
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => hh(from + i));

export const hoursFor = (weekday: number) => (weekday === 6 ? range(9, 18) : range(9, 22));
export const endOf = (start: string) => hh(Number(start.slice(0, 2)) + 1);

// Dados do estúdio (tela Conta).
export const STUDIO = {
  name: 'Lyrics',
  by: 'by Casa 90 Music Center',
  address: 'Avenida Cassiopeia, 118',
  hours: [
    { days: 'Segunda a sexta', time: '9h às 22h' },
    { days: 'Sábado', time: '9h às 18h' },
  ],
  // WhatsApp que recebe os pedidos (só números, com 55 e DDD). Definido em EXPO_PUBLIC_WHATSAPP no arquivo .env.
  whatsapp: process.env.EXPO_PUBLIC_WHATSAPP ?? '',
  instagram: '@ensino.lyrics',
  instagramUrl: 'https://instagram.com/ensino.lyrics',
};

// Caixa da sala: enquanto o caixa do mês não chegar a esta meta, todo o dinheiro dos alunos do administrador
// (que também é professor) entra 100% no caixa e o plano dele da sala não é cobrado.
// Bateu a meta: ele passa a pagar só o valor do plano dele, e o dinheiro dos alunos fica com ele.
export const CASH_GOAL_CENTS = 170000;

// Aula adicional (5ª semana): se o dia da aula cai na 5ª ocorrência daquele dia da semana no mês (dia 29 em diante),
// o professor pode contratar essa aula a mais. O valor é 1/4 do valor do plano daquele horário (o plano é de 4 aulas).
export const extraLessonCents = (slotCount: number) => Math.round(pricePerSlot(slotCount) / 4);

// Próxima aula de cada horário DEPOIS do fim do plano, quando ela é a 5ª do mês (dia 29, 30 ou 31).
export function extraLessonDates(planUntil: string, slots: { weekday: number; start: string }[]) {
  const out: { date: string; weekday: number; start: string }[] = [];
  for (const sl of slots) {
    for (let i = 1; i <= 7; i++) {
      const date = addDaysISO(planUntil, i);
      if (new Date(date + 'T12:00:00').getDay() === sl.weekday) {
        if (Number(date.slice(8)) >= 29) out.push({ date, weekday: sl.weekday, start: sl.start });
        break;
      }
    }
  }
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

// Mesmo horário, mesmo professor: até 3 alunos na mesma aula.
export const MAX_SLOT_STUDENTS = 3;

// Onde a agenda mostra um horário: no dia e hora da PRÓXIMA aula dele. Se essa próxima aula foi movida
// (só aquela data), aparece no dia/hora novos com `date`; depois que ela passa, volta ao horário fixo.
export function shownLesson(
  slot: { id: string; weekday: number; start: string; since?: string | null },
  moves: { slotId: string; fromDate: string; toDate: string; toStart: string }[],
) {
  const own = moves.filter((m) => m.slotId === slot.id);
  const notOver = (date: string, start: string) => hoursUntilLesson(date, start) > -1;
  let regular = '';
  for (let i = 0; i <= 42 && !regular; i++) {
    const iso = addDaysISO(todayISO(), i);
    if (new Date(iso + 'T12:00:00').getDay() === slot.weekday && !(slot.since && iso < slot.since)
      && !isClosed(iso) && notOver(iso, slot.start) && !own.some((m) => m.fromDate === iso)) regular = iso;
  }
  const moved = own.filter((m) => notOver(m.toDate, m.toStart))
    .sort((a, b) => (a.toDate + a.toStart).localeCompare(b.toDate + b.toStart))[0];
  return moved && (!regular || moved.toDate + moved.toStart < regular + slot.start)
    ? { weekday: new Date(moved.toDate + 'T12:00:00').getDay(), start: moved.toStart, date: moved.toDate as string | null }
    : { weekday: slot.weekday, start: slot.start, date: null as string | null };
}
