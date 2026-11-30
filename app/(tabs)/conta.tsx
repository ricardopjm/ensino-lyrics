import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STUDIO } from '../../src/config';
import { useAuth } from '../../src/lib/auth';
import { INSTRUMENTS, getMyShowcase, saveMyShowcase } from '../../src/lib/data';
import { notify } from '../../src/notify';
import { c, f, label } from '../../src/theme';
import { Button, Choice, Field, Header, LogoL, s } from '../../src/ui';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 24, paddingVertical: 16, borderTopWidth: 1, borderTopColor: c.line }}>
      <Text style={[label, { marginBottom: 8 }]}>{title}</Text>
      {children}
    </View>
  );
}

// O professor escolhe os instrumentos e se aparece na lista pública de professores.
function Vitrine() {
  const { user } = useAuth();
  const [instruments, setInstruments] = useState<string[]>([]);
  const [bio, setBio] = useState('');
  const [listed, setListed] = useState(true);
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    getMyShowcase(user).then((v) => { setInstruments(v.instruments ?? []); setBio(v.bio ?? ''); setListed(v.listed); setPhone(v.phone); }).catch(() => {});
  }, [user]);

  const toggle = (i: string) =>
    setInstruments((cur) => cur.includes(i) ? cur.filter((x) => x !== i) : cur.length >= 8 ? cur : [...cur, i]);

  const save = async () => {
    if (!user) return;
    setBusy(true);
    try { await saveMyShowcase(user, { instruments, bio, listed }); notify('Salvo', listed && instruments.length ? 'Você aparece na lista de professores.' : 'Você não aparece na lista no momento.'); }
    catch (e: any) { notify('Não foi possível salvar', e.message); }
    setBusy(false);
  };

  return (
    <Block title="Sua vitrine para alunos">
      <Text style={[s.muted, { marginBottom: 12 }]}>
        Aparece na lista pública para alunos. Os pedidos chegam na aba Interessados.
      </Text>
      <Text style={[label, { marginBottom: 8 }]}>Instrumentos</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {INSTRUMENTS.map((i) => <Choice key={i} text={i} on={instruments.includes(i)} onPress={() => toggle(i)} />)}
      </View>
      <Field name="Apresentação curta (opcional)" value={bio} onChangeText={setBio} multiline maxLength={280}
        placeholder="Ex.: aulas para iniciantes e para quem quer evoluir." style={{ minHeight: 88, textAlignVertical: 'top' }} />
      <Choice text={listed ? 'Aparecer na lista: sim' : 'Aparecer na lista: não'} on={listed} onPress={() => setListed(!listed)} />
      <View style={{ marginHorizontal: -24, marginTop: 8 }}>
        <Button text={busy ? 'Salvando…' : 'Salvar vitrine'} onPress={save} disabled={busy} />
      </View>
    </Block>
  );
}

export default function Conta() {
  const { user, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: 8, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <Header eyebrow={user?.role === 'admin' ? 'Administrador' : 'Professor'} title="Sua" em="conta." />
      <Text style={[s.body, { paddingHorizontal: 24, marginBottom: 24, fontSize: 18 }]}>{user?.name}</Text>

      {/* estúdio */}
      <View style={{ paddingHorizontal: 24, paddingVertical: 24, backgroundColor: c.card2, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <LogoL size={44} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: f.title, fontSize: 19, color: c.text, lineHeight: 34 }}>{STUDIO.name}</Text>
          <Text style={[s.muted, { fontSize: 18, color: c.amber }]}>{STUDIO.by}</Text>
        </View>
      </View>

      <Vitrine />

      <Block title="Endereço">
        <Text style={s.body}>{STUDIO.address}</Text>
      </Block>

      <Block title="Horário de funcionamento">
        {STUDIO.hours.map((h) => (
          <View key={h.days} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 }}>
            <Text style={s.body}>{h.days}</Text>
            <Text style={[s.body, { color: c.amber }]}>{h.time}</Text>
          </View>
        ))}
      </Block>

      <Block title="Instagram">
        <Text onPress={() => Linking.openURL(STUDIO.instagramUrl)}
          style={[s.body, { color: c.amber }]}>{STUDIO.instagram}</Text>
      </Block>

      <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 24 }}>
        <Button text="Sair" kind="line" onPress={signOut} />
      </View>
    </ScrollView>
  );
}
