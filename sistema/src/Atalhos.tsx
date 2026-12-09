import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDaysISO, todayISO } from './config';
import { useLive } from './live';
import { useAuth } from './lib/auth';
import { getWeeklyReport, listLeads } from './lib/data';
import { c, f, lCurve } from './theme';
import { Badge } from './ui';

// Dois atalhos sempre à vista na Agenda. O número avisa que há novidade:
// aulas desta semana sem registro e alunos interessados que ainda não foram chamados.
export default function Atalhos() {
  const { user } = useAuth();
  const router = useRouter();
  const [unlogged, setUnlogged] = useState(0);
  const [leads, setLeads] = useState(0);

  const load = useCallback(() => {
    if (!user) return;
    const today = todayISO();
    const monday = addDaysISO(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7));
    getWeeklyReport(monday).then((r) => setUnlogged(r.filter((x) => !x.status && x.lesson_date <= today).length)).catch(() => {});
    listLeads(user).then((l) => setLeads(l.filter((x) => x.status === 'novo').length)).catch(() => {});
  }, [user]);
  useLive(load, 15000);

  const card = (title: string, sub: string, n: number, go: () => void) => (
    <Pressable onPress={go} accessibilityRole="button"
      style={[{ flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: n ? c.amber : c.line, paddingVertical: 12, paddingHorizontal: 14 }, lCurve(14, 26)]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <Text numberOfLines={1} style={{ fontFamily: f.bold, fontSize: 15, color: c.text, flexShrink: 1 }}>{title}</Text>
        <Badge n={n} />
      </View>
      <Text numberOfLines={1} style={{ fontFamily: f.regular, fontSize: 13, color: n ? c.amber : c.muted, marginTop: 2 }}>{sub}</Text>
    </Pressable>
  );

  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 24, marginBottom: 16 }}>
      {card('Aulas', unlogged ? 'sem registro' : 'da semana', unlogged, () => router.push('/semana'))}
      {card('Interessados', leads ? (leads === 1 ? 'novo pedido' : 'novos pedidos') : 'nada novo', leads, () => router.push('/interessados'))}
    </View>
  );
}
