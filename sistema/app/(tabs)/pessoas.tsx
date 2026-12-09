import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { fmtBR, todayISO } from '../../src/config';
import { useAuth } from '../../src/lib/auth';
import { Slot, Teacher, listSlots, listTeachers } from '../../src/lib/data';
import { c } from '../../src/theme';
import { Button, Chevron, Chip, Group, ListRow, s } from '../../src/ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const plain = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Administrador: os professores. Contato, horários, alunos e exclusão ficam dentro de cada um.
export default function Pessoas() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [list, setList] = useState<Teacher[] | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [q, setQ] = useState('');

  useFocusEffect(useCallback(() => {
    if (user?.role !== 'admin') return;
    listTeachers().then(setList).catch(() => {});
    listSlots(user).then(setSlots).catch(() => {});
  }, [user]));

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const shown = (list ?? []).filter((t) => plain(t.name).includes(plain(q.trim())));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: 16, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Buscar professor" placeholderTextColor="#6F6082" autoCorrect={false}
        style={[s.input, { marginHorizontal: 24, marginBottom: 14 }]} />
      {!list ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : (
        <Group>
          {shown.length === 0 ? <ListRow title={q ? 'Nenhum nome encontrado' : 'Nenhum professor cadastrado'} /> : shown.map((t) => {
            const n = slots.filter((x) => x.teacherId === t.id).length;
            const ended = !!t.plan_until && t.plan_until < todayISO();
            return (
              <ListRow key={t.id} title={t.name} sub={n ? plural(n, 'horário', 'horários') : 'Sem horário'}
                onPress={() => router.push(`/professor/${t.id}`)}
                right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {t.plan_until
                    ? <Chip text={`${ended ? 'Venceu' : 'Até'} ${fmtBR(t.plan_until).slice(0, 5)}`} tone={ended ? 'bad' : 'ok'} />
                    : <Chip text="Sem plano" tone="warn" />}
                  <Chevron />
                </View>} />
            );
          })}
        </Group>
      )}
      <Button text="Novo professor" kind="amber" onPress={() => router.push('/professor/novo')} />
      <View style={{ marginTop: 24 }}>
        <Group>
          <ListRow title="Meus alunos" right={<Chevron />} onPress={() => router.push('/meus-alunos')} />
        </Group>
      </View>
    </ScrollView>
  );
}
