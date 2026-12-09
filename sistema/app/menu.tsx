import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STUDIO } from '../src/config';
import { useAuth } from '../src/lib/auth';
import { INSTRUMENTS, getMyShowcase, saveMyShowcase } from '../src/lib/data';
import { notify } from '../src/notify';
import { c, f, label } from '../src/theme';
import { Button, Chevron, Choice, DetailHeader, Field, Group, ListRow, LogoL, Section, s } from '../src/ui';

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
    <View style={[s.group, { padding: 18 }]}>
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
    </View>
  );
}

export default function Menu() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [showcase, setShowcase] = useState(false);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <DetailHeader title="Seu" em="menu." />

      <View style={[s.group, { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 24 }]}>
        <LogoL size={40} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: f.bold, fontSize: 18, color: c.text }}>{user?.name}</Text>
          <Text style={[s.muted, { fontSize: 14 }]}>{user?.role === 'admin' ? 'Administrador' : 'Professor'} · {STUDIO.name} {STUDIO.by}</Text>
        </View>
      </View>

      {user?.role === 'admin' ? (
      <View style={{ marginBottom: 24 }}>
        <Group>
          {user?.role === 'admin' ? <ListRow title="Cupons de desconto" right={<Chevron />} onPress={() => router.push('/cupons')} /> : null}
          {user?.role === 'admin' ? <ListRow title="Relatório mensal em PDF" right={<Chevron />} onPress={() => router.push('/relatorio-mensal')} /> : null}
        </Group>
      </View>
      ) : null}

      <Section title="Vitrine para alunos">
        <Group>
          <ListRow title="Aparecer na lista de professores" sub="Instrumentos, apresentação e visibilidade. Os pedidos chegam em Interessados, na Agenda."
            right={<Text style={{ fontFamily: f.bold, fontSize: 14, color: c.amber }}>{showcase ? 'Fechar' : 'Editar'}</Text>}
            onPress={() => setShowcase(!showcase)} />
        </Group>
        {showcase ? <View style={{ marginTop: 12 }}><Vitrine /></View> : null}
      </Section>

      <Section title="A sala">
        <Group>
          <ListRow title="Endereço" sub={STUDIO.address} />
          {STUDIO.hours.map((h) => (
            <ListRow key={h.days} title={h.days} right={<Text style={{ fontFamily: f.bold, fontSize: 15, color: c.amber }}>{h.time}</Text>} />
          ))}
          <ListRow title="Instagram" right={<Text style={{ fontFamily: f.bold, fontSize: 15, color: c.amber }}>{STUDIO.instagram}</Text>}
            onPress={() => Linking.openURL(STUDIO.instagramUrl)} />
        </Group>
      </Section>

      <Button text="Sair" kind="line" onPress={signOut} />
    </ScrollView>
  );
}
