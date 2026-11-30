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

// Valor do plano de 4 semanas por horário semanal, conforme a quantidade de horários fechados.
export const TIERS = [
  { upTo: 3, cents: 15000, text: 'Até 3 horários' },
  { upTo: 6, cents: 12000, text: 'De 4 a 6 horários' },
  { upTo: Infinity, cents: 10000, text: 'Acima de 6 horários' },
];

export const pricePerSlot = (count: number) =>
  count <= 0 ? 0 : TIERS.find((t) => count <= t.upTo)!.cents;

export const totalCents = (count: number) => count * pricePerSlot(count);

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
