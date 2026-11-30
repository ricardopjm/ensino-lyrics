import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Bars, Ring } from '../../src/charts';
import CaixaMini from '../../src/CaixaMini';
import ProfessorHome from '../../src/ProfessorHome';
import { useAuth } from '../../src/lib/auth';
import { AdminDash, brl, getDashboard, listOrders } from '../../src/lib/data';
import { c, f, label, lCurve } from '../../src/theme';
import { Button, Card, Header, Seal, s } from '../../src/ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Stat({ title, value, sub, amber }: { title: string; value: string; sub?: string; amber?: boolean }) {
  // O valor fica sempre em UMA linha: quanto maior o número, menor a fonte (Unbounded é larga, ~0.8 do tamanho por caractere).
  const [w, setW] = useState(0);
  const size = w > 0 ? Math.max(11, Math.min(30, Math.floor(w / (value.length * 0.82)))) : 22;
  return (
    <View style={[{ flex: 1, minWidth: 150, backgroundColor: amber ? c.amber : c.card, padding: 18, borderWidth: 1,
      borderColor: amber ? c.amber : c.line }, lCurve(18, 40)]}>
      <Text style={[label, amber && { color: c.onAmber }]}>{title}</Text>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ marginTop: 6 }}>
        <Text numberOfLines={1} style={{ fontFamily: f.title, fontSize: size, color: amber ? c.onAmber : c.text }}>{value}</Text>
      </View>
      {sub ? <Text style={[s.muted, { fontSize: 14 }, amber && { color: c.onAmber }]}>{sub}</Text> : null}
    </View>
  );
}

// Início é do administrador. O professor vai direto para os alunos dele.
export default function Inicio() {
  const { user, ready } = useAuth();
  const [dash, setDash] = useState<AdminDash | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (!user || user.role !== 'admin') return;
    getDashboard(user).then((d) => { setDash(d as AdminDash); setError(''); }).catch((e) => setError(e.message));
  }, [user]);
  useFocusEffect(load);

  if (!ready) return null;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 12, paddingBottom: 48, maxWidth: 1000, width: '100%', alignSelf: 'center' }}>
      <Header eyebrow={`Olá, ${user?.name.split(' ')[0] ?? ''}`} title={user?.role === 'admin' ? 'Resumo da' : 'Seu'} em={user?.role === 'admin' ? 'sala.' : 'resumo.'} />
      {error ? <Text style={[s.body, { color: c.bad, paddingHorizontal: 24 }]}>{error}</Text> : null}
      {!dash && !error && user?.role === 'admin' ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : null}
      {user?.role === 'teacher' ? <ProfessorHome /> : null}
      {dash ? <AdminHome d={dash} /> : null}
    </ScrollView>
  );
}

function AdminHome({ d }: { d: AdminDash }) {
  const router = useRouter();
  const [waiting, setWaiting] = useState(0);
  useEffect(() => { listOrders().then((o) => setWaiting(o.length)).catch(() => {}); }, [d]);
  const pct = d.capacity > 0 ? Math.round((d.occupied / d.capacity) * 100) : 0;
  const days = [1, 2, 3, 4, 5, 6];
  const names = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
  const day = new Date().getDate();
  const isReportDay = day >= 28; // a partir do dia 28 o relatório do mês está pronto para gerar

  return (
    <>
      {/* relatório mensal: destaque no dia 28 */}
      <Card tone={isReportDay ? 'amber' : undefined}>
        {isReportDay ? <Seal text="Dia de fechar o mês" /> : null}
        <Text style={[label, { marginTop: isReportDay ? 12 : 0 }]}>Relatório mensal da sala</Text>
        <Text style={[s.body, { marginTop: 6, marginBottom: 4 }]}>
          Ocupação, aulas, financeiro e cupons do mês, em PDF.
        </Text>
        <View style={{ marginHorizontal: -24, marginTop: 6 }}>
          <Button text="Gerar relatório do mês" kind="amber" onPress={() => router.push('/relatorio-mensal')} />
        </View>
      </Card>

      <CaixaMini />

      {waiting > 0 ? (
        <Card tone="highlight" onPress={() => router.push('/financeiro')}>
          <Text style={[label, { color: c.amber }]}>Aguardando confirmação</Text>
          <Text style={{ fontFamily: f.title, fontSize: 26, color: c.text, marginTop: 6 }}>
            {waiting} {waiting === 1 ? 'pedido' : 'pedidos'}
          </Text>
          <Text style={s.muted}>Toque para conferir os pagamentos no Financeiro.</Text>
        </Card>
      ) : null}

      <Card>
        <Text style={[label, { marginBottom: 14 }]}>Ocupação da sala</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
          <Ring value={d.occupied} total={d.capacity} big={`${pct}%`} small="ocupada" />
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text style={{ fontFamily: f.title, fontSize: 17, color: c.text, lineHeight: 24 }}>
              {plural(d.occupied, 'horário ocupado', 'horários ocupados')}
            </Text>
            <Text style={[s.muted, { marginTop: 6 }]}>de {d.capacity} horários na semana.</Text>
          </View>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 24, marginBottom: 14 }}>
        <Stat title="Professores" value={String(d.teachers)} />
        <Stat title="Alunos" value={String(d.students)} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 24, marginBottom: 14 }}>
        <Stat title="Recebido no mês" value={brl(d.received_cents)} amber />
        <Stat title="A receber" value={brl(d.pending_cents)} />
      </View>

      <Card>
        <Text style={[label, { marginBottom: 14 }]}>Horários por dia · {plural(d.done_month, 'aula dada', 'aulas dadas')} no mês</Text>
        <Bars values={days.map((i) => d.by_weekday[i] ?? 0)} labels={names} />
      </Card>

      <Card>
        <Text style={[label, { marginBottom: 12 }]}>Hoje</Text>
        {d.today.length === 0 ? <Text style={s.muted}>Nenhuma aula hoje.</Text> : null}
        {d.today.map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 14, paddingVertical: 6, alignItems: 'center' }}>
            <Text style={{ fontFamily: f.title, fontSize: 20, color: c.amber, width: 78 }}>{t.start}</Text>
            <Text style={[s.body, { flex: 1 }]}>{t.teacher}{t.student ? ` · ${t.student}` : ''}</Text>
          </View>
        ))}
      </Card>
    </>
  );
}
