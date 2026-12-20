import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PublicTeacher, listPublicTeachers, requestLesson } from '../src/lib/data';
import { c, f, label, lCurve } from '../src/theme';
import { Button, Choice, Field, LogoL, s } from '../src/ui';

// Pública (sem login): lista de professores com os instrumentos. O aluno escolhe um e deixa o WhatsApp;
// o professor recebe o pedido no app dele e chama o aluno. O WhatsApp do professor nunca aparece aqui.
export default function Aulas() {
  const router = useRouter();
  const { p } = useLocalSearchParams<{ p?: string }>(); // link direto de um professor: /aulas?p=<id>
  const insets = useSafeAreaInsets();
  const [teachers, setTeachers] = useState<PublicTeacher[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [open, setOpen] = useState<PublicTeacher | null>(null);
  const [done, setDone] = useState<string | null>(null); // nome do professor, depois de enviar
  const [direct, setDirect] = useState(false); // chegou por link direto: não mostra a lista
  const [directMiss, setDirectMiss] = useState(false);

  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [instrument, setInstrument] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try { setTeachers(await listPublicTeachers()); }
    catch { setTeachers([]); setLoadError('Não foi possível carregar a lista agora. Tente de novo em instantes.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!p || teachers === null || direct || directMiss) return;
    const t = teachers.find((x) => x.id === String(p));
    if (t) { setDirect(true); setOpen(t); setInstrument(t.instruments[0] ?? ''); } else setDirectMiss(true);
  }, [p, teachers, direct, directMiss]);

  const instruments = Array.from(new Set((teachers ?? []).flatMap((t) => t.instruments))).sort();
  const shown = (teachers ?? []).filter((t) => !filter || t.instruments.includes(filter));

  const pick = (t: PublicTeacher) => {
    setOpen(t); setDone(null); setError(''); setMessage('');
    setInstrument(filter && t.instruments.includes(filter) ? filter : t.instruments[0] ?? '');
  };

  const send = async () => {
    if (!open) return;
    setError(''); setBusy(true);
    try {
      await requestLesson({ teacherId: open.id, name, whatsapp, instrument, message });
      setDone(open.name); setOpen(null); setMessage(''); setDirect(false); setDirectMiss(true);
    } catch (e: any) { setError(e.message ?? 'Não foi possível enviar. Tente novamente.'); }
    setBusy(false);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 56, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ paddingHorizontal: 24, marginBottom: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <LogoL size={34} />
          <Text onPress={() => router.canGoBack() ? router.back() : router.replace('/login')} style={[label, { color: c.amber }]}>← Voltar</Text>
        </View>
        <Text style={label}>Agendar uma aula</Text>
        {direct ? (
          <Text style={{ fontFamily: f.title, fontSize: 26, color: c.text, lineHeight: 34 }}>
            Peça sua <Text style={{ color: c.amber }}>aula.</Text>
          </Text>
        ) : (
          <>
            <Text style={{ fontFamily: f.title, fontSize: 26, color: c.text, lineHeight: 34 }}>
              Escolha seu <Text style={{ color: c.amber }}>professor.</Text>
            </Text>
            <Text style={[s.body, { marginTop: 6 }]}>
              Escolha um professor e deixe seu WhatsApp. Ele chama você para combinar.
            </Text>
          </>
        )}
      </View>

      {done ? (
        <View style={[{ marginHorizontal: 24, marginBottom: 20, backgroundColor: c.card2, padding: 20, borderWidth: 1, borderColor: c.neon }, lCurve(14, 44)]}>
          <Text style={{ fontFamily: f.title, fontSize: 17, color: c.text }}>Pedido enviado.</Text>
          <Text style={[s.body, { marginTop: 8 }]}>
            {done} vai chamar você no WhatsApp para combinar o horário. Fique de olho nas mensagens.
          </Text>
        </View>
      ) : null}

      {open ? (
        <View style={{ paddingHorizontal: 24 }}>
          <View style={[{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, padding: 18, marginBottom: 20 }, lCurve(14, 44)]}>
            <Text style={label}>Você escolheu</Text>
            <Text style={{ fontFamily: f.title, fontSize: 18, color: c.text, marginTop: 4 }}>{open.name}</Text>
            <Text style={[s.muted, { marginTop: 2 }]}>{open.instruments.join(' · ')}</Text>
          </View>

          {open.instruments.length > 1 ? (
            <View style={{ marginBottom: 18 }}>
              <Text style={[label, { marginBottom: 8 }]}>Instrumento</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {open.instruments.map((i) => <Choice key={i} text={i} on={instrument === i} onPress={() => setInstrument(i)} />)}
              </View>
            </View>
          ) : null}

          <Field name="Seu nome" value={name} onChangeText={setName} autoCapitalize="words" />
          <Field name="Seu WhatsApp (com DDD)" value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" placeholder="(12) 90000-0000" />
          <Field name="Recado para o professor (opcional)" value={message} onChangeText={setMessage} multiline maxLength={400}
            placeholder="Ex.: nunca toquei, prefiro à tarde." style={{ minHeight: 88, textAlignVertical: 'top' }} />
          {error ? <Text style={[s.body, { color: c.bad, marginBottom: 8 }]}>{error}</Text> : null}
          <Text style={[s.muted, { fontSize: 15 }]}>
            Seu WhatsApp vai só para este professor.
          </Text>
          <View style={{ marginHorizontal: -24, marginTop: 8 }}>
            <Button text={busy ? 'Enviando…' : 'Enviar pedido'} onPress={send} disabled={busy || !name.trim() || !whatsapp.trim()} />
            {direct ? null : <Button text="Escolher outro professor" kind="line" onPress={() => setOpen(null)} />}
          </View>
        </View>
      ) : teachers === null || (p && !direct && !directMiss) ? (
        <ActivityIndicator color={c.amber} style={{ marginTop: 40 }} />
      ) : (
        <>
          {instruments.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, gap: 8, paddingBottom: 18 }}>
              <Choice text="Todos" on={!filter} onPress={() => setFilter(null)} />
              {instruments.map((i) => <Choice key={i} text={i} on={filter === i} onPress={() => setFilter(filter === i ? null : i)} />)}
            </ScrollView>
          ) : null}

          {loadError ? (
            <View style={{ paddingHorizontal: 24 }}>
              <Text style={[s.body, { color: c.bad }]}>{loadError}</Text>
              <View style={{ marginHorizontal: -24 }}><Button text="Tentar de novo" kind="line" onPress={load} /></View>
            </View>
          ) : shown.length === 0 ? (
            <Text style={[s.body, { paddingHorizontal: 24 }]}>
              {filter ? 'Nenhum professor com esse instrumento por enquanto.' : 'Ainda não há professores na lista. Volte em breve.'}
            </Text>
          ) : shown.map((t) => (
            <View key={t.id} style={[{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, padding: 20, marginHorizontal: 24, marginBottom: 14 }, lCurve(14, 48)]}>
              <Text style={{ fontFamily: f.title, fontSize: 17, color: c.text }}>{t.name}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                {t.instruments.map((i) => (
                  <View key={i} style={{ borderWidth: 1, borderColor: c.neon, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 }}>
                    <Text style={{ fontFamily: f.bold, fontSize: 13, color: c.neon }}>{i}</Text>
                  </View>
                ))}
              </View>
              {t.bio ? <Text style={[s.body, { marginTop: 10 }]}>{t.bio}</Text> : null}
              <View style={{ marginHorizontal: -24, marginTop: 6 }}>
                <Button text="Quero aula com esse professor" kind="amber" onPress={() => pick(t)} />
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}
