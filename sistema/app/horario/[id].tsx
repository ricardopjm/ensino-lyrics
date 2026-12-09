import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { canMoveLesson, canTeacherMove, fmtBR, MAX_SLOT_STUDENTS, MOVE_MIN_HOURS, moveLimitDate, nextLessonDates, shortNotice } from '../../src/config';
import MovePicker from '../../src/MovePicker';
import FixedPicker from '../../src/FixedPicker';
import { useLive } from '../../src/live';
import {
  addEvent, addSlotStudent, changeSlot, Event, getSlot, LessonMove, listEvents, listMoves, listStudents, moveLesson, removeSlotStudent, Slot,
  Student, undoMove, WEEKDAYS,
} from '../../src/lib/data';
import { confirmAction, notify } from '../../src/notify';
import { c, f, label } from '../../src/theme';
import { Button, Chip, Choice, DetailHeader, Field, Group, LinkText, ListRow, Section, s } from '../../src/ui';

const KIND = { aula: 'Aula', falta: 'Falta', troca: 'Troca', obs: 'Nota', pagamento: 'Pagamento' } as const;
const TONE = { aula: 'ok', falta: 'bad', troca: 'warn', obs: 'violet', pagamento: 'ok' } as const;

// Data local em AAAA-MM-DD, com deslocamento de dias.
const isoDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fmt = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

export default function Horario() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [slot, setSlot] = useState<Slot | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [note, setNote] = useState('');
  const [when, setWhen] = useState(0); // 0 = hoje, -1 = ontem (quando não vem uma data do relatório)

  // Mover uma aula (administrador ou o professor dono do horário): data original em edição, nova data e horário escolhido.
  const admin = user?.role === 'admin';
  const [moves, setMoves] = useState<LessonMove[]>([]);
  const [moving, setMoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const sl = await getSlot(id, user);
    setSlot(sl);
    if (sl) {
      const list = await listStudents(sl.teacherId);
      setStudents(list);
    }
    // Professor não vê lançamentos de pagamento, só admin.
    const ev = await listEvents(id);
    setEvents(user.role === 'admin' ? ev : ev.filter((e) => e.kind !== 'pagamento'));
    setMoves((await listMoves(user)).filter((m) => m.slotId === id));  // professor recebe só as dele
  }, [id, user]);
  useLive(useCallback(() => { load().catch(() => {}); }, [load]));
  const [scope, setScope] = useState<'aula' | 'fixo'>('aula'); // mudar só uma aula ou o horário fixo

  const moveTo = async (from: string, toDate: string, toStart: string) => {
    if (!user || !slot) return;
    await moveLesson(user, slot, from, toDate, toStart);
    setMoving(null);
    await load();
  };

  const undo = async (m: LessonMove) => {
    if (!user) return;
    const ok = await confirmAction('Desfazer a mudança?', `A aula volta para ${fmtBR(m.fromDate)} às ${m.fromStart}.`, 'Desfazer');
    if (!ok) return;
    try { await undoMove(user, m); await load(); } catch (e: any) { notify('Não foi possível desfazer', e.message); }
  };

  // Toque num aluno: entra no horário (até MAX_SLOT_STUDENTS); toque de novo: sai.
  const inSlot = slot?.students ?? [];
  const toggleStudent = async (sid: string) => {
    try {
      if (inSlot.some((x) => x.id === sid)) await removeSlotStudent(id, sid);
      else if (inSlot.length >= MAX_SLOT_STUDENTS) { notify('Horário cheio', `Este horário já tem ${MAX_SLOT_STUDENTS} alunos. Tire um para colocar outro.`); return; }
      else await addSlotStudent(id, sid);
      await load();
    } catch (e: any) { notify('Erro', e.message); }
  };

  const lessonDate = date ?? isoDay(when);
  const canMove = !!slot && (admin || slot.teacherId === user?.id);

  const add = async (kind: Event['kind']) => {
    if (!user) return;
    try {
      await addEvent(id, kind, note.trim(), user, kind === 'aula' || kind === 'falta' ? lessonDate : undefined);
      setNote(''); await load();
    } catch (e: any) { notify('Erro', e.message); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40, maxWidth: 800, width: '100%', alignSelf: 'center' }}>
      <DetailHeader title={slot ? `${WEEKDAYS[slot.weekday]} ${slot.start}` : '…'} />
      {user?.role === 'admin' && slot ? <Text style={[s.muted, { paddingHorizontal: 24, marginTop: -10, marginBottom: 20 }]}>{slot.teacher}</Text> : null}

      {/* aluno do horário: escolhido entre os alunos cadastrados */}
      <Section title={`Alunos deste horário · ${inSlot.length} de ${MAX_SLOT_STUDENTS}`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24 }}>
          {students.map((st) => (
            <Choice key={st.id} text={st.name} on={inSlot.some((x) => x.id === st.id)} onPress={() => toggleStudent(st.id)} />
          ))}
        </View>
        <Text style={[s.muted, { paddingHorizontal: 24, marginTop: 8, fontSize: 14 }]}>
          Até {MAX_SLOT_STUDENTS} alunos na mesma aula. Toque para colocar ou tirar.
        </Text>
        {students.length === 0 ? (
          <Text style={[s.muted, { paddingHorizontal: 24, marginTop: 8, fontSize: 14 }]}>Cadastre alunos na aba Alunos para escolher aqui.</Text>
        ) : null}
      </Section>

      {/* mudar dia/hora: só uma aula ou o horário fixo. Administrador: 24 h é só aviso; professor precisa de 24 h */}
      {canMove && slot ? (
        <Section title="Mudar dia ou horário">
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 24, marginBottom: 12 }}>
            <Choice text="Só uma aula" on={scope === 'aula'} onPress={() => setScope('aula')} />
            <Choice text="Horário fixo" on={scope === 'fixo'} onPress={() => setScope('fixo')} />
          </View>
          <Text style={[s.muted, { paddingHorizontal: 24, marginBottom: 10, fontSize: 14 }]}>
            {scope === 'fixo' ? 'Muda todas as semanas daqui para frente.' : 'Muda só a data escolhida.'}
            {admin ? '' : ` Peça com pelo menos ${MOVE_MIN_HOURS} horas de antecedência.`}
          </Text>
          {!admin && !slot.paidUntil ? (
            <Text style={[s.muted, { paddingHorizontal: 24, fontSize: 14, color: c.warn }]}>
              Este horário ainda não foi pago. Depois que a Lyrics confirmar o pagamento, você poderá mover as aulas.
            </Text>
          ) : scope === 'fixo' ? (
            <View style={{ paddingHorizontal: 24 }}>
              <FixedPicker slot={slot} onConfirm={async (wd, start) => { await changeSlot(user!, slot, wd, start); setMoving(null); await load(); }} />
            </View>
          ) : (
          <Group>
            {nextLessonDates(slot.weekday, slot.paidUntil, 5, slot.since).map((d) => {
              const mv = moves.find((m) => m.fromDate === d);
              const started = !canMoveLesson(d, slot.start);
              const tooLate = !admin && !started && !canTeacherMove(d, slot.start); // professor: menos de 24 h
              const open = !started && !tooLate;
              const warn = admin && !mv && open && shortNotice(d, slot.start);
              return (
                <View key={d} style={{ paddingHorizontal: 18, paddingVertical: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.text }}>{fmtBR(d).slice(0, 5)} · {slot.start}</Text>
                    {mv ? <Chip text="Movida" tone="warn" /> : warn ? <Chip text={`Menos de ${MOVE_MIN_HOURS} h`} tone="bad" /> : null}
                  </View>
                  {mv ? (
                    <>
                      <Text style={[s.muted, { fontSize: 14 }]}>Foi para {fmtBR(mv.toDate).slice(0, 5)} às {mv.toStart}.</Text>
                      {!canMoveLesson(mv.toDate, mv.toStart)
                        ? <Text style={[s.muted, { fontSize: 14 }]}>A aula nova já começou ou passou.</Text>
                        : !admin && !canTeacherMove(mv.fromDate, mv.fromStart)
                          ? <Text style={[s.muted, { fontSize: 14 }]}>Faltam menos de {MOVE_MIN_HOURS} h para a data original. Fale com a Lyrics.</Text>
                          : <View style={{ alignSelf: 'flex-start' }}><LinkText text="Desfazer mudança" onPress={() => undo(mv)} /></View>}
                    </>
                  ) : open ? (
                    <View style={{ alignSelf: 'flex-start' }}>
                      <LinkText text={moving === d ? 'Fechar' : 'Mover esta aula'} tone={moving === d ? 'muted' : 'amber'}
                        onPress={() => setMoving(moving === d ? null : d)} />
                    </View>
                  ) : tooLate ? (
                    <Text style={[s.muted, { fontSize: 14 }]}>Faltam menos de {MOVE_MIN_HOURS} h. Fale com a Lyrics.</Text>
                  ) : (
                    <Text style={[s.muted, { fontSize: 14 }]}>Já começou ou passou.</Text>
                  )}
                  {moving === d && !mv ? (
                    <MovePicker fromDate={d} fromStart={slot.start} limit={moveLimitDate(slot.paidUntil, d)}
                      title="Mover esta aula?"
                      detail="Só esta data muda; o horário fixo continua igual nas outras semanas."
                      onConfirm={(td, ts) => moveTo(d, td, ts)} />
                  ) : null}
                </View>
              );
            })}
          </Group>
          )}
        </Section>
      ) : null}

      <Section title={date ? `Registrar a aula de ${fmt(date)}` : 'Registrar no histórico'}>
        {!date ? (
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 24, marginBottom: 14 }}>
            <Choice text="Hoje" on={when === 0} onPress={() => setWhen(0)} />
            <Choice text="Ontem" on={when === -1} onPress={() => setWhen(-1)} />
          </View>
        ) : null}
        <View style={{ paddingHorizontal: 24 }}>
          <Field name="Observação" value={note} onChangeText={setNote} placeholder="Opcional" />
        </View>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}><Button text="Aula dada" onPress={() => add('aula')} /></View>
          <View style={{ flex: 1 }}><Button text="Falta" kind="line" onPress={() => add('falta')} /></View>
        </View>
        <View style={{ alignItems: 'center', marginTop: 4 }}><LinkText text="Salvar só como nota" tone="muted" onPress={() => note && add('obs')} /></View>
      </Section>

      <Section title="Histórico">
        {events.length === 0 ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhum registro ainda.</Text> : (
          <Group>
            {events.map((e) => (
              <ListRow key={e.id} title={e.note || KIND[e.kind]} sub={new Date(e.at).toLocaleDateString('pt-BR')}
                right={<Chip text={KIND[e.kind]} tone={TONE[e.kind]} />} />
            ))}
          </Group>
        )}
      </Section>
    </ScrollView>
  );
}
