import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_SLOT_STUDENTS } from '../../src/config';
import { useAuth } from '../../src/lib/auth';
import { HistoryItem, Slot, Student, WATCH_MAX_DEVICES, WatchInfo, WEEKDAYS, addSlotStudent, addStudentNote, archiveStudent, getStudent, getWatchInfo, regenerateWatchCode, getStudentHistory, listSlots, removeSlotStudent, updateStudent } from '../../src/lib/data';
import { confirmAction, notify } from '../../src/notify';
import { openWhatsAppTo } from '../../src/whatsapp';
import { DEMO } from '../../src/lib/supabase';
import { c, f, label } from '../../src/theme';
import { Button, Chip, Choice, DetailHeader, Field, Group, LinkText, ListRow, Section, StatStrip, s } from '../../src/ui';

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
  const [watch, setWatch] = useState<WatchInfo | null>(null);

  const load = useCallback(async () => {
    try {
      const s1 = await getStudent(id);
      setSt(s1);
      if (s1) { setName(s1.name); setPhone(s1.phone ?? ''); setObs(s1.note ?? ''); }
      setHistory(await getStudentHistory(id));
      getWatchInfo(id).then(setWatch).catch(() => {});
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
  const countOf = (x: Slot) => x.students?.length ?? (x.student ? 1 : 0);
  const isHere = (x: Slot) => !!x.students?.some((y) => y.id === id) || (!x.students?.length && !!st && x.student === st.name);
  const assigned = mine.filter(isHere);
  const free = mine.filter((x) => !isHere(x) && countOf(x) < MAX_SLOT_STUDENTS);   // com vaga: até 3 alunos por horário
  const place = async (slotId: string, put: boolean) => {
    try { if (put) await addSlotStudent(slotId, id); else await removeSlotStudent(slotId, id); await load(); }
    catch (e: any) { notify('Não foi possível', e.message); }
  };

  // Código para o responsável acompanhar a aula ao vivo (vale só no horário do aluno; no máximo 4 aparelhos).
  const sendCode = async () => {
    if (!watch || !st) return;
    const text = `Código para acompanhar a aula de ${st.name} ao vivo: ${watch.code}\n\nAssim que a câmera da sala estiver no ar, é só entrar em ensinolyrics.com.br, tocar em "Acompanhar aula" e digitar o código. Ele só abre no horário da aula e funciona em até ${WATCH_MAX_DEVICES} aparelhos. Não compartilhe.`;
    if (st.phone?.trim()) { await openWhatsAppTo(st.phone, text); return; }
    if (DEMO) { notify('WhatsApp (demonstração)', text); return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };
  const newCode = async () => {
    const ok = await confirmAction('Gerar um novo código?', 'O código antigo para de funcionar na hora e os aparelhos são liberados. Depois é preciso enviar o novo código ao responsável.', 'Gerar novo código');
    if (!ok) return;
    try { await regenerateWatchCode(id); setWatch(await getWatchInfo(id)); } catch (e: any) { notify('Erro', e.message); }
  };

  const archive = async () => {
    const ok = await confirmAction(`Arquivar ${st?.name}?`,
      'O aluno sai da lista e dos seus horários. O histórico fica guardado.', 'Arquivar');
    if (!ok) return;
    try { await archiveStudent(id); router.back(); } catch (e: any) { notify('Erro', e.message); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 40, maxWidth: 800, width: '100%', alignSelf: 'center' }}>
      <DetailHeader title={st?.name ?? '…'} />
      {error ? <Text style={[s.body, { color: c.bad, paddingHorizontal: 24, marginBottom: 12 }]}>{error}</Text> : null}

      {st ? (
        <View style={{ marginBottom: 24 }}>
          <StatStrip items={[
            { label: 'Horários', value: String(st.slots) },
            { label: 'Aulas dadas', value: String(st.done), amber: true },
            { label: 'Faltas', value: String(st.missed) },
          ]} />
        </View>
      ) : null}

      {/* horários: liga o aluno à agenda */}
      <Section title="Horário do aluno">
        {assigned.length > 0 ? (
          <Group>
            {assigned.map((x) => (
              <ListRow key={x.id} title={`${WEEKDAYS[x.weekday]} ${x.start}`} tone="amber"
                right={<LinkText text="Tirar" tone="muted" onPress={() => place(x.id, false)} />} />
            ))}
          </Group>
        ) : <Text style={[s.body, { color: c.warn, paddingHorizontal: 24 }]}>Ainda não está em nenhum horário da agenda.</Text>}
        {free.length > 0 ? (
          <View style={{ paddingHorizontal: 24, marginTop: 12 }}>
            <Text style={[s.muted, { fontSize: 14, marginBottom: 8 }]}>Colocar em um horário com vaga (até {MAX_SLOT_STUDENTS} alunos por horário):</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {free.map((x) => <Choice key={x.id} text={`${WEEKDAYS[x.weekday]} ${x.start}${countOf(x) > 0 ? ` · ${countOf(x)}/${MAX_SLOT_STUDENTS}` : ''}`} on={false} onPress={() => place(x.id, true)} />)}
            </View>
          </View>
        ) : mine.length === 0 ? (
          <Text style={[s.muted, { paddingHorizontal: 24, marginTop: 8 }]}>Você ainda não tem horários. Reserve um para colocar o aluno.</Text>
        ) : null}
      </Section>

      {watch ? (
        <Section title="Acompanhar a aula ao vivo">
          <Group>
            <View style={{ paddingHorizontal: 18, paddingVertical: 16 }}>
              <Text style={[label, { fontSize: 12 }]}>Código do responsável</Text>
              <Text selectable style={{ fontFamily: f.title, fontSize: 30, letterSpacing: 4, color: c.amber, marginTop: 4 }}>{watch.code}</Text>
              <Text style={[s.muted, { fontSize: 14, marginTop: 4 }]}>
                Só abre no horário da aula · {watch.devices} de {WATCH_MAX_DEVICES} aparelhos usados
              </Text>
            </View>
          </Group>
          <Button text="Enviar código ao responsável" kind="line" onPress={sendCode} />
          <View style={{ alignItems: 'center' }}><LinkText text="Gerar novo código" tone="muted" onPress={newCode} /></View>
        </Section>
      ) : null}

      <Section title="Dados">
        <View style={{ paddingHorizontal: 24 }}>
          <Field name="Nome" value={name} onChangeText={setName} autoCapitalize="words" />
          <Field name="Telefone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field name="Observação" value={obs} onChangeText={setObs} autoCapitalize="sentences" multiline />
        </View>
        <Button text="Salvar dados" kind="line" onPress={save} disabled={!name.trim()} />
      </Section>

      <Section title="Histórico">
        <View style={{ paddingHorizontal: 24 }}>
          <Field name="Nova anotação" value={entry} onChangeText={setEntry} autoCapitalize="sentences"
            placeholder="Evolução, repertório, tarefa para casa…" multiline />
        </View>
        <Button text="Adicionar ao histórico" onPress={addEntry} disabled={!entry.trim()} />
        <View style={{ marginTop: 16 }}>
          {history.length === 0 ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhum registro ainda.</Text> : (
            <Group>
              {history.map((h) => (
                <ListRow key={h.kind + h.id} title={h.note || TEXT[h.kind]} sub={fmt(h.date)} right={<Chip text={TEXT[h.kind]} tone={TONE[h.kind]} />} />
              ))}
            </Group>
          )}
        </View>
      </Section>

      <View style={{ alignItems: 'center' }}><LinkText text="Arquivar aluno" tone="bad" onPress={archive} /></View>
    </ScrollView>
  );
}
