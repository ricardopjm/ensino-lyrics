import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { fmtBR } from './config';
import { useAuth } from './lib/auth';
import { Avulso, deleteAvulso, listAvulsos, listSlots, Slot, WEEKDAYS, brl } from './lib/data';
import { confirmAction, notify } from './notify';
import { c, f, label } from './theme';
import { Card, Chip, Header, s } from './ui';

export default function Agenda() {
  const { user } = useAuth();
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [avulsos, setAvulsos] = useState<Avulso[]>([]);
  const admin = user?.role === 'admin';

  const load = useCallback(() => {
    if (!user) return;
    listSlots(user).then(setSlots).catch(() => {});
    if (user.role === 'admin') listAvulsos().then(setAvulsos).catch(() => {});
  }, [user]);
  useFocusEffect(load);

  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => slots.some((x) => x.weekday === d));

  const remove = async (a: Avulso) => {
    const ok = await confirmAction('Cancelar este horário avulso?', `${fmtBR(a.date)} às ${a.start} · ${a.who}`, 'Cancelar reserva');
    if (!ok) return;
    try { await deleteAvulso(a.id); load(); } catch (e: any) { notify('Erro', e.message); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <Header eyebrow={admin ? 'Todos os horários' : `Olá, ${user?.name.split(' ')[0]}`} title="Agenda da" em="sala." />

      {avulsos.length > 0 ? (
        <View style={{ marginBottom: 8 }}>
          <Text style={[label, { paddingHorizontal: 24, marginBottom: 10, color: c.amber }]}>Horários avulsos · próximos</Text>
          {avulsos.map((a) => (
            <Card key={a.id} tone="highlight">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={{ fontFamily: f.title, fontSize: 20, color: c.text }}>{fmtBR(a.date).slice(0, 5)} · {a.start}</Text>
                <Chip text="Avulso" tone="warn" />
              </View>
              <Text style={[s.body, { marginTop: 6 }]}>{a.who}{a.note ? ` · ${a.note}` : ''}</Text>
              {a.cents > 0 ? <Text style={s.muted}>{brl(a.cents)}</Text> : null}
              <Text onPress={() => remove(a)} style={{ fontFamily: f.bold, color: c.bad, fontSize: 15, marginTop: 12, paddingVertical: 6 }}>
                Cancelar reserva
              </Text>
            </Card>
          ))}
        </View>
      ) : null}

      {days.length === 0 && <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhum horário fixo cadastrado.</Text>}
      {days.map((d) => (
        <View key={d}>
          <Text style={[label, { paddingHorizontal: 24, marginTop: 14, marginBottom: 10 }]}>{WEEKDAYS[d]}</Text>
          {slots.filter((x) => x.weekday === d).map((x) => (
            <Card key={x.id} onPress={() => router.push(`/horario/${x.id}`)}>
              <Text style={{ fontFamily: f.title, fontSize: 20, color: c.amber }}>{x.start} – {x.end}</Text>
              <Text style={[s.body, { marginTop: 4 }]}>{admin ? x.teacher : 'Sua aula'}</Text>
              {x.student ? <Text style={s.muted}>{x.student}</Text> : null}
            </Card>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
