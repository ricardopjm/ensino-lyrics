import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { OPEN_WEEKDAYS, PLAN_WEEKS, PRICE_ROWS, addDaysISO, fmtBR, hoursFor, isClosed, newSlotsCents, pricePerSlot, todayISO } from './config';
import { useAuth } from './lib/auth';
import { useLive } from './live';
import {
  Availability, BookResult, BookingQuote, Teacher, WEEKDAYS, bookAvulso, bookSlots, brl, getAvailability,
  getBookingQuote, getTakenOn, listSlots, listTeachers,
} from './lib/data';
import { notify } from './notify';
import { c, f, label, lCurve } from './theme';
import { Button, Card, Choice, Field, Header, s } from './ui';
import { buildOrderMessage, openWhatsApp } from './whatsapp';

const key = (room: string, weekday: number, start: string) => `${room}|${weekday}|${start}`;

// Próximos dias em que a sala abre (para escolher a data de um horário avulso).
const nextDays = (n: number) => {
  const out: string[] = [];
  for (let i = 0; out.length < n && i < 60; i++) {
    const iso = addDaysISO(todayISO(), i);
    if (OPEN_WEEKDAYS.includes(new Date(iso + 'T12:00:00').getDay()) && !isClosed(iso)) out.push(iso);
  }
  return out;
};

export default function Horarios({ hideHeader }: { hideHeader?: boolean } = {}) {
  const { user } = useAuth();
  const router = useRouter();
  const [av, setAv] = useState<Availability | null>(null);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [day, setDay] = useState(OPEN_WEEKDAYS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<BookResult | null>(null);
  const [doneMsg, setDoneMsg] = useState('');
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  // Para quem o administrador reserva: 'admin' = administração (sem custo) ou o id de um professor.
  const [target, setTarget] = useState<string | null>(null);
  const [manual, setManual] = useState(''); // valor manual (R$), opcional
  const [note, setNote] = useState('');       // descrição da cobrança, opcional
  // Cupom de desconto (opcional, só professor): código digitado, cotação aplicada e erro do cupom.
  const [couponInput, setCouponInput] = useState('');
  const [couponQuote, setCouponQuote] = useState<BookingQuote | null>(null);
  const [couponError, setCouponError] = useState('');
  const [showPrices, setShowPrices] = useState(false);
  const [orderText, setOrderText] = useState(''); // pedido enviado pelo WhatsApp (professor)

  // Administrador: reservar uma AULA (plano de 4 semanas) ou um HORÁRIO AVULSO (um dia só, ex.: ensaio).
  const [mode, setMode] = useState<'aula' | 'avulso'>('aula');
  const [avDate, setAvDate] = useState(nextDays(1)[0]);
  const [avTaken, setAvTaken] = useState<string[]>([]);
  const [avPicked, setAvPicked] = useState<Set<string>>(new Set());
  const [avWho, setAvWho] = useState('');
  const [avNote, setAvNote] = useState('');
  const [avValue, setAvValue] = useState('');
  // Avulso para um professor: a cobrança sai sozinha, 25% (1/4) do valor do horário dele, por hora.
  const [avTeacher, setAvTeacher] = useState<string | null>(null);
  const [slotCount, setSlotCount] = useState<Record<string, number>>({}); // horários fixos ativos de cada professor

  const isAdmin = user?.role === 'admin';
  const internal = isAdmin && target === 'admin';
  const teacher = isAdmin && !internal ? teachers.find((t) => t.id === target) : undefined;
  const ownerId = internal ? user?.id : teacher?.id; // de quem são os horários mostrados como "seus"
  const avulso = isAdmin && mode === 'avulso';
  const avTeacherObj = teachers.find((t) => t.id === avTeacher);
  const avUnit = avTeacherObj ? Math.round(pricePerSlot(Math.max(slotCount[avTeacherObj.id] ?? 0, 1)) / 4) : 0;

  const load = useCallback(async () => {
    try {
      setAv(await getAvailability());
      if (user?.role === 'admin') setTeachers(await listTeachers());
      if (user) {
        // Professor vê os próprios horários; admin vê os do professor escolhido.
        const all = await listSlots(user);
        if (user.role === 'admin') {
          const cnt: Record<string, number> = {};
          for (const x of all) cnt[x.teacherId] = (cnt[x.teacherId] ?? 0) + 1;
          setSlotCount(cnt);
        }
        const m = all.filter((x) => user.role === 'teacher' || x.teacherId === ownerId);
        setMine(new Set(m.map((x) => key(x.roomId, x.weekday, x.start))));
      }
    } catch (e: any) { setError(e.message ?? 'Não foi possível carregar os horários.'); }
  }, [user, ownerId]);
  useLive(load, 10000); // a grade se atualiza sozinha quando outra conta reserva ou move

  const loadAvulso = useCallback(async () => {
    try { setAvTaken(await getTakenOn(avDate)); } catch (e: any) { setError(e.message); }
  }, [avDate]);
  useEffect(() => { if (avulso) loadAvulso(); }, [avulso, loadAvulso]);

  const taken = useMemo(
    () => new Set((av?.taken ?? []).map((t) => key(t.room_id, t.weekday, t.start))), [av]);

  // Ocupado por datas (aulas remarcadas ou avulsos): "só dd/mm" se for uma; "até dd/mm" se forem várias. Fixo não tem data.
  const takenOnly = useMemo(() => {
    const fixed = new Set((av?.taken ?? []).filter((t) => !t.date).map((t) => key(t.room_id, t.weekday, t.start)));
    const dates = new Map<string, string[]>();
    for (const t of av?.taken ?? []) {
      const k = key(t.room_id, t.weekday, t.start);
      if (t.date && !fixed.has(k)) dates.set(k, [...(dates.get(k) ?? []), t.date]);
    }
    return new Map([...dates].map(([k, d]) => [k, `${d.length > 1 ? 'até' : 'só'} ${fmtBR(d.sort()[d.length - 1]).slice(0, 5)}`]));
  }, [av]);

  const total = mine.size + picked.size; // quantidade de horários semanais dele
  const newCost = newSlotsCents(total, picked.size);   // só os horários novos, nas posições seguintes

  const toggle = (k: string) => {
    if (isAdmin && !target) { setError('Escolha para quem é a reserva antes de selecionar os horários.'); return; }
    setDone(null); setDoneMsg(''); setOrderText(''); setError('');
    setPicked((p) => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n; });
  };

  const isTeacher = user?.role === 'teacher';

  const applyCoupon = async (code = couponInput) => {
    if (!user || !code.trim()) return;
    try {
      setCouponQuote(await getBookingQuote(user, picked.size, code)); setCouponError('');
    } catch (e: any) { setCouponQuote(null); setCouponError(e.message); }
  };
  const removeCoupon = () => { setCouponQuote(null); setCouponInput(''); setCouponError(''); };

  // Mudou a seleção com um cupom aplicado: recalcula o desconto; sem horários, limpa.
  useEffect(() => {
    if (!couponQuote) return;
    if (picked.size === 0) { removeCoupon(); return; }
    applyCoupon(couponQuote.coupon_code ?? couponInput);
  }, [picked.size]); // eslint-disable-line react-hooks/exhaustive-deps

  const parseMoney = (txt: string) => {
    if (txt.trim() === '') return null;
    const n = Math.round(parseFloat(txt.replace(',', '.')) * 100);
    return !Number.isFinite(n) || n < 0 ? NaN : n;
  };

  const confirmAvulso = async () => {
    if (!user) return;
    const amountCents = parseMoney(avValue);
    if (Number.isNaN(amountCents)) { setError('Valor inválido. Use, por exemplo, 60 ou 60,50.'); return; }
    setBusy(true); setError('');
    try {
      const starts = [...avPicked].sort();
      const res = await bookAvulso(user, { date: avDate, starts, who: avWho, note: avNote, amountCents, teacher: avTeacherObj ?? null });
      setDone(null);
      setDoneMsg(`Horário avulso reservado para ${fmtBR(avDate)} (${starts.join(', ')}).${res.charged_cents > 0 ? ` Cobrança registrada: ${brl(res.charged_cents)}.` : ' Sem cobrança.'} Nenhum plano de ${PLAN_WEEKS} semanas foi criado.`);
      setAvPicked(new Set()); setAvWho(''); setAvNote(''); setAvValue(''); setAvTeacher(null);
      await loadAvulso();
    } catch (e: any) {
      setError(e.message ?? 'Não foi possível reservar.');
      await loadAvulso(); setAvPicked(new Set());
    }
    setBusy(false);
  };

  const confirm = async () => {
    if (!user) {
      // Visitante: cria a conta (inativa até o pagamento) e fecha o primeiro plano.
      const chosen = [...picked].map((k) => {
        const [room_id, weekday, start] = k.split('|');
        return { room_id, weekday: Number(weekday), start };
      });
      router.push({ pathname: '/cadastro', params: { picks: JSON.stringify(chosen) } });
      return;
    }
    setBusy(true); setError('');
    try {
      const picks = [...picked].map((k) => {
        const [room_id, weekday, start] = k.split('|');
        return { room_id, weekday: Number(weekday), start };
      });
      const amountCents = parseMoney(manual);
      if (Number.isNaN(amountCents)) {
        setError('Valor manual inválido. Use, por exemplo, 150 ou 150,50.'); setBusy(false); return;
      }
      const res = await bookSlots(user, picks, isAdmin ? { internal, teacher, amountCents, note } : { coupon: couponQuote?.coupon_code ?? undefined });
      setDone(res); setDoneMsg('');
      setManual(''); setNote(''); removeCoupon();
      // Professor: monta o pedido e abre o WhatsApp da Lyrics. O Pix é combinado por lá.
      if (!isAdmin) {
        const text = buildOrderMessage({
          name: user.name, kind: 'novo',
          slots: picks.map((p) => `${WEEKDAYS[p.weekday]} ${p.start}`), count: picks.length,
          perSlotCents: res.per_slot_cents, subtotalCents: res.charged_cents + (res.discount_cents ?? 0),
          discountCents: res.discount_cents ?? 0, couponCode: res.coupon_code, totalCents: res.charged_cents,
        });
        setOrderText(text);
        try { await openWhatsApp(text); } catch (e: any) { notify('WhatsApp', e.message); }
      }
      setPicked(new Set());
      await load();
    } catch (e: any) {
      setError(e.message ?? 'Não foi possível fechar os horários.');
      await load();
      setPicked(new Set());
    }
    setBusy(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom: 24, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
        {hideHeader ? null : <Header eyebrow="" title="Horários" em="disponíveis." />}

        {/* tabela de preços: uma linha; toque para ver as faixas */}
        {!avulso ? (
          <Pressable onPress={() => setShowPrices(!showPrices)}
            style={[{ marginHorizontal: 24, marginBottom: 18, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, paddingVertical: 14, paddingHorizontal: 18 }, lCurve(16, 30)]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[s.body, { fontSize: 15, flex: 1 }]}>
                {PLAN_WEEKS} semanas por horário · de <Text style={{ color: c.amber, fontFamily: f.bold }}>{brl(PRICE_ROWS[0].cents)}</Text> a <Text style={{ color: c.amber, fontFamily: f.bold }}>{brl(PRICE_ROWS[PRICE_ROWS.length - 1].cents)}</Text>, quanto mais horários, mais barato
              </Text>
              <Text style={{ fontFamily: f.bold, fontSize: 14, color: c.amber }}>{showPrices ? 'Fechar' : 'Ver valores'}</Text>
            </View>
            {showPrices ? (
              <View style={{ marginTop: 10 }}>
                {PRICE_ROWS.map((t) => (
                  <View key={t.text} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                    <Text style={s.muted}>{t.text}</Text>
                    <Text style={[s.body, { color: c.amber, fontFamily: f.bold, fontSize: 15 }]}>{brl(t.cents)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Pressable>
        ) : null}

        {/* administrador: tipo de reserva */}
        {isAdmin ? (
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 24, marginBottom: 18, flexWrap: 'wrap' }}>
            <Choice text={`Plano de ${PLAN_WEEKS} semanas`} on={mode === 'aula'}
              onPress={() => { setMode('aula'); setError(''); setDoneMsg(''); }} />
            <Choice text="Avulso · 1 dia" on={mode === 'avulso'}
              onPress={() => { setMode('avulso'); setError(''); setDone(null); setDoneMsg(''); }} />
          </View>
        ) : null}

        {/* ---------- HORÁRIO AVULSO ---------- */}
        {avulso ? (
          <>
            <Text style={[label, { paddingHorizontal: 24, marginBottom: 10 }]}>Data</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, gap: 10, marginBottom: 18 }}>
              {nextDays(21).map((iso) => (
                <Choice key={iso} on={avDate === iso}
                  text={`${WEEKDAYS[new Date(iso + 'T12:00:00').getDay()].slice(0, 3)} ${iso.slice(8)}/${iso.slice(5, 7)}`}
                  onPress={() => { setAvDate(iso); setAvPicked(new Set()); setDoneMsg(''); setError(''); }} />
              ))}
            </ScrollView>
            <Text style={[label, { paddingHorizontal: 24, marginBottom: 10 }]}>Horários livres em {fmtBR(avDate)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 24, marginBottom: 18 }}>
              {hoursFor(new Date(avDate + 'T12:00:00').getDay()).map((h) => {
                const isTaken = avTaken.includes(h);
                const on = avPicked.has(h);
                return (
                  <Pressable key={h} disabled={isTaken}
                    onPress={() => { setDoneMsg(''); setAvPicked((p) => { const n = new Set(p); n.has(h) ? n.delete(h) : n.add(h); return n; }); }}
                    style={[slot.base, isTaken && slot.taken, on && slot.picked]}>
                    <Text style={[slot.text, isTaken && slot.takenText, on && { color: c.amber }]}>{h}</Text>
                  </Pressable>
                );
              })}
            </View>
            {avPicked.size > 0 ? (
              <View style={{ paddingHorizontal: 24 }}>
                <Text style={[label, { marginBottom: 8 }]}>Para um professor? (opcional)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, marginBottom: 8 }}>
                  <Choice text="Sem professor" on={avTeacher === null} onPress={() => setAvTeacher(null)} />
                  {teachers.map((t) => <Choice key={t.id} text={t.name} on={avTeacher === t.id} onPress={() => setAvTeacher(t.id)} />)}
                </ScrollView>
                {avTeacherObj ? (
                  <Text style={[s.muted, { marginBottom: 12, fontSize: 14 }]}>
                    Cobrança automática: {brl(avUnit)} por hora (25% de {brl(pricePerSlot(Math.max(slotCount[avTeacherObj.id] ?? 0, 1)))}, o valor do horário de {avTeacherObj.name.split(' ')[0]} com {Math.max(slotCount[avTeacherObj.id] ?? 0, 1)} {Math.max(slotCount[avTeacherObj.id] ?? 0, 1) === 1 ? 'horário' : 'horários'} fixos).
                    {avPicked.size > 0 ? ` Total: ${brl(avUnit * avPicked.size)}.` : ''} Digite um valor abaixo só se quiser outro.
                  </Text>
                ) : null}
                <Field name={avTeacherObj ? 'Quem vai usar a sala (opcional)' : 'Quem vai usar a sala'} value={avWho} onChangeText={setAvWho} autoCapitalize="words"
                  placeholder={avTeacherObj ? avTeacherObj.name : 'Ex.: Banda Exemplo'} />
                <Field name="Observação (opcional)" value={avNote} onChangeText={setAvNote} autoCapitalize="sentences" placeholder="Ex.: Ensaio" />
                <Field name="Valor total (R$), opcional" value={avValue} onChangeText={setAvValue} keyboardType="decimal-pad" placeholder={avTeacherObj ? 'Vazio = automático · 0 = não cobrar' : 'Vazio = sem cobrança'} />
              </View>
            ) : null}
          </>
        ) : (
          <>
            {/* administrador: para quem é a reserva */}
            {isAdmin ? (
              <View style={{ marginBottom: 18 }}>
                <Text style={[label, { paddingHorizontal: 24, marginBottom: 10 }]}>Reservar para</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 24, gap: 10 }}>
                  {[{ id: 'admin', name: 'Eu (administração)' }, ...teachers].map((t) => (
                    <Choice key={t.id} text={t.name} on={target === t.id}
                      onPress={() => { setTarget(t.id); setPicked(new Set()); setDone(null); setError(''); setManual(''); setNote(''); }} />
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {/* dias */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 24, gap: 10, marginBottom: 18 }}>
              {OPEN_WEEKDAYS.map((d) => <Choice key={d} text={WEEKDAYS[d].slice(0, 3)} on={day === d} onPress={() => setDay(d)} />)}
            </ScrollView>

            {!av && !error ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando horários…</Text> : null}

            {/* a Lyrics tem uma sala só: sem escolha de sala */}
            {(av?.rooms ?? []).slice(0, 1).map((r) => (
              <View key={r.id} style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 24 }}>
                  {hoursFor(day).map((h) => {
                    const k = key(r.id, day, h);
                    const isMine = mine.has(k);
                    const isTaken = taken.has(k) || isMine;
                    const isPicked = picked.has(k);
                    return (
                      <Pressable key={h} disabled={isTaken} onPress={() => toggle(k)}
                        style={[slot.base, isTaken && slot.taken, isPicked && slot.picked]}>
                        <Text style={[slot.text, isTaken && slot.takenText, isPicked && { color: c.amber }]}>
                          {h}
                        </Text>
                        {takenOnly.has(k) ? <Text style={[slot.takenText, { fontSize: 11 }]}>{takenOnly.get(k)}</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingHorizontal: 24, marginTop: 6 }}>
              <Legend color="transparent" border={c.line} text="Livre" />
              <Legend color={c.amber} border={c.amber} text="Selecionado" />
              <Legend color="#C62828" border="#C62828" text="Ocupado" />
            </View>
          </>
        )}
      </ScrollView>

      {/* resumo e cobrança */}
      <View style={{ borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.bgDeep, paddingTop: 14, paddingBottom: 14, maxHeight: '55%' }}>
        <ScrollView keyboardShouldPersistTaps="handled">
          {doneMsg ? <Text style={[s.body, { paddingHorizontal: 24, marginBottom: 6, color: c.ok }]}>{doneMsg}</Text> : null}
          {done ? (
            <Text style={[s.body, { paddingHorizontal: 24, marginBottom: 6, color: c.ok }]}>
              {done.internal
                ? (done.charged_cents > 0 ? `Horários reservados para você. Cobrança registrada: ${brl(done.charged_cents)}.` : 'Horários reservados para você, sem cobrança.')
                : `Horários fechados${teacher ? ` para ${teacher.name}` : ''}. ${isAdmin ? 'Total' : 'Agora você tem'} ${done.count} por semana. Horários novos: ${brl(done.total_cents)} por ${PLAN_WEEKS} semanas.${done.charged_cents > 0 ? ` Cobrança gerada: ${brl(done.charged_cents)}${done.coupon_code ? ` (cupom ${done.coupon_code}, − ${brl(done.discount_cents ?? 0)})` : ''}.` : ' Nenhuma cobrança gerada.'} ${isAdmin ? `As ${PLAN_WEEKS} semanas destes horários já estão valendo.` : `As ${PLAN_WEEKS} semanas destes horários começam a contar quando a Lyrics confirmar o pagamento.`}`}
            </Text>
          ) : null}
          {done && orderText ? (
            <Button text="Enviar pedido pelo WhatsApp" kind="line"
              onPress={() => openWhatsApp(orderText).catch((e) => notify('WhatsApp', e.message))} />
          ) : null}
          {error ? <Text style={[s.body, { paddingHorizontal: 24, color: c.bad }]}>{error}</Text> : null}

          {avulso ? (
            <Text style={[s.body, { paddingHorizontal: 24, marginBottom: 4 }]}>
              {avPicked.size > 0
                ? `${avPicked.size} ${avPicked.size === 1 ? 'horário' : 'horários'} em ${fmtBR(avDate)} · reserva avulsa, sem plano`
                : 'Toque nos horários livres para reservar só esse dia.'}
            </Text>
          ) : isAdmin && !target ? (
            <Text style={[s.muted, { paddingHorizontal: 24 }]}>Escolha para quem é a reserva.</Text>
          ) : internal ? (
            <Text style={[s.body, { paddingHorizontal: 24, marginBottom: 4 }]}>
              {picked.size > 0 ? `${picked.size} ${picked.size === 1 ? 'horário' : 'horários'} seus · sem custo, salvo valor preenchido` : 'Toque nos horários livres para reservar.'}
            </Text>
          ) : picked.size > 0 ? (
            <View style={{ paddingHorizontal: 24, marginBottom: 4 }}>
              <Text style={s.body}>
                {total} {total === 1 ? 'horário' : 'horários'} por semana{mine.size ? ` (${mine.size} ${isAdmin ? 'já reservados' : 'já seus'} + ${picked.size} novos)` : ''} · {PLAN_WEEKS} semanas
              </Text>
              {mine.size > 0 ? (
                <Text style={[s.muted, { fontSize: 15 }]}>
                  Você paga só os {picked.size === 1 ? 'novo horário' : `${picked.size} novos horários`}. Cada horário tem a sua própria contagem de {PLAN_WEEKS} semanas.
                </Text>
              ) : null}
              <Text style={{ fontFamily: f.title, fontSize: 18, color: c.text, lineHeight: 28 }}>
                {picked.size === 1 ? 'NOVO HORÁRIO' : `${picked.size} NOVOS HORÁRIOS`} · <Text style={{ color: c.amber }}>{brl(newCost)} / {PLAN_WEEKS} SEM.</Text>
              </Text>
              {couponQuote ? (
                <Text style={[s.body, { color: c.ok, marginTop: 2 }]}>
                  Cupom {couponQuote.coupon_code}: − {brl(couponQuote.discount_cents)} · a pagar agora {brl(couponQuote.pay_cents)}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text style={[s.muted, { paddingHorizontal: 24 }]}>Toque nos horários livres para simular o valor.</Text>
          )}

          {!avulso && isAdmin && (teacher || internal) && picked.size > 0 ? (
            <View style={{ paddingHorizontal: 24, marginTop: 8 }}>
              <Field name={internal ? 'Custo destes horários (R$), opcional' : 'Valor manual desta cobrança (R$)'} value={manual} onChangeText={setManual}
                keyboardType="decimal-pad"
                placeholder={internal ? 'Vazio = sem custo' : 'Vazio = automático · 0 = não cobrar'} />
              <Field name="Descrição (opcional)" value={note} onChangeText={setNote} autoCapitalize="sentences"
                placeholder="Ex.: Evento, aula particular" />
            </View>
          ) : null}
          {!avulso && isTeacher && picked.size > 0 ? (
            <View style={{ paddingHorizontal: 24, marginTop: 8 }}>
              {couponQuote ? (
                <Pressable onPress={removeCoupon}><Text style={[label, { color: c.amber }]}>Remover cupom</Text></Pressable>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TextInput value={couponInput} onChangeText={(v) => { setCouponInput(v.toUpperCase()); setCouponError(''); }}
                    placeholder="Cupom (opcional)" placeholderTextColor="#7F6C96" autoCapitalize="characters" autoCorrect={false}
                    style={[s.input, { flex: 1 }]} />
                  <Pressable onPress={() => applyCoupon()} disabled={!couponInput.trim()} style={{ opacity: couponInput.trim() ? 1 : 0.4, padding: 10 }}>
                    <Text style={[label, { color: c.amber }]}>Aplicar</Text>
                  </Pressable>
                </View>
              )}
              {couponError ? <Text style={[s.body, { color: c.bad, fontSize: 15, marginTop: 4 }]}>{couponError}</Text> : null}
            </View>
          ) : null}

          {avulso ? (
            avPicked.size > 0 ? <Button text={busy ? 'Reservando…' : 'Reservar horário avulso'} kind="amber" onPress={confirmAvulso} disabled={busy || (!avWho.trim() && !avTeacherObj)} /> : null
          ) : picked.size > 0 ? (
            <Button
              kind="amber"
              text={!user ? 'Criar conta e fechar plano' : busy ? 'Fechando…' : isAdmin ? `Reservar · plano de ${PLAN_WEEKS} semanas` : 'Fechar e enviar pelo WhatsApp'}
              onPress={confirm} disabled={busy} />
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

function Legend({ color, border, text }: { color: string; border: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: color, borderWidth: 2, borderColor: border }} />
      <Text style={[s.muted, { fontSize: 14 }]}>{text}</Text>
    </View>
  );
}

const slot = {
  base: { borderWidth: 1, borderColor: c.line, paddingVertical: 11, width: 84, alignItems: 'center', backgroundColor: 'transparent',
    borderTopLeftRadius: 10, borderTopRightRadius: 10, borderBottomRightRadius: 10, borderBottomLeftRadius: 18 },
  text: { fontFamily: f.regular, fontSize: 15, color: c.text },
  taken: { backgroundColor: '#C62828', borderColor: '#C62828' },
  takenText: { fontFamily: f.regular, color: '#FFFFFF' },
  picked: { backgroundColor: c.amberSoft, borderColor: c.amber },
} as const;
