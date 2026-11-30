import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CASH_GOAL_CENTS } from '../src/config';
import { useAuth } from '../src/lib/auth';
import { CashAction, CashSummary, LedgerKind, addCashEntry, brl, deleteCashEntry, getCashSummary, LedgerEntry } from '../src/lib/data';
import { confirmAction, notify } from '../src/notify';
import { c, f, label } from '../src/theme';
import { Button, Card, Chip, Field, Seal, s } from '../src/ui';

const KIND: Record<LedgerKind, { text: string; tone: 'ok' | 'warn' | 'bad' | 'violet'; sign: string }> = {
  aluno_caixa: { text: 'Aluno seu · caixa', tone: 'warn', sign: '+' },
  aluno_meu: { text: 'Aluno seu · fica com você', tone: 'ok', sign: '' },
  plano: { text: 'Seu plano no caixa', tone: 'warn', sign: '+' },
  retirada: { text: 'Retirada', tone: 'violet', sign: '' },
  despesa: { text: 'Despesa', tone: 'bad', sign: '−' },
};

const toCents = (txt: string) => Math.round(parseFloat(txt.replace(',', '.')) * 100);

// Apenas administradores: caixa acumulado da sala, despesas, e o dinheiro dos alunos do administrador.
export default function Caixa() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [cash, setCash] = useState<CashSummary | null>(null);
  const [studentValue, setStudentValue] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [expenseNote, setExpenseNote] = useState('');
  const [expenseValue, setExpenseValue] = useState('');
  const [withdraw, setWithdraw] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getCashSummary().then(setCash).catch((e) => notify('Caixa', e.message)); }, []);
  useFocusEffect(load);

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const run = async (action: CashAction, value: string, note: string, clear: () => void) => {
    const cents = toCents(value);
    if (!Number.isFinite(cents) || cents <= 0) return notify('Valor inválido', 'Use, por exemplo, 150 ou 150,50.');
    setBusy(true);
    try { await addCashEntry(action, cents, note); clear(); load(); }
    catch (e: any) { notify('Não foi possível lançar', e.message); }
    setBusy(false);
  };

  const remove = async (e: LedgerEntry) => {
    const ok = await confirmAction('Excluir este lançamento?',
      `${KIND[e.kind].text} · ${brl(e.amount_cents)}${e.note ? ` · ${e.note}` : ''}. O caixa e o seu saldo são recalculados.`, 'Excluir');
    if (!ok) return;
    try { await deleteCashEntry(e.id); load(); } catch (err: any) { notify('Não foi possível excluir', err.message); }
  };

  const pct = cash ? Math.max(Math.min(Math.round((cash.cash_cents / CASH_GOAL_CENTS) * 100), 100), 0) : 0;
  const negative = !!cash && cash.cash_cents < 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 48, maxWidth: 800, width: '100%', alignSelf: 'center' }}>
      <View style={{ paddingHorizontal: 24, marginBottom: 20 }}>
        <Text onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={[label, { color: c.amber, marginBottom: 16, fontSize: 15 }]}>← Voltar</Text>
        <Text style={label}>Somente administradores</Text>
        <Text style={{ fontFamily: f.title, fontSize: 24, color: c.text, lineHeight: 32, marginTop: 6 }}>
          Caixa <Text style={{ color: c.amber }}>da sala.</Text>
        </Text>
      </View>

      {!cash ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : (
        <>
          <Card tone={cash.reached ? 'amber' : 'highlight'}>
            <Seal text={negative ? 'Caixa negativo' : cash.reached ? 'Meta do caixa batida' : 'Caixa acumulado'} />
            <Text style={{ fontFamily: f.title, fontSize: 26, color: negative ? c.bad : c.text, marginTop: 12 }}>
              {brl(cash.cash_cents)} <Text style={{ fontSize: 14, color: c.muted }}>DE {brl(CASH_GOAL_CENTS)}</Text>
            </Text>
            <View style={{ height: 12, borderRadius: 6, backgroundColor: c.card2, marginVertical: 12, overflow: 'hidden' }}>
              <View style={{ width: `${pct}%`, height: 12, backgroundColor: c.amber }} />
            </View>
            {negative ? (
              <Text style={[s.body, { color: c.bad, marginBottom: 6 }]}>
                O caixa está negativo em {brl(-cash.cash_cents)}. É o valor que precisa voltar para o caixa para ele zerar.
              </Text>
            ) : null}
            <Text style={s.body}>
              {cash.reached
                ? 'Meta batida. O que você cobra a mais dos alunos fica com você.'
                : `Faltam ${brl(CASH_GOAL_CENTS - cash.cash_cents)} para a meta. Até lá, todo o dinheiro dos seus alunos vai 100% para o caixa.`}
            </Text>
            <Text style={[s.muted, { marginTop: 8, fontSize: 14 }]}>
              O caixa não zera na virada do mês. Professores: {brl(cash.teachers_cents)} · Seus alunos: {brl(cash.students_to_cash_cents)} ·
              Seu plano: {brl(cash.plan_deposits_cents)} · Despesas: − {brl(cash.expenses_cents)}
            </Text>
          </Card>

          {/* alunos do admin */}
          <Card>
            <Text style={[label, { color: c.amber, marginBottom: 6 }]}>Pagamento de aluno seu</Text>
            <Text style={[s.muted, { marginBottom: 14 }]}>
              {cash.reached ? 'O caixa já bateu a meta: este valor fica com você.' : 'O caixa ainda não bateu a meta: este valor vai 100% para o caixa.'}
            </Text>
            <Field name="Valor (R$)" value={studentValue} onChangeText={setStudentValue} keyboardType="decimal-pad" placeholder="Ex.: 350" />
            <Field name="Aluno (opcional)" value={studentNote} onChangeText={setStudentNote} autoCapitalize="words" placeholder="Ex.: Ana Souza" />
            <View style={{ marginHorizontal: -24 }}>
              <Button text="Lançar pagamento do aluno" kind="amber" disabled={busy || !studentValue}
                onPress={() => run('aluno', studentValue, studentNote, () => { setStudentValue(''); setStudentNote(''); })} />
            </View>
          </Card>

          {/* plano do admin */}
          <Card tone={cash.plan_due ? 'highlight' : undefined}>
            <Text style={[label, { color: c.amber, marginBottom: 6 }]}>Seu plano da sala</Text>
            <Text style={s.body}>
              {cash.my_slots === 0
                ? 'Você ainda não reservou horários para você (Horários > Reservar > "Eu (administração)").'
                : `${cash.my_slots} ${cash.my_slots === 1 ? 'horário' : 'horários'}: ${brl(cash.my_plan_cents)} a cada 4 semanas, o mesmo valor que os professores pagam.`}
            </Text>
            {cash.my_slots > 0 ? (
              <>
                <Text style={[s.muted, { marginTop: 6 }]}>
                  {!cash.reached ? 'Ainda não é cobrado: o caixa não bateu a meta.'
                    : cash.plan_due ? 'O caixa bateu a meta: deposite o seu plano deste ciclo no caixa.' : 'Plano deste ciclo já depositado.'}
                </Text>
                {cash.plan_due ? (
                  <View style={{ marginHorizontal: -24, marginTop: 6 }}>
                    <Button text={`Depositar ${brl(cash.my_plan_cents)} no caixa`} disabled={busy}
                      onPress={() => run('plano', String(cash.my_plan_cents / 100), 'Plano do administrador', () => {})} />
                  </View>
                ) : null}
              </>
            ) : null}
          </Card>

          {/* saldo do admin */}
          <Card>
            <Text style={[label, { color: c.amber, marginBottom: 6 }]}>Seu saldo para retirar</Text>
            <Text style={{ fontFamily: f.title, fontSize: 24, color: c.text }}>{brl(cash.admin_balance_cents)}</Text>
            <Text style={[s.muted, { marginTop: 4, marginBottom: 14 }]}>
              O que ficou com você, já descontados plano e retiradas.
            </Text>
            <Field name="Valor da retirada (R$)" value={withdraw} onChangeText={setWithdraw} keyboardType="decimal-pad" placeholder="Ex.: 500" />
            <View style={{ marginHorizontal: -24 }}>
              <Button text="Registrar retirada" kind="line" disabled={busy || !withdraw}
                onPress={() => run('retirada', withdraw, 'Retirada do administrador', () => setWithdraw(''))} />
            </View>
          </Card>

          {/* despesas */}
          <Card>
            <Text style={[label, { color: c.amber, marginBottom: 6 }]}>Despesas da sala</Text>
            <Text style={[s.muted, { marginBottom: 14 }]}>O valor sai do caixa. Se passar do que há em caixa, ele fica negativo.</Text>
            <Field name="Despesa" value={expenseNote} onChangeText={setExpenseNote} autoCapitalize="sentences" placeholder="Ex.: Conta de luz" />
            <Field name="Valor (R$)" value={expenseValue} onChangeText={setExpenseValue} keyboardType="decimal-pad" placeholder="Ex.: 180" />
            <View style={{ marginHorizontal: -24 }}>
              <Button text="Lançar despesa" kind="amber" disabled={busy || !expenseValue || !expenseNote.trim()}
                onPress={() => run('despesa', expenseValue, expenseNote, () => { setExpenseNote(''); setExpenseValue(''); })} />
            </View>
          </Card>

          <Text style={[label, { paddingHorizontal: 24, marginTop: 20, marginBottom: 12 }]}>Lançamentos</Text>
          {cash.entries.length === 0 ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhum lançamento ainda.</Text> : null}
          {cash.entries.map((e) => (
            <Card key={e.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Chip text={KIND[e.kind].text} tone={KIND[e.kind].tone} />
                <Text style={s.muted}>{new Date(e.at).toLocaleDateString('pt-BR')}</Text>
              </View>
              <Text style={[s.body, { marginTop: 8 }]}>{KIND[e.kind].sign} {brl(e.amount_cents)}{e.note ? ` · ${e.note}` : ''}</Text>
              <Text onPress={() => remove(e)}
                style={{ fontFamily: f.bold, color: c.bad, fontSize: 15, marginTop: 12, paddingVertical: 6 }}>
                Excluir lançamento
              </Text>
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  );
}
