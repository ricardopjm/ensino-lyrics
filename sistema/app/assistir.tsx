import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WATCH_MAX_DEVICES, WatchResult, watchLesson, WEEKDAYS } from '../src/lib/data';
import { c, f } from '../src/theme';
import { Button, Field, Group, Header, s } from '../src/ui';

// Identificador deste aparelho (para o limite de aparelhos por código). Fica guardado no navegador.
async function deviceId() {
  let id = await AsyncStorage.getItem('lyrics.watch.device');
  if (!id) {
    id = Array.from({ length: 24 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
    await AsyncStorage.setItem('lyrics.watch.device', id);
  }
  return id;
}

const fmtNext = (n: { date: string; start: string }) => {
  const [y, m, d] = n.date.split('-').map(Number);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const diff = Math.round((new Date(y, m - 1, d, 12).getTime() - today.getTime()) / 864e5);
  const day = diff === 0 ? 'hoje' : diff === 1 ? 'amanhã'
    : `${WEEKDAYS[new Date(y, m - 1, d).getDay()].toLowerCase()}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  return `${day} às ${n.start}`;
};

// Página pública do responsável (sem login): digita o código do aluno e vê a aula ao vivo, só no horário dela.
export default function Assistir() {
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [res, setRes] = useState<WatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const enter = async () => {
    setBusy(true); setError(''); setRes(null);
    try { setRes(await watchLesson(code, await deviceId())); }
    catch { setError('Não foi possível verificar agora. Tente de novo em instantes.'); }
    setBusy(false);
  };

  const msg = !res ? '' :
    res.status === 'invalid' ? 'Código não encontrado. Confira as 6 letras e números e tente de novo.' :
    res.status === 'blocked' ? 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' :
    res.status === 'limit' ? `Este código já está em uso em ${WATCH_MAX_DEVICES} aparelhos. Peça um novo código ao professor.` : '';

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 40, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
      <Header eyebrow="Lyrics" title="Acompanhe a" em="aula." />
      <View style={{ paddingHorizontal: 24 }}>
        <Text style={[s.muted, { marginBottom: 16 }]}>Digite o código que o professor enviou. Ele abre só no horário da aula.</Text>
        <Field name="Código" value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          autoCapitalize="characters" autoCorrect={false} placeholder="6 letras e números" />
      </View>
      <Button text={busy ? 'Verificando…' : 'Entrar'} onPress={enter} disabled={busy || code.length !== 6} />
      {error ? <Text style={[s.body, { color: c.bad, paddingHorizontal: 24, marginTop: 12 }]}>{error}</Text> : null}
      {msg ? <Text style={[s.body, { color: c.warn, paddingHorizontal: 24, marginTop: 12 }]}>{msg}</Text> : null}
      {res?.status === 'wait' ? (
        <View style={{ marginTop: 20 }}>
          <Group>
            <View style={{ paddingHorizontal: 18, paddingVertical: 16 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.text }}>Agora não há aula de {res.student}.</Text>
              <Text style={[s.muted, { marginTop: 4 }]}>{res.next ? `A próxima é ${fmtNext(res.next)}.` : 'Não há aula marcada para os próximos dias.'}</Text>
            </View>
          </Group>
        </View>
      ) : null}
      {res?.status === 'live' ? (
        <View style={{ marginTop: 20 }}>
          <Group tone="highlight">
            <View style={{ paddingHorizontal: 18, paddingVertical: 16 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.text }}>Aula de {res.student} ao vivo</Text>
              <Text style={[s.muted, { marginTop: 4 }]}>
                {res.stream ? `Liberado até ${res.until}.` : 'A câmera ainda está sendo instalada. Em breve a imagem aparece aqui.'}
              </Text>
            </View>
          </Group>
        </View>
      ) : null}
    </ScrollView>
  );
}
