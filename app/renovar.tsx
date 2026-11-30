import { Redirect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/lib/auth';
import { PlanSlot, Quote, WEEKDAYS, brl, getMyPlan, getRenewalQuote, renewPlan } from '../src/lib/data';
import { addDaysISO, fmtBR, todayISO } from '../src/config';
import { notify } from '../src/notify';
import { buildOrderMessage, openWhatsApp } from '../src/whatsapp';
import { c, f, label } from '../src/theme';
import { Button, Choice, Field, s } from '../src/ui';

const monthName = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  return n.charAt(0).toUpperCase() + n.slice(1);
};

function Row({ left, right, strong, tone }: { left: string; right: string; strong?: boolean; tone?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text style={[s.body, strong && { fontFamily: f.regular }, tone ? { color: tone } : null]}>{left}</Text>
      <Text style={[s.body, strong && { fontFamily: f.regular }, tone ? { color: tone } : null]}>{right}</Text>
    </View>
  );
}

// Resumo do que o professor está comprando, com campo de cupom, antes de confirmar a renovação.
export default function Renovar() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [code, setCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Quote | null>(null);
  const [message, setMessage] = useState('');
  const [planSlots, setPlanSlots] = useState<PlanSlot[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());

  // Cada horário tem o seu vencimento. Já vem marcado o que vence em até 7 dias (ou ainda sem pacote).
  useEffect(() => {
    if (!user) return;
    getMyPlan().then((p) => {
      setPlanSlots(p.slots);
      const soon = addDaysISO(todayISO(), 7);
      setSel(new Set(p.slots.filter((x) => !x.renewal_pending && !x.awaiting_payment && x.paid_until && x.paid_until <= soon).map((x) => x.id)));
    }).catch((e) => setError(e.message));
  }, [user]);

  const load = useCallback(async (withCode?: string) => {
    if (!user) return;
    if (sel.size === 0) { setQuote(null); setError(''); return; }
    try {
      const q = await getRenewalQuote(user, withCode, [...sel]);
      setQuote(q); setError(''); setCouponError('');
      return q;
    } catch (e: any) {
      if (withCode) setCouponError(e.message); else setError(e.message);
    }
  }, [user, sel]);
  useEffect(() => { load(); }, [load]);

  const toggle = (id: string) => { setCode(''); setSel((cur) => { const n = new Set(cur); n.has(id) ? n.delete(id) : n.add(id); return n; }); };

  if (!ready) return null;
  if (user?.role !== 'teacher') return <Redirect href="/" />;

  const apply = async () => {
    if (!code.trim()) return;
    setBusy(true);
    await load(code);
    setBusy(false);
  };

  const removeCoupon = async () => { setCode(''); await load(); };

  const confirm = async () => {
    if (!user || !quote) return;
    setBusy(true); setError('');
    try {
      await renewPlan(user, quote.coupon_code ?? undefined, [...sel]);
      const slots = (planSlots ?? []).filter((x) => sel.has(x.id)).map((x) => `${WEEKDAYS[x.weekday]} ${x.start}`);
      const text = buildOrderMessage({
        name: user.name, kind: 'renovacao', monthLabel: '4 semanas', slots, count: quote.count,
        perSlotCents: quote.per_slot_cents, subtotalCents: quote.subtotal_cents, discountCents: quote.discount_cents,
        couponCode: quote.coupon_code, totalCents: quote.total_cents,
      });
      setMessage(text);
      setDone(quote);
      try { await openWhatsApp(text); } catch (e: any) { notify('WhatsApp', e.message); }
    } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  const month = 'mais 4 semanas';

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={{ paddingHorizontal: 24, marginBottom: 20 }}>
        <Text onPress={() => router.back()} style={[label, { color: c.amber, marginBottom: 12 }]}>← Voltar</Text>
        <Text style={label}>Renovação do plano</Text>
        <Text style={{ fontFamily: f.title, fontSize: 24, color: c.text, lineHeight: 32 }}>
          Resumo <Text style={{ color: c.amber }}>do pedido.</Text>
        </Text>
      </View>

      {done ? (
        <View style={{ marginHorizontal: 24, backgroundColor: c.card2, borderRadius: 14, padding: 20 }}>
          <Text style={{ fontFamily: f.title, fontSize: 17, color: c.text }}>Pedido de renovação enviado.</Text>
          <Text style={[s.body, { marginTop: 8 }]}>
            {done.total_cents === 0
              ? 'Nada a pagar: o cupom cobriu tudo. Envie o pedido para a Lyrics saber.'
              : `Valor final: ${brl(done.total_cents)}. Envie o pedido pelo WhatsApp e a Lyrics responde com o código Pix.`}
          </Text>
          <View style={{ marginHorizontal: -24, marginTop: 8 }}>
            <Button text="Enviar pedido pelo WhatsApp" onPress={() => openWhatsApp(message).catch((e) => notify('WhatsApp', e.message))} />
            <Button text="Voltar ao início" kind="line" onPress={() => router.replace('/')} />
          </View>
        </View>
      ) : (
        <>
          {error ? <Text style={[s.body, { color: c.bad, paddingHorizontal: 24, marginBottom: 12 }]}>{error}</Text> : null}
          {planSlots === null && !error ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : null}

          {planSlots ? (
            <View style={{ paddingHorizontal: 24, marginBottom: 16 }}>
              <Text style={[label, { marginBottom: 6 }]}>Quais horários você quer renovar?</Text>
              <Text style={[s.muted, { marginBottom: 12 }]}>
                Cada horário tem o seu próprio vencimento. A renovação soma mais 4 semanas a partir do fim dele.
              </Text>
              {planSlots.map((x) => {
                const days = x.paid_until ? Math.round((new Date(x.paid_until + 'T12:00:00').getTime() - new Date(todayISO() + 'T12:00:00').getTime()) / 864e5) : null;
                const blocked = x.renewal_pending || x.awaiting_payment;
                return (
                  <View key={x.id} style={{ marginBottom: 10 }}>
                    <Choice text={`${WEEKDAYS[x.weekday]} ${x.start}${x.student ? ` · ${x.student}` : ''}`} on={sel.has(x.id)}
                      onPress={() => { if (!blocked) toggle(x.id); }} />
                    <Text style={[s.muted, { marginTop: 4, marginLeft: 6, fontSize: 15 }, blocked ? { color: c.warn } : null]}>
                      {x.renewal_pending ? 'Renovação já pedida, aguardando pagamento.'
                        : x.awaiting_payment ? 'Aguardando o pagamento da contratação.'
                        : x.paid_until ? `Vence em ${fmtBR(x.paid_until)}${days !== null && days >= 0 ? ` · ${days === 0 ? 'último dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`}` : ''}`
                        : 'Sem vencimento.'}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
          {planSlots && sel.size === 0 && !error ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Marque ao menos um horário para ver o valor.</Text> : null}

          {quote ? (
            <>
              <View style={{ marginHorizontal: 24, borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 16, marginBottom: 16 }}>
                <Text style={[label, { marginBottom: 8 }]}>Renovação · {month}</Text>
                <Row left={`${quote.count} ${quote.count === 1 ? 'horário' : 'horários'} · +4 semanas cada`} right="" />
                {quote.active_count ? <Text style={[s.muted, { marginBottom: 4, fontSize: 15 }]}>Faixa de preço: {quote.active_count} {quote.active_count === 1 ? 'horário ativo' : 'horários ativos'}.</Text> : null}
                <Row left={`${quote.count} × ${brl(quote.per_slot_cents)}`} right={brl(quote.subtotal_cents)} />
                <View style={{ height: 1, backgroundColor: c.line, marginVertical: 6 }} />
                <Row left="Subtotal" right={brl(quote.subtotal_cents)} />
                {quote.coupon_code ? (
                  <View>
                    <Row left={`Cupom ${quote.coupon_code}`} right={`− ${brl(quote.discount_cents)}`} tone={c.ok} />
                    <Pressable onPress={removeCoupon}>
                      <Text style={{ fontFamily: f.regular, fontSize: 14, color: c.muted }}>Remover cupom</Text>
                    </Pressable>
                  </View>
                ) : null}
                <View style={{ height: 1, backgroundColor: c.line, marginVertical: 10 }} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Text style={label}>Total</Text>
                  <Text style={{ fontFamily: f.title, fontSize: 22, color: c.amber }}>{brl(quote.total_cents)}</Text>
                </View>
              </View>

              {!quote.coupon_code ? (
                <View style={{ paddingHorizontal: 24 }}>
                  <Field name="Cupom de desconto" value={code}
                    onChangeText={(v) => { setCode(v.toUpperCase()); setCouponError(''); }}
                    autoCapitalize="characters" placeholder="Digite o código" />
                  {couponError ? <Text style={[s.body, { color: c.bad, marginTop: -8, marginBottom: 8 }]}>{couponError}</Text> : null}
                  <View style={{ marginHorizontal: -24 }}>
                    <Button text="Aplicar cupom" kind="line" onPress={apply} disabled={busy || !code.trim()} />
                  </View>
                </View>
              ) : null}

              <View style={{ marginTop: 12 }}>
                <Button text={busy ? 'Confirmando…' : 'Confirmar e enviar pelo WhatsApp'} onPress={confirm} disabled={busy} />
                <Text style={[s.muted, { textAlign: 'center', marginTop: 8, fontSize: 15, paddingHorizontal: 24 }]}>
                  O Pix é combinado pelo WhatsApp.
                </Text>
              </View>
            </>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
