import { Redirect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { todayISO } from '../src/config';
import { useAuth } from '../src/lib/auth';
import { MonthlyReport, brl, getMonthlyReport } from '../src/lib/data';
import { notify } from '../src/notify';
import { printReport } from '../src/relatorioMensal';
import { c, f, label } from '../src/theme';
import { Button, Card, Choice, s } from '../src/ui';

const shift = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthName = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} de ${y}`;
};

// Apenas administradores: relatório completo do mês, em PDF, para guardar nos arquivos da sala.
export default function RelatorioMensal() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [rep, setRep] = useState<MonthlyReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setRep(null); setError('');
    getMonthlyReport(month).then(setRep).catch((e) => setError(e.message));
  }, [month]);
  useEffect(() => { if (user?.role === 'admin') load(); }, [load, user]);

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const generate = async () => {
    if (!rep) return;
    setBusy(true);
    try { await printReport(rep); }
    catch (e: any) { notify('Não foi possível gerar o PDF', e.message); }
    setBusy(false);
  };

  const pct = rep && rep.room.capacity > 0 ? Math.round((rep.room.occupied / rep.room.capacity) * 100) : 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 56, paddingBottom: 48, maxWidth: 800, width: '100%', alignSelf: 'center' }}>
      <View style={{ paddingHorizontal: 24, marginBottom: 20 }}>
        <Text onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={[label, { color: c.amber, marginBottom: 16, fontSize: 15 }]}>← Voltar</Text>
        <Text style={label}>Somente administradores</Text>
        <Text style={{ fontFamily: f.title, fontSize: 24, color: c.text, lineHeight: 38, marginTop: 8 }}>
          Relatório <Text style={{ color: c.amber }}>DO MÊS.</Text>
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 24, marginBottom: 18, alignItems: 'center', flexWrap: 'wrap' }}>
        <Choice text="←" on={false} onPress={() => setMonth(shift(month, -1))} />
        <Text style={{ fontFamily: f.bold, fontSize: 20, color: c.text, flex: 1, textAlign: 'center', minWidth: 160 }}>{monthName(month)}</Text>
        <Choice text="→" on={false} onPress={() => setMonth(shift(month, 1))} />
      </View>

      {error ? <Text style={[s.body, { color: c.bad, paddingHorizontal: 24 }]}>{error}</Text> : null}
      {!rep && !error ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Reunindo os dados do mês…</Text> : null}

      {rep ? (
        <>
          <Card>
            <Text style={[label, { marginBottom: 10 }]}>Prévia</Text>
            <Line k="Ocupação da sala" v={`${pct}% (${rep.room.occupied} de ${rep.room.capacity} horários)`} />
            <Line k="Aulas dadas" v={String(rep.lessons.done)} />
            <Line k="Faltas" v={String(rep.lessons.missed)} />
            <Line k="Recebido" v={brl(rep.finance.received_cents)} />
            <Line k="A receber" v={brl(rep.finance.pending_cents)} />
            <Line k="Caixa no início do mês" v={brl(rep.cash.opening_cents)} />
            <Line k="Despesas do mês" v={brl(rep.cash.out_expenses_cents)} />
            <Line k="Caixa no fim do mês" v={brl(rep.cash.closing_cents)} />
            <Line k="Horários avulsos" v={String(rep.avulsos.length)} />
            <Line k="Cupons usados" v={String(rep.coupons.reduce((a, k) => a + k.uses, 0))} />
          </Card>
          <Button text={busy ? 'Abrindo…' : 'Gerar PDF do relatório'} kind="amber" onPress={generate} disabled={busy} />
          <Text style={[s.muted, { paddingHorizontal: 24, marginTop: 14 }]}>
            Vai abrir a janela de impressão: escolha “Salvar como PDF” e guarde o arquivo na pasta da sala.
          </Text>
        </>
      ) : null}

      <Text style={[s.muted, { paddingHorizontal: 24, marginTop: 28, fontSize: 14 }]}>
        Gerado na hora com os dados do mês. O Início avisa no dia 28.
      </Text>
    </ScrollView>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <Text style={s.muted}>{k}</Text>
      <Text style={[s.body, { fontFamily: f.bold, textAlign: 'right', flexShrink: 1 }]}>{v}</Text>
    </View>
  );
}
