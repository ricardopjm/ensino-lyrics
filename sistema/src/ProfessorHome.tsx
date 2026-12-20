import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { PLAN_WEEKS, addDaysISO, fmtBR, isoOf, nextRecess, planStart, shownLesson, todayISO } from './config';
import Atalhos from './Atalhos';
import { useLive } from './live';
import { notify } from './notify';
import { openWhatsApp } from './whatsapp';
import { useAuth } from './lib/auth';
import { ExtraLesson, LessonMove, MyPlan, MyPromo, ReportRow, Slot, WEEKDAYS, brl, buyExtraLesson, getMyPendingOrders, getMyPlan, getMyPromo, getWeeklyReport, listExtraLessons, listMoves, listSlots, listStudents } from './lib/data';
import { c, f, label, lCurve } from './theme';
import { Button, Chevron, Chip, Group, ListRow, Pill, Section, StatStrip, s } from './ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const mondayISO = (iso: string) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoOf(d);
};

type Plan = MyPlan;

// Tela inicial do professor: plano de 4 semanas, aulas que faltam, alunos, semana e como contratar/renovar.
export default function ProfessorHome() {
  const { user } = useAuth();
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [students, setStudents] = useState<number | null>(null);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [pending, setPending] = useState<{ count: number; total_cents: number } | null>(null);
  const [error, setError] = useState('');
  const [extras, setExtras] = useState<ExtraLesson[]>([]);
  const [busy, setBusy] = useState(false);
  const [promo, setPromo] = useState<MyPromo | null>(null);
  const [moves, setMoves] = useState<LessonMove[]>([]); // aulas movidas de hoje em diante (só as minhas)

  const load = useCallback(() => {
    if (!user) return;
    (async () => {
      try {
        const p = await getMyPlan();
        setPlan(p);
        setSlots(await listSlots(user));
        setStudents((await listStudents(user.id)).length);
        getMyPendingOrders().then(setPending).catch(() => {});
        listExtraLessons(user).then(setExtras).catch(() => setExtras([]));
        getMyPromo(user).then(setPromo).catch(() => setPromo(null));
        listMoves(user).then(setMoves).catch(() => setMoves([]));
        // Aulas do plano: as semanas que o plano cobre, uma consulta por semana.
        // Cada horário tem o seu pacote de 4 semanas: conta as aulas de cada horário dentro do pacote dele.
        const paid = p.slots.filter((x) => x.paid_until);
        if (paid.length) {
          const ends = paid.map((x) => x.paid_until!).sort();
          const lo = paid.map((x) => planStart(x.paid_until!, x.weekday)).sort()[0], hi = ends[ends.length - 1];
          const all: ReportRow[] = [];
          for (let m = mondayISO(lo); m <= hi; m = addDaysISO(m, 7)) all.push(...(await getWeeklyReport(m)));
          setRows(all.filter((r) => {
            const sp = paid.find((x) => x.id === r.slot_id);
            return !!sp && r.lesson_date >= planStart(sp.paid_until!, sp.weekday) && r.lesson_date <= sp.paid_until!;
          }));
        } else setRows([]);
        setError('');
      } catch (e: any) { setError(e.message); }
    })();
  }, [user]);
  useLive(load, 15000);

  const buyExtra = async (e: ExtraLesson) => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await buyExtraLesson(user, e);
      const text = [`Olá! Aqui é ${user.name}.`, `Estou contratando uma aula adicional: ${WEEKDAYS[e.weekday]}, ${fmtBR(e.date)} às ${e.start}.`,
        `Valor: ${brl(res.cents)} (1/4 do plano do horário).`, '', 'Pode me enviar o código Pix para o pagamento?'].join('\n');
      try { await openWhatsApp(text); } catch (err: any) { notify('WhatsApp', err.message); }
      setExtras(await listExtraLessons(user));
      getMyPendingOrders().then(setPending).catch(() => {});
    } catch (err: any) { notify('Não foi possível contratar', err.message); }
    setBusy(false);
  };

  if (!plan) return <Text style={[s.muted, { paddingHorizontal: 24 }]}>{error || 'Carregando…'}</Text>;

  const today = todayISO();
  const recess = nextRecess();
  const until = plan.plan_until;
  const active = plan.slots.length > 0;
  const daysTo = (iso: string) => Math.round((new Date(iso + 'T12:00:00').getTime() - new Date(today + 'T12:00:00').getTime()) / 864e5);
  const dueSoon = plan.slots.filter((x) => x.paid_until && daysTo(x.paid_until) <= 7 && !x.renewal_pending).length;

  const total = rows.length;
  const done = rows.filter((r) => r.status === 'aula').length;
  const missed = rows.filter((r) => r.status === 'falta').length;
  const upcoming = rows.filter((r) => !r.status && r.lesson_date >= today).length; // ainda vão acontecer

  const remaining = active ? (upcoming === 0 ? 'Nenhuma' : String(upcoming)) : '—';

  return (
    <>
      {pending && pending.count > 0 ? <Pill tone="warn" text="Pagamento aguardando confirmação" /> : null}
      {recess.soon ? <Pill tone="warn" text={`Recesso ${fmtBR(recess.start).slice(0, 5)} a ${fmtBR(recess.end).slice(0, 5)}`} /> : null}

      <Atalhos />

      {/* números do pacote em uma faixa só */}
      {until ? (
        <View style={{ marginBottom: 24 }}>
          <StatStrip items={[
            { label: 'Aulas dadas', value: `${done}/${total}`, amber: true },
            { label: 'Faltam', value: remaining },
            { label: 'Alunos', value: String(students ?? 0), onPress: () => router.push('/alunos') },
          ]} />
        </View>
      ) : null}

      {/* horários e vencimentos: cada horário tem o seu pacote de 4 semanas */}
      <Section title="Seus horários">
        {!active ? (
          <Group tone="amber">
            <ListRow title={until ? 'Sem horários ativos' : 'Sem horários'}
              sub={until ? `Venceram em ${fmtBR(until).slice(0, 5)}` : 'Escolha um horário fixo'} />
          </Group>
        ) : (
          <Group>
            {plan.slots.map((x) => {
              const d = x.paid_until ? daysTo(x.paid_until) : null;
              const soon = d !== null && d <= 7;
              const at = shownLesson(slots.find((y) => y.id === x.id) ?? x, moves);
              return (
                <ListRow key={x.id} title={`${WEEKDAYS[at.weekday]} ${at.start}`}
                  sub={[x.student, at.date ? `só em ${fmtBR(at.date).slice(0, 5)}` : ''].filter(Boolean).join(' · ') || undefined}
                  onPress={() => router.push(`/horario/${x.id}`)}
                  right={x.awaiting_payment ? <Chip text="Aguardando" tone="warn" />
                    : x.renewal_pending ? <Chip text="Renovação pedida" tone="warn" />
                    : d !== null ? <Chip text={d === 0 ? 'Último dia' : d < 0 ? 'Vencido' : plural(d, 'dia', 'dias')} tone={d < 0 ? 'bad' : soon ? 'warn' : 'ok'} /> : <Chevron />} />
              );
            })}
          </Group>
        )}
        {active ? <Button text="Renovar horários" kind="amber" onPress={() => router.push('/renovar')} /> : null}
        <Button text={active ? 'Contratar mais um horário' : 'Contratar um horário'} kind={active ? 'line' : 'amber'}
          onPress={() => router.push('/disponibilidade')} />
      </Section>

      {/* aula adicional: só aparece quando o mês tem a 5ª semana */}
      {active && extras.length > 0 ? (
        <Section title="5ª semana do mês">
          <Group tone="highlight">
            {extras.map((e) => (
              <ListRow key={e.date + e.start} title={`${WEEKDAYS[e.weekday]} · ${fmtBR(e.date).slice(0, 5)} · ${e.start}`} tone="amber"
                sub={`Aula adicional · ${brl(e.cents)}`}
                right={<Text onPress={() => !busy && buyExtra(e)} style={{ fontFamily: f.bold, fontSize: 14, color: busy ? c.muted : c.amber, padding: 6 }}>Contratar</Text>} />
            ))}
          </Group>
        </Section>
      ) : null}

      {promo && (promo.remaining > 0 || active) ? (
        <Pill tone="ok" text={promo.remaining > 0 ? `Cupom ${promo.code} · ${promo.remaining} ${promo.remaining === 1 ? 'renovação' : 'renovações'} com ${brl(promo.cap_cents)}` : `Cupom ${promo.code} · último plano`} />
      ) : null}
    </>
  );
}
