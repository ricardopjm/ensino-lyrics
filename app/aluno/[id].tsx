import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { HistoryItem, Slot, Student, WEEKDAYS, addStudentNote, archiveStudent, getStudent, getStudentHistory, listSlots, setSlotStudent, updateStudent } from '../../src/lib/data';
import { confirmAction, notify } from '../../src/notify';
import { c, f, label } from '../../src/theme';
import { Button, Card, Choice, Chip, Field, s } from '../../src/ui';

const TONE = { aula: 'ok', falta: 'bad', nota: 'violet' } as const;
const TEXT = { aula: 'Aula', falta: 'Falta', nota: 'Anotação' } as const;
const fmt = (iso: string) => iso.split('-').reverse().join('/');

// Ficha do aluno: dados, resumo e histórico (aulas, faltas e anotações).
export default function Aluno() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [st, setSt] = useState<Student | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [obs, setObs] = useState('');
  const [entry, setEntry] = useState('');
  const [error, setError] = useState('');
  const { user } = useAuth();
  const [mine, setMine] = useState<Slot[]>([]);

  const load = useCallback(async () => {
    try {
      const s1 = await getStudent(id);
      setSt(s1);
      if (s1) { setName(s1.name); setPhone(s1.phone ?? ''); setObs(s1.note ?? ''); }
      setHistory(await getStudentHistory(id));
      if (user) setMine((await listSlots(user)).filter((x) => x.teacherId === user.id));
    } catch (e: any) { setError(e.message); }
  }, [id, user]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    try { await updateStudent(id, { name, phone, note: obs }); await load(); notify('Salvo', 'Dados do aluno atualizados.'); }
    catch (e: any) { notify('Erro', e.message); }
  };

  const addEntry = async () => {
    if (!entry.trim()) return;
    try { await addStudentNote(id, entry); setEntry(''); await load(); }
    catch (e: any) { notify('Erro', e.message); }
  };

  // Ligação da agenda com o aluno: em quais horários fixos ele está e quais estão livres para colocá-lo.
  const assigned = mine.filter((x) => x.studentId === id || (!x.studentId && !!st && x.student === st.name));
  const free = mine.filter((x) => !x.student);
  const place = async (slotId: string, studentId: string | null) => {
    try { await setSlotStudent(slotId, studentId); await load(); }
    catch (e: any) { notify('Não foi possível', e.message); }
  };

  const archive = async () => {
    const ok = await confirmAction(`Arquivar ${st?.name}?`,
      'O aluno sai da lista e dos seus horários. O histórico fica guardado.', 'Arquivar');
    if (!ok) return;
    try { await archiveStudent(id); router.back(); } catch (e: any) { notify('Erro', e.message); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 40 }}>
      <View style={{ paddingHorizontal: 24, marginBottom: 20 }}>
        <Text onPress={() => router.back()} style={[label, { color: c.amber, marginBottom: 12 }]}>← Voltar</Text>
        <Text style={label}>Ficha do aluno</Text>
        <Text style={{ fontFamily: f.title, fontSize: 24, color: c.text, lineHeight: 32 }}>{st?.name ?? '…'}</Text>
        {error ? <Text style={[s.body, { color: c.bad }]}>{error}</Text> : null}
      </View>

      {st ? (
        <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 24, marginBottom: 24 }}>
          {[{ t: 'Horários', v: st.slots }, { t: 'Aulas dadas', v: st.done }, { t: 'Faltas', v: st.missed }].map((x) => (
            <View key={x.t} style={{ flex: 1, backgroundColor: c.card2, borderRadius: 14, padding: 16 }}>
              <Text style={[label, { fontSize: 12 }]}>{x.t}</Text>
              <Text style={{ fontFamily: f.title, fontSize: 20, color: c.text }}>{x.v}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* horários: liga o aluno à agenda */}
      <View style={{ paddingHorizontal: 24, marginBottom: 28 }}>
        <Text style={[label, { marginBottom: 8 }]}>Horário do aluno</Text>
        {assigned.length === 0 ? (
          <Text style={[s.body, { color: c.warn, marginBottom: 10 }]}>Este aluno ainda não está em nenhum horário da agenda.</Text>
        ) : assigned.map((x) => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ fontFamily: f.bold, fontSize: 18, color: c.amber }}>{WEEKDAYS[x.weekday]} {x.start}</Text>
            <Text onPress={() => place(x.id, null)} style={{ fontFamily: f.regular, color: c.muted, fontSize: 14 }}>Tirar do horário</Text>
          </View>
        ))}
        {free.length > 0 ? (
          <>
            <Text style={[s.muted, { marginVertical: 8 }]}>Horários livres. Toque para colocar {st?.name ?? 'o aluno'}:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {free.map((x) => <Choice key={x.id} text={`${WEEKDAYS[x.weekday]} ${x.start}`} on={false} onPress={() => place(x.id, id)} />)}
            </View>
          </>
        ) : mine.length === 0 ? (
          <Text style={s.muted}>Você ainda não tem horários. Reserve um para colocar o aluno.</Text>
        ) : (
          <Text style={s.muted}>Todos os seus horários já têm aluno.</Text>
        )}
      </View>

      <View style={{ paddingHorizontal: 24 }}>
        <Text style={[label, { marginBottom: 8 }]}>Dados</Text>
        <Field name="Nome" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field name="Telefone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <Field name="Observação" value={obs} onChangeText={setObs} autoCapitalize="sentences" multiline />
      </View>
      <Button text="Salvar dados" kind="line" onPress={save} disabled={!name.trim()} />

      <View style={{ paddingHorizontal: 24, marginTop: 32 }}>
        <Text style={[label, { marginBottom: 8 }]}>Histórico do aluno</Text>
        <Field name="Nova anotação" value={entry} onChangeText={setEntry} autoCapitalize="sentences"
          placeholder="Evolução, repertório, tarefa para casa…" multiline />
      </View>
      <Button text="Adicionar ao histórico" onPress={addEntry} disabled={!entry.trim()} />

      <View style={{ marginTop: 20 }}>
        {history.length === 0 ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhum registro ainda.</Text> : null}
        {history.map((h) => (
          <Card key={h.kind + h.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Chip text={TEXT[h.kind]} tone={TONE[h.kind]} />
              <Text style={s.muted}>{fmt(h.date)}</Text>
            </View>
            {h.note ? <Text style={[s.body, { marginTop: 8 }]}>{h.note}</Text> : null}
          </Card>
        ))}
      </View>

      <Text onPress={archive}
        style={{ fontFamily: f.regular, color: c.bad, fontSize: 15, textAlign: 'center', marginTop: 24 }}>
        Arquivar aluno
      </Text>
    </ScrollView>
  );
}
