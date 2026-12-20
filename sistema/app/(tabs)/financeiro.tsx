import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CASH_GOAL_CENTS } from '../../src/config';
import { useAuth } from '../../src/lib/auth';
import {
  CashAction, CashSummary, Charge, LedgerEntry, LedgerKind, Order, WEEKDAYS, addCashEntry, brl, confirmOrder,
  deleteCashEntry, deleteCharge, getCashSummary, listCharges, listOrders, markPaid, rejectOrder,
} from '../../src/lib/data';
import { confirmAction, notify } from '../../src/notify';
import { c, f, label } from '../../src/theme';
import { Button, Chevron, Chip, Field, Group, LinkText, ListRow, Section, TopTabs, s } from '../../src/ui';

const KIND: Record<LedgerKind, { text: string; tone: 'ok' | 'warn' | 'bad' | 'violet'; sign: string }> = {
  aluno_caixa: { text: 'Entrada · caixa', tone: 'warn', sign: '+' },
  aluno_meu: { text: 'Entrada · fica com você', tone: 'ok', sign: '' },
  plano: { text: 'Seu plano no caixa', tone: 'warn', sign: '+' },
  retirada: { text: 'Retirada', tone: 'violet', sign: '' },
  despesa: { text: 'Despesa', tone: 'bad', sign: '−' },
};

const toCents = (txt: string) => Math.round(parseFloat(txt.replace(',', '.')) * 100);

// Apenas administradores. Tudo sobre dinheiro numa tela só: caixa, pedidos, o que falta receber e o extrato.
export default function Financeiro() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [list, setList] = useState<Charge[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [cash, setCash] = useState<CashSummary | null>(null);
  const [studentValue, setStudentValue] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [expenseNote, setExpenseNote] = useState('');
  const [expenseValue, setExpenseValue] = useState('');
  const [withdraw, setWithdraw] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(0);
  const [adding, setAdding] = useState(false);
  const [details, setDetails] = useState(false);
  const [all, setAll] = useState(false); // extrato inteiro ou só os últimos

  const load = useCallback(() => {
    if (user?.role !== 'admin') return;
    listCharges().then((l) => setList([...l])).catch(() => {});
    listOrders().then(setOrders).catch(() => {});
    getCashSummary().then(setCash).catch((e) => notify('Caixa', e.message));
  }, [user]);
  useFocusEffect(load);

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const run = async (action: CashAction, value: string, note: string, clear: () => void) => {
    const cents = toCents(value);
    if (!Number.isFinite(cents) || cents <= 0) return notify('Valor inválido', 'Use, por exemplo, 150 ou 150,50.');
    setBusy(true);
    try { await addCashEntry(action, cents, note); clear(); setAdding(false); load(); }
    catch (e: any) { notify('Não foi possível lançar', e.message); }
    setBusy(false);
  };

  const removeEntry = async (e: LedgerEntry) => {
    const ok = await confirmAction('Excluir este lançamento?',
      `${KIND[e.kind].text} · ${brl(e.amount_cents)}${e.note ? ` · ${e.note}` : ''}. O caixa e o seu saldo são recalculados.`, 'Excluir');
    if (!ok) return;
    try { await deleteCashEntry(e.id); load(); } catch (err: any) { notify('Não foi possível excluir', err.message); }
  };


  // Pedidos de professores aguardando conferência ficam só na fila; o resto vai para a lista normal.
  const queued = new Set(orders.map((o) => o.id));
  const others = list.filter((x) => !queued.has(x.id));

  const when = (iso: string) => new Date(iso).toLocaleDateString('pt-BR') + ' ' +
    new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const approve = async (o: Order) => {
    const ok = await confirmAction(
      o.signup ? `Liberar o cadastro de ${o.teacher}?` : `Confirmar o pagamento de ${o.teacher}?`,
      (o.amount_cents === 0
        ? 'Nenhum pagamento é necessário (cupom de 100%). '
        : `Confirme que o Pix de ${brl(o.amount_cents)} caiu na conta. O valor passa a contar como recebido no caixa. `)
        + ((o.signup ? 'O acesso ao sistema é liberado agora. ' : '') + (o.kind === 'adicional' ? 'A aula adicional é liberada; o plano não muda.' : 'O plano de 4 semanas começa a contar hoje.')),
      'Confirmar');
    if (!ok) return;
    try { await confirmOrder(o.id); load(); } catch (e: any) { notify('Não foi possível confirmar', e.message); }
  };

  const reject = async (o: Order) => {
    const ok = await confirmAction(`Recusar o pedido de ${o.teacher}?`,
      o.kind === 'novo'
        ? (o.signup ? 'Os horários voltam a ficar livres e o cadastro continua sem acesso ao sistema.'
          : 'Os horários desse pedido voltam a ficar livres e o cupom, se houver, é devolvido ao professor.')
        : 'A renovação é cancelada e o cupom, se houver, é devolvido ao professor.',
      'Recusar');
    if (!ok) return;
    try { await rejectOrder(o.id); load(); } catch (e: any) { notify('Não foi possível recusar', e.message); }
  };

  // Forma de recebimento escolhida na própria tela (funciona no celular e na web).
  const pay = async (id: string, m: 'pix' | 'machine') => {
    try { await markPaid(id, m); setChoosing(null); load(); }
    catch (e: any) { notify('Não foi possível registrar', e.message); }
  };

  const remove = async (x: Charge) => {
    const ok = await confirmAction('Apagar esta cobrança?',
      `${x.teacher} · ${brl(x.cents)}${x.note ? `\n${x.note}` : ''}\n\nEla some do "A receber". Se for de um horário avulso, a reserva também é apagada.`,
      'Apagar');
    if (!ok) return;
    try { await deleteCharge(x.id); load(); } catch (e: any) { notify('Não foi possível apagar', e.message); }
  };

  const openList = others.filter((x) => x.status !== 'paid');
  const paidList = others.filter((x) => x.status === 'paid');
  const kindText = (o: Order) => o.signup ? 'Novo professor' : o.kind === 'renovacao' ? 'Renovação' : o.kind === 'adicional' ? 'Aula adicional' : 'Novo plano';
  const orderSub = (o: Order) => [
    o.kind === 'novo' && o.slots.length > 0 ? o.slots.map((x) => `${WEEKDAYS[x.weekday].slice(0, 3)} ${x.start}`).join(' · ') : null,
    o.kind === 'renovacao' ? 'Renova por mais 4 semanas' : null,
    o.kind === 'adicional' ? o.note : null,
    o.coupon_code ? `Cupom ${o.coupon_code} (− ${brl(o.discount_cents)})` : null,
    `Pedido em ${when(o.created_at)}`,
  ].filter(Boolean).join(' · ');

  // Extrato: lançamentos do caixa e pagamentos de professores, do mais novo para o mais antigo.
  const statement = [
    ...(cash?.entries ?? []).map((e) => ({
      key: 'l' + e.id, day: e.at.slice(0, 10), title: e.note || KIND[e.kind].text,
      sub: `${new Date(e.at).toLocaleDateString('pt-BR').slice(0, 5)} · ${KIND[e.kind].text}`,
      value: `${KIND[e.kind].sign} ${brl(e.amount_cents)}`, color: e.kind === 'despesa' ? c.bad : c.text, entry: e as LedgerEntry | null,
    })),
    ...paidList.map((x) => ({
      key: 'c' + x.id, day: x.due, title: x.teacher,
      sub: [x.method === 'pix' ? 'Pix' : x.method === 'machine' ? 'Máquina' : 'Pago', x.note, `venc. ${x.due.split('-').reverse().slice(0, 2).join('/')}`].filter(Boolean).join(' · '),
      value: `+ ${brl(x.cents)}`, color: c.ok, entry: null as LedgerEntry | null,
    })),
  ].sort((a, b) => b.day.localeCompare(a.day));

  const pct = cash ? Math.max(Math.min(Math.round((cash.cash_cents / CASH_GOAL_CENTS) * 100), 100), 0) : 0;
  const negative = !!cash && cash.cash_cents < 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: 8, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      {orders.length > 0 ? (
        <Section title={`Aguardando confirmação · ${orders.length}`}>
          {orders.map((o) => (
            <View key={o.id} style={[s.group, s.cardHi, { marginBottom: 12, padding: 18 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Text numberOfLines={1} style={{ fontFamily: f.bold, fontSize: 17, color: c.text, flex: 1 }}>{o.teacher}</Text>
                <Chip text={kindText(o)} tone="violet" />
              </View>
              {o.signup ? <Text style={[s.muted, { marginTop: 2 }]}>{o.email}{o.phone ? ` · ${o.phone}` : ''}</Text> : null}
              <Text style={{ fontFamily: f.title, fontSize: 22, color: c.amber, marginTop: 8 }}>{brl(o.amount_cents)}</Text>
              <Text style={[s.muted, { fontSize: 14, marginTop: 2 }]}>{orderSub(o)}</Text>
              <View style={{ marginHorizontal: -24, marginTop: 6 }}>
                <Button text="Confirmar pagamento" onPress={() => approve(o)} />
              </View>
              <View style={{ alignItems: 'center', marginTop: 6 }}><LinkText text="Recusar pedido" tone="bad" onPress={() => reject(o)} /></View>
            </View>
          ))}
        </Section>
      ) : null}

      {!cash ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : (
        <>
          {/* resumo: o valor, a meta e uma frase só */}
          <View style={[s.group, { padding: 18, marginBottom: 12 }, cash.reached && { borderColor: 'rgba(227,178,107,0.5)' }]}>
            <Text style={label}>{negative ? 'Caixa negativo' : cash.reached ? 'Meta batida' : 'Caixa acumulado'}</Text>
            <Text style={{ fontFamily: f.title, fontSize: 23, color: negative ? c.bad : c.text, marginTop: 4 }}>
              {brl(cash.cash_cents)} <Text style={{ fontSize: 13, color: c.muted }}>de {brl(CASH_GOAL_CENTS)}</Text>
            </Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: c.card2, marginTop: 12, marginBottom: 12, overflow: 'hidden' }}>
              <View style={{ width: `${pct}%`, height: 8, backgroundColor: c.amber }} />
            </View>
            <Text style={[s.muted, { fontSize: 14 }, negative && { color: c.bad }]}>
              {negative ? `Faltam ${brl(-cash.cash_cents)} para o caixa zerar.`
                : cash.reached ? 'As entradas que você lançar agora ficam com você.'
                : `Faltam ${brl(CASH_GOAL_CENTS - cash.cash_cents)} para a meta. Até lá, as entradas vão 100% para o caixa.`}
            </Text>
            {cash.admin_balance_cents !== 0 ? <Text style={[s.body, { fontSize: 15, color: c.amber, marginTop: 8 }]}>Seu saldo para retirar: {brl(cash.admin_balance_cents)}</Text> : null}
            <View style={{ alignSelf: 'flex-start' }}><LinkText text={details ? 'Esconder detalhes' : 'De onde vem'} tone="muted" onPress={() => setDetails(!details)} /></View>
          </View>
          {details ? (
          <Section title="De onde vem o caixa">
            <Group>
              <ListRow title="Professores" right={<Text style={[s.body, { fontSize: 15 }]}>{brl(cash.teachers_cents)}</Text>} />
              <ListRow title="Entradas" right={<Text style={[s.body, { fontSize: 15 }]}>{brl(cash.students_to_cash_cents)}</Text>} />
              <ListRow title="Seu plano" right={<Text style={[s.body, { fontSize: 15 }]}>{brl(cash.plan_deposits_cents)}</Text>} />
              <ListRow title="Despesas" right={<Text style={[s.body, { fontSize: 15, color: c.bad }]}>− {brl(cash.expenses_cents)}</Text>} />
            </Group>
            <Text style={[s.muted, { paddingHorizontal: 28, marginTop: 8, fontSize: 13 }]}>O caixa não zera na virada do mês.</Text>
          </Section>
          ) : null}

          {/* um lançamento por vez, aberto só quando você pede */}
          {!adding ? (
            <View style={{ marginBottom: 24 }}><Button text="Novo lançamento" kind="amber" onPress={() => setAdding(true)} /></View>
          ) : (
          <Section title="Novo lançamento" action="Fechar" onAction={() => setAdding(false)}>
            <TopTabs tabs={['Entrada', 'Despesa', 'Retirada']} active={tab} onChange={setTab} />
            <View style={[s.group, { padding: 18, marginTop: 8 }]}>
              {tab === 0 ? (
                <>
                  <Text style={[s.muted, { fontSize: 14, marginBottom: 14 }]}>
                    {cash.reached ? 'Meta batida: este valor fica com você.' : 'Meta não batida: este valor vai 100% para o caixa.'}
                  </Text>
                  <Field name="Valor (R$)" value={studentValue} onChangeText={setStudentValue} keyboardType="decimal-pad" placeholder="Ex.: 350" />
                  <Field name="Entrada (opcional)" value={studentNote} onChangeText={setStudentNote} autoCapitalize="sentences" placeholder="Ex.: Ensaio, aula da Ana" />
                  <View style={{ marginHorizontal: -24 }}>
                    <Button text="Lançar entrada" kind="amber" disabled={busy || !studentValue}
                      onPress={() => run('aluno', studentValue, studentNote, () => { setStudentValue(''); setStudentNote(''); })} />
                  </View>
                </>
              ) : tab === 1 ? (
                <>
                  <Text style={[s.muted, { fontSize: 14, marginBottom: 14 }]}>O valor sai do caixa. Se passar do que há, ele fica negativo.</Text>
                  <Field name="Despesa" value={expenseNote} onChangeText={setExpenseNote} autoCapitalize="sentences" placeholder="Ex.: Conta de luz" />
                  <Field name="Valor (R$)" value={expenseValue} onChangeText={setExpenseValue} keyboardType="decimal-pad" placeholder="Ex.: 180" />
                  <View style={{ marginHorizontal: -24 }}>
                    <Button text="Lançar despesa" kind="amber" disabled={busy || !expenseValue || !expenseNote.trim()}
                      onPress={() => run('despesa', expenseValue, expenseNote, () => { setExpenseNote(''); setExpenseValue(''); })} />
                  </View>
                </>
              ) : (
                <>
                  <Text style={[s.muted, { fontSize: 14, marginBottom: 14 }]}>Você tem {brl(cash.admin_balance_cents)} para retirar, já descontados plano e retiradas.</Text>
                  <Field name="Valor da retirada (R$)" value={withdraw} onChangeText={setWithdraw} keyboardType="decimal-pad" placeholder="Ex.: 500" />
                  <View style={{ marginHorizontal: -24 }}>
                    <Button text="Registrar retirada" kind="amber" disabled={busy || !withdraw}
                      onPress={() => run('retirada', withdraw, 'Retirada do administrador', () => setWithdraw(''))} />
                  </View>
                </>
              )}
            </View>
          </Section>
          )}

          {/* plano do administrador: só quando há algo a fazer */}
          {cash.my_slots > 0 && cash.plan_due ? (
            <Section title="Seu plano da sala">
              <Group tone="highlight">
                <ListRow title={`Depositar ${brl(cash.my_plan_cents)} no caixa`} tone="amber"
                  sub="O caixa bateu a meta: deposite o seu plano deste ciclo."
                  right={<Text onPress={() => !busy && run('plano', String(cash.my_plan_cents / 100), 'Plano do administrador', () => {})}
                    style={{ fontFamily: f.bold, fontSize: 14, color: c.amber, padding: 6 }}>Depositar</Text>} />
              </Group>
            </Section>
          ) : null}

        </>
      )}

      {openList.length > 0 ? (
        <Section title={`A receber · ${brl(openList.reduce((a, x) => a + x.cents, 0))}`}>
          <Group>
            {openList.map((x) => (
              <View key={x.id} style={{ paddingHorizontal: 18, paddingVertical: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: f.bold, fontSize: 16, color: c.text }}>{x.teacher}</Text>
                    <Text numberOfLines={2} style={[s.muted, { fontSize: 14, lineHeight: 19 }]}>
                      {x.note ? `${x.note} · ` : ''}vence {x.due.split('-').reverse().slice(0, 2).join('/')}{x.status === 'overdue' ? ' · atrasada' : ''}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: f.title, fontSize: 17, color: x.status === 'overdue' ? c.bad : c.text }}>{brl(x.cents)}</Text>
                </View>
                {choosing === x.id ? (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                    {([['pix', 'Pix'], ['machine', 'Máquina']] as const).map(([m, name]) => (
                      <Pressable key={m} onPress={() => pay(x.id, m)} style={{ flex: 1, paddingVertical: 11, alignItems: 'center', borderRadius: 12, backgroundColor: c.violet }}>
                        <Text style={{ fontFamily: f.bold, color: c.text }}>{name}</Text>
                      </Pressable>
                    ))}
                    <Pressable onPress={() => setChoosing(null)} style={{ flex: 1, paddingVertical: 11, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: c.line }}>
                      <Text style={{ fontFamily: f.regular, color: c.muted }}>Voltar</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
                    <LinkText text="Recebi" onPress={() => setChoosing(x.id)} />
                    <LinkText text="Apagar" tone="bad" onPress={() => remove(x)} />
                  </View>
                )}
              </View>
            ))}
          </Group>
        </Section>
      ) : null}

      {statement.length > 0 ? (
        <Section title="Extrato" action={statement.length > 6 ? (all ? 'Ver menos' : 'Ver tudo') : undefined} onAction={() => setAll(!all)}>
          <Group>
            {(all ? statement : statement.slice(0, 6)).map((m) => (
              <ListRow key={m.key} title={m.title} sub={m.sub}
                right={<View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontFamily: f.title, fontSize: 15, color: m.color }}>{m.value}</Text>
                  {m.entry ? <LinkText text="Excluir" tone="muted" onPress={() => removeEntry(m.entry!)} /> : null}
                </View>} />
            ))}
          </Group>
        </Section>
      ) : null}

      <Section title="Mais do dinheiro">
        <Group>
          <ListRow title="Cupons de desconto" right={<Chevron />} onPress={() => router.push('/cupons')} />
          <ListRow title="Relatório mensal em PDF" right={<Chevron />} onPress={() => router.push('/relatorio-mensal')} />
        </Group>
      </Section>
    </ScrollView>
  );
}
