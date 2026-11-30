import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Ring, WeekGrid, studentColors } from './charts';
import { PLAN_DAYS, PLAN_WEEKS, addDaysISO, fmtBR, isoOf, todayISO } from './config';
import { notify } from './notify';
import { openWhatsApp } from './whatsapp';
import { useAuth } from './lib/auth';
import { ExtraLesson, MyPlan, MyPromo, ReportRow, Slot, WEEKDAYS, brl, buyExtraLesson, getMyPendingOrders, getMyPlan, getMyPromo, getWeeklyReport, listExtraLessons, listSlots, listStudents } from './lib/data';
import { c, f, label, lCurve } from './theme';
import { Button, Card, Seal, s } from './ui';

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

  useFocusEffect(useCallback(() => {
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
        // Aulas do plano: as semanas que o plano cobre, uma consulta por semana.
        // Cada horário tem o seu pacote de 4 semanas: conta as aulas de cada horário dentro do pacote dele.
        const paid = p.slots.filter((x) => x.paid_until);
        if (paid.length) {
          const ends = paid.map((x) => x.paid_until!).sort();
          const lo = addDaysISO(ends[0], -(PLAN_DAYS - 1)), hi = ends[ends.length - 1];
          const all: ReportRow[] = [];
          for (let m = mondayISO(lo); m <= hi; m = addDaysISO(m, 7)) all.push(...(await getWeeklyReport(m)));
          setRows(all.filter((r) => {
            const sp = paid.find((x) => x.id === r.slot_id);
            return !!sp && r.lesson_date >= addDaysISO(sp.paid_until!, -(PLAN_DAYS - 1)) && r.lesson_date <= sp.paid_until!;
          }));
        } else setRows([]);
        setError('');
      } catch (e: any) { setError(e.message); }
    })();
  }, [user]));

  const colorOf = useMemo(() => studentColors(slots.map((x) => x.student)), [slots]);
  const legend = useMemo(() => {
    const m = new Map<string, number>();
    slots.forEach((x) => x.student?.trim() && m.set(x.student, (m.get(x.student) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [slots]);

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
  const until = plan.plan_until;
  const active = plan.slots.length > 0;
  const daysTo = (iso: string) => Math.round((new Date(iso + 'T12:00:00').getTime() - new Date(today + 'T12:00:00').getTime()) / 864e5);
  const dueSoon = plan.slots.filter((x) => x.paid_until && daysTo(x.paid_until) <= 7 && !x.renewal_pending).length;

  const total = rows.length;
  const done = rows.filter((r) => r.status === 'aula').length;
  const missed = rows.filter((r) => r.status === 'falta').length;
  const upcoming = rows.filter((r) => !r.status && r.lesson_date >= today).length; // ainda vão acontecer
  const unlogged = rows.filter((r) => !r.status && r.lesson_date < today).length;  // já passou e ninguém registrou

  return (
    <>
      {pending && pending.count > 0 ? (
        <Notice tone="amber" title="Aguardando confirmação">
          {pending.count === 1 ? 'Seu pedido' : `Seus ${pending.count} pedidos`} de {brl(pending.total_cents)} {pending.count === 1 ? 'está' : 'estão'} aguardando a Lyrics confirmar o pagamento. As {PLAN_WEEKS} semanas de cada horário começam a contar na confirmação.
        </Notice>
      ) : null}

      {/* horários e vencimentos: cada horário tem o seu pacote de 4 semanas */}
      <Card tone={active ? 'highlight' : 'amber'}>
        {!active ? (
          <>
            <Seal text={until ? 'Sem horários ativos' : 'Sem horários'} />
            <Text style={[s.body, { marginTop: 10 }]}>
              {until
                ? `Seus horários venceram em ${fmtBR(until)}. Seus alunos e históricos continuam aqui. Contrate um horário para voltar a dar aulas.`
                : `Você ainda não tem horários. Escolha um horário fixo e contrate ${PLAN_WEEKS} semanas: uma aula por semana.`}
            </Text>
          </>
        ) : (
          <>
            <Text style={label}>Seus horários · {PLAN_WEEKS} semanas cada</Text>
            <View style={{ marginTop: 10, gap: 12 }}>
              {plan.slots.map((x) => {
                const d = x.paid_until ? daysTo(x.paid_until) : null;
                const soon = d !== null && d <= 7;
                return (
                  <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: f.bold, fontSize: 18, color: c.text }}>
                        {WEEKDAYS[x.weekday]} {x.start}{x.student ? ` · ${x.student}` : ''}
                      </Text>
                      <Text style={[s.muted, soon || x.awaiting_payment || x.renewal_pending ? { color: c.warn } : null]}>
                        {x.awaiting_payment ? 'Aguardando a confirmação do pagamento.'
                          : x.renewal_pending ? `Renovação pedida, aguardando pagamento${x.paid_until ? ` · vence em ${fmtBR(x.paid_until)}` : ''}.`
                          : x.paid_until ? `Vence em ${fmtBR(x.paid_until)} · ${d === 0 ? 'último dia' : d! < 0 ? 'vencido' : plural(d!, 'dia', 'dias')}`
                          : 'Sem vencimento.'}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
            {dueSoon > 0 ? (
              <Text style={[s.body, { color: c.warn, marginTop: 12 }]}>
                {dueSoon === 1 ? '1 horário vence' : `${dueSoon} horários vencem`} em até 7 dias.
              </Text>
            ) : null}
          </>
        )}
        <View style={{ marginHorizontal: -24, marginTop: 8 }}>
          {active ? <Button text="Renovar horários" kind="amber" onPress={() => router.push('/renovar')} /> : null}
          <Button text={active ? 'Contratar mais um horário' : 'Contratar um horário'} kind={active ? 'line' : 'amber'}
            onPress={() => router.push('/disponibilidade')} />
        </View>
      </Card>

      {/* aula adicional: só aparece quando o mês tem a 5ª semana */}
      {active && extras.length > 0 ? (
        <Card tone="highlight">
          <Seal text="5ª semana do mês" />
          <Text style={[s.body, { marginTop: 10 }]}>
            Este mês tem uma semana a mais. Você pode contratar uma aula adicional por 1/4 do valor do plano do horário.
          </Text>
          {extras.map((e) => (
            <View key={e.date + e.start} style={{ marginTop: 14 }}>
              <Text style={{ fontFamily: f.title, fontSize: 16, color: c.amber }}>
                {WEEKDAYS[e.weekday].toUpperCase()} · {fmtBR(e.date).slice(0, 5)} · {e.start}
              </Text>
              <Text style={[s.muted, { marginTop: 2 }]}>{brl(e.cents)}</Text>
              <View style={{ marginHorizontal: -24 }}>
                <Button text="Contratar aula adicional" kind="amber" disabled={busy} onPress={() => buyExtra(e)} />
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      {/* aulas do plano */}
      {until ? (
        <Card>
          <Text style={[label, { marginBottom: 14 }]}>Aulas dos pacotes</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <Ring value={done} total={total} big={`${done}/${total}`} small="dadas" />
            <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
              <Text style={{ fontFamily: f.title, fontSize: 18, color: c.text, lineHeight: 26 }}>
                {active ? (upcoming === 0 ? 'Nenhuma aula pendente.' : upcoming === 1 ? 'Falta 1 aula.' : `Faltam ${upcoming} aulas.`) : 'Sem horários ativos.'}
              </Text>
              <Text style={s.muted}>{plural(done, 'aula dada', 'aulas dadas')}{missed ? ` · ${plural(missed, 'falta', 'faltas')}` : ''}</Text>
              {unlogged > 0 ? <Text style={[s.muted, { color: c.warn }]}>{plural(unlogged, 'aula sem registro', 'aulas sem registro')}</Text> : null}
            </View>
          </View>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 24, marginBottom: 14 }}>
        <Stat title="Alunos" value={String(students ?? 0)} onPress={() => router.push('/alunos')} />
        <Stat title="Horários" value={String(slots.length)} sub={slots.length === 1 ? 'por semana' : 'por semana'} amber />
      </View>

      {/* semana */}
      <Card>
        <Text style={[label, { marginBottom: 14 }]}>Sua semana</Text>
        {slots.length === 0
          ? <Text style={s.muted}>Você ainda não tem horários fixos.</Text>
          : <WeekGrid slots={slots} colorOf={colorOf} />}
        <View style={{ marginTop: 14, gap: 8 }}>
          {legend.map(([name, n]) => (
            <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: colorOf(name) }} />
              <Text style={[s.body, { flex: 1, fontSize: 16 }]}>{name}</Text>
              <Text style={s.muted}>{plural(n, 'horário', 'horários')}</Text>
            </View>
          ))}
        </View>
      </Card>

      {/* cupom de preço promocional: aviso discreto, no fim da tela */}
      {promo && (promo.remaining > 0 || active) ? (
        <Notice title={`Cupom ${promo.code}`}>
          {promo.remaining > 0
            ? `Seu preço promocional de ${brl(promo.cap_cents)} por horário continua valendo para mais ${plural(promo.remaining, 'renovação', 'renovações')}. A renovação já vem com o desconto, sem precisar digitar o cupom.`
            : 'Este é o último plano com o seu cupom. Na próxima renovação vale o preço da tabela.'}
        </Notice>
      ) : null}
    </>
  );
}

// Aviso compacto: letras menores e mais finas que os cartões principais.
function Notice({ title, tone, children }: { title: string; tone?: 'amber'; children: React.ReactNode }) {
  return (
    <View style={[{ marginHorizontal: 24, marginBottom: 14, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1,
      borderColor: tone === 'amber' ? c.amber : c.line, backgroundColor: c.card }, lCurve(14, 30)]}>
      <Text style={{ fontFamily: f.bold, fontSize: 12, color: tone === 'amber' ? c.amber : c.muted }}>{title}</Text>
      <Text style={{ fontFamily: f.light, fontSize: 14, lineHeight: 20, color: c.muted, marginTop: 4 }}>{children}</Text>
    </View>
  );
}

function Stat({ title, value, sub, amber, onPress }: { title: string; value: string; sub?: string; amber?: boolean; onPress?: () => void }) {
  return (
    <View onTouchEnd={onPress} style={[{ flex: 1, minWidth: 150, backgroundColor: c.card, padding: 16, borderWidth: 1,
      borderColor: amber ? 'rgba(227,178,107,0.45)' : c.line }, lCurve(16, 30)]}>
      <Text style={label}>{title}</Text>
      <Text style={{ fontFamily: f.title, fontSize: 22, color: amber ? c.amber : c.text, marginTop: 4 }}>{value}</Text>
      {sub ? <Text style={[s.muted, { fontSize: 14 }]}>{sub}</Text> : null}
    </View>
  );
}
