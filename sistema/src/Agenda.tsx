import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { addDaysISO, avulsoMoveLimit, canMoveLesson, endOf, fmtBR, isClosed, nextRecess, todayISO } from './config';
import { useLive } from './live';
import Atalhos from './Atalhos';
import MovePicker from './MovePicker';
import { useAuth } from './lib/auth';
import { Avulso, LessonMove, Slot, WEEKDAYS, brl, deleteAvulso, listAvulsos, listMoves, listOrders, listSlots, moveAvulso } from './lib/data';
import { confirmAction, notify } from './notify';
import { c, f, lCurve } from './theme';
import { Button, Chevron, Chip, Group, LinkText, ListRow, Section, s } from './ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const dm = (iso: string) => fmtBR(iso).slice(0, 5);
const dow = (iso: string) => new Date(iso + 'T12:00:00').getDay();

// Os próximos 6 dias em que a sala abre (domingo fica de fora), começando por hoje.
const openDays = () => Array.from({ length: 7 }, (_, i) => addDaysISO(todayISO(), i)).filter((d) => dow(d) !== 0);

// Tela inicial do administrador: o que precisa de atenção e a agenda, um dia por vez.
export default function Agenda() {
  const { user } = useAuth();
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [avulsos, setAvulsos] = useState<Avulso[]>([]);
  const [moves, setMoves] = useState<LessonMove[]>([]);
  const [waiting, setWaiting] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [movingAv, setMovingAv] = useState<string | null>(null); // reserva avulsa com o seletor de nova data aberto

  const load = useCallback(() => {
    if (!user) return;
    listSlots(user).then(setSlots).catch((e) => notify('Agenda', e.message));
    listMoves(user).then(setMoves).catch(() => {});
    listAvulsos().then(setAvulsos).catch(() => {});
    listOrders().then((o) => setWaiting(o.length)).catch(() => {});
  }, [user]);
  useLive(load);

  const days = openDays();
  const day = picked && days.includes(picked) ? picked : days[0];

  const closed = isClosed(day);
  const recess = nextRecess();

  // Aulas do dia: sai quem foi movido para outra data e entra quem foi movido para esta.
  const lessons = closed ? [] : [
    ...(slots ?? [])
      .filter((x) => x.weekday === dow(day) && !(x.since && day < x.since) && !moves.some((m) => m.slotId === x.id && m.fromDate === day))
      .map((x) => ({ x, start: x.start, from: '', ended: x.paidUntil && x.paidUntil < day ? x.paidUntil : '' })),
    ...moves.filter((m) => m.toDate === day).flatMap((m) =>
      (slots ?? []).filter((x) => x.id === m.slotId).map((x) => ({ x, start: m.toStart, from: m.fromDate, ended: '' }))),
  ];
  const rows = [
    ...lessons.map((l) => ({ key: l.x.id + l.from, start: l.start, lesson: l, av: null as Avulso | null })),
    ...avulsos.filter((a) => a.date === day).map((a) => ({ key: a.id, start: a.start, lesson: null, av: a })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const later = avulsos.filter((a) => a.date > days[days.length - 1]);

  const remove = async (a: Avulso) => {
    const ok = await confirmAction('Cancelar este horário avulso?', `${fmtBR(a.date)} às ${a.start} · ${a.who}${a.cents > 0 ? '\n\nA cobrança desta reserva, se ainda não foi paga, também é apagada.' : ''}`, 'Cancelar reserva');
    if (!ok) return;
    try { await deleteAvulso(a.id); load(); } catch (e: any) { notify('Erro', e.message); }
  };

  const avulsoRow = (a: Avulso, withDate: boolean) => (
    <View key={a.id} style={{ paddingHorizontal: 18, paddingVertical: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.amber }}>{withDate ? `${dm(a.date)} · ` : ''}{a.start} – {endOf(a.start)}</Text>
        <Chip text="Avulso" tone="warn" />
      </View>
      <Text style={[s.muted, { fontSize: 14, marginTop: 2 }]}>
        {a.who}{a.note ? ` · ${a.note}` : ''}{a.cents > 0 ? ` · ${brl(a.cents)}` : ''}
        {a.origDate ? ` · movida de ${dm(a.origDate)} às ${a.origStart}` : ''}
      </Text>
      <View style={{ flexDirection: 'row', gap: 16, marginTop: 2 }}>
        {canMoveLesson(a.date, a.start)
          ? <LinkText text={movingAv === a.id ? 'Fechar' : 'Mover'} tone={movingAv === a.id ? 'muted' : 'amber'}
              onPress={() => setMovingAv(movingAv === a.id ? null : a.id)} />
          : null}
        <LinkText text="Cancelar" tone="bad" onPress={() => remove(a)} />
      </View>
      {movingAv === a.id ? (
        <MovePicker fromDate={a.date} fromStart={a.start} limit={avulsoMoveLimit(a.origDate ?? a.date)}
          title="Mover este horário avulso?"
          detail="Prazo de 7 dias a partir da data original; depois disso o horário é perdido."
          onConfirm={async (td, ts) => { await moveAvulso(user!, a, td, ts); setMovingAv(null); load(); }} />
      ) : null}
    </View>
  );

  const reportDay = new Date().getDate() >= 28;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <Atalhos />
      {recess.soon ? (
        <Text style={[s.muted, { paddingHorizontal: 28, marginTop: -6, marginBottom: 14, color: c.warn }]}>
          Recesso: {dm(recess.start)} a {dm(recess.end)}. As aulas desses dias passam para janeiro.
        </Text>
      ) : null}

      {waiting > 0 || reportDay ? (
        <View style={{ marginBottom: 16 }}>
          <Group tone="amber">
            {waiting > 0 ? <ListRow title={plural(waiting, 'pedido para confirmar', 'pedidos para confirmar')} tone="amber" right={<Chevron />} onPress={() => router.push('/financeiro')} /> : null}
            {reportDay ? <ListRow title="Fechar o mês" tone="amber" right={<Chevron />} onPress={() => router.push('/relatorio-mensal')} /> : null}
          </Group>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 24, marginBottom: 20 }}>
        {days.map((d) => {
          const on = d === day;
          return (
            <Pressable key={d} onPress={() => setPicked(d)} accessibilityRole="button"
              style={[{ flex: 1, alignItems: 'center', paddingVertical: 8, borderWidth: 1,
                borderColor: on ? c.amber : c.line, backgroundColor: on ? c.amberSoft : 'transparent' }, lCurve(10, 16)]}>
              <Text style={{ fontFamily: f.regular, fontSize: 12, color: on ? c.amber : c.muted }}>{d === todayISO() ? 'Hoje' : WEEKDAYS[dow(d)].slice(0, 3)}</Text>
              <Text style={{ fontFamily: f.bold, fontSize: 16, color: on ? c.amber : c.text }}>{Number(d.slice(8))}</Text>
            </Pressable>
          );
        })}
      </View>

      <Section title={`${WEEKDAYS[dow(day)]}, ${dm(day)}`}>
        {!slots ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : (
          <Group>
            {rows.length === 0 ? <ListRow title={closed ? 'Estúdio fechado' : 'Sala livre o dia todo'} sub={closed ? 'Recesso de fim de ano' : undefined} /> : rows.map((r) => r.av ? avulsoRow(r.av, false) : (
              <ListRow key={r.key} title={`${r.start} – ${endOf(r.start)}`} tone="amber"
                sub={[r.lesson!.x.teacher, r.lesson!.x.student, r.lesson!.from ? `remarcada de ${dm(r.lesson!.from)}` : '', r.lesson!.ended ? `plano venceu em ${dm(r.lesson!.ended)}` : ''].filter(Boolean).join(' · ')}
                right={<Chevron />} onPress={() => router.push(`/horario/${r.lesson!.x.id}`)} />
            ))}
          </Group>
        )}
      </Section>

      {later.length > 0 ? (
        <Section title="Avulsos mais à frente">
          <Group>{later.map((a) => avulsoRow(a, true))}</Group>
        </Section>
      ) : null}

      <Button text="Reservar horário" kind="amber" onPress={() => router.push('/reservar')} />
    </ScrollView>
  );
}
