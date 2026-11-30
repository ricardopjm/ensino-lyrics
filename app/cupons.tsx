import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDaysISO, fmtBR, todayISO } from '../src/config';
import { useAuth } from '../src/lib/auth';
import { Coupon, brl, couponState, createCoupon, listCoupons, setCouponActive } from '../src/lib/data';
import { c, f, label } from '../src/theme';
import { Button, Card, Chip, Choice, Field, s } from '../src/ui';

const describe = (k: Coupon) =>
  k.kind === 'percent' ? `${k.value}% de desconto`
  : k.kind === 'fixed' ? `${brl(k.value)} de desconto`
  : `Preço de ${brl(k.value)} por horário, por ${k.cycles ?? 1} ${(k.cycles ?? 1) === 1 ? 'plano' : 'planos'} de 4 semanas (só reduz quem paga mais que isso)`;

// "31/12/2026" -> "2026-12-31" (ou null se inválida)
function parseDate(txt: string): string | null {
  const m = txt.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(iso + 'T12:00:00');
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

const STATE_UI = {
  ativo: { text: 'Ativo', tone: 'ok' },
  expirado: { text: 'Inativo · venceu a data', tone: 'bad' },
  esgotado: { text: 'Inativo · usos esgotados', tone: 'bad' },
  desativado: { text: 'Desativado', tone: 'bad' },
} as const;

// Apenas administradores: criar e ativar/desativar cupons de desconto.
// O cupom pode ter DATA LIMITE, NÚMERO MÁXIMO DE USOS, ou os dois: o que acontecer primeiro deixa o cupom inativo.
export default function Cupons() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Coupon[]>([]);
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'percent' | 'fixed' | 'price'>('percent');
  const [cycles, setCycles] = useState('3');
  const [value, setValue] = useState('');
  const [expires, setExpires] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { listCoupons().then(setList).catch((e) => setError(e.message)); }, []);
  useFocusEffect(load);

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const inDays = (n: number) => setExpires(fmtBR(addDaysISO(todayISO(), n)));

  const save = async () => {
    setError('');
    const clean = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{3,20}$/.test(clean)) return setError('O código deve ter de 3 a 20 letras ou números, sem espaços.');
    const num = parseFloat(value.replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) return setError('Informe um valor de desconto maior que zero.');
    let v: number;
    let cyc: number | undefined;
    if (kind === 'price') {
      v = Math.round(num * 100);
      cyc = Number(cycles);
      if (!Number.isInteger(cyc) || cyc < 1 || cyc > 12) return setError('Informe por quantos planos o cupom vale (de 1 a 12).');
    } else if (kind === 'percent') {
      if (!Number.isInteger(num) || num > 100) return setError('A porcentagem deve ser um número inteiro de 1 a 100.');
      v = num;
    } else {
      v = Math.round(num * 100);
    }
    let exp: string | null = null;
    if (expires.trim()) {
      exp = parseDate(expires);
      if (!exp) return setError('Validade inválida. Use o formato 31/12/2026.');
      if (exp < todayISO()) return setError('A validade já passou. Escolha uma data de hoje em diante.');
    }
    let max: number | null = null;
    if (maxUses.trim()) {
      max = Number(maxUses);
      if (!Number.isInteger(max) || max <= 0) return setError('O limite de usos deve ser um número inteiro maior que zero.');
    }
    setBusy(true);
    try {
      await createCoupon({ code: clean, kind, value: v, expires_at: exp, max_uses: max, cycles: cyc });
      setCode(''); setValue(''); setExpires(''); setMaxUses(''); setCycles('3');
      load();
    } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  const toggle = async (k: Coupon) => {
    try { await setCouponActive(k.id, !k.active); load(); } catch (e: any) { setError(e.message); }
  };

  const rule = expires.trim() || maxUses.trim()
    ? `Este cupom vai ficar inativo ${[
        expires.trim() ? `depois de ${expires.trim()}` : '',
        maxUses.trim() ? `quando for usado ${maxUses.trim()} ${maxUses.trim() === '1' ? 'vez' : 'vezes'}` : '',
      ].filter(Boolean).join(' ou ')}${expires.trim() && maxUses.trim() ? ', o que acontecer primeiro' : ''}.`
    : 'Sem data e sem limite: o cupom vale até você desativar.';

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 48, maxWidth: 800, width: '100%', alignSelf: 'center' }}>
      <View style={{ paddingHorizontal: 24, marginBottom: 20 }}>
        <Text onPress={() => router.back()} style={[label, { color: c.amber, marginBottom: 16, fontSize: 15 }]}>← Voltar</Text>
        <Text style={label}>Somente administradores</Text>
        <Text style={{ fontFamily: f.title, fontSize: 24, color: c.text, lineHeight: 32, marginTop: 6 }}>
          Cupons de <Text style={{ color: c.amber }}>desconto.</Text>
        </Text>
      </View>

      <View style={{ paddingHorizontal: 24 }}>
        <Text style={[label, { marginBottom: 12, color: c.amber }]}>Novo cupom</Text>
        <Field name="Código" value={code} onChangeText={(v) => setCode(v.toUpperCase())}
          autoCapitalize="characters" placeholder="Ex.: NATAL10" />
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
          <Choice text="Porcentagem (%)" on={kind === 'percent'} onPress={() => setKind('percent')} />
          <Choice text="Valor em R$" on={kind === 'fixed'} onPress={() => setKind('fixed')} />
          <Choice text="Preço promocional" on={kind === 'price'} onPress={() => setKind('price')} />
        </View>
        <Field name={kind === 'percent' ? 'Desconto (%)' : kind === 'fixed' ? 'Desconto (R$)' : 'Preço por horário (R$)'} value={value}
          onChangeText={setValue} keyboardType="decimal-pad"
          placeholder={kind === 'percent' ? 'Ex.: 10' : kind === 'fixed' ? 'Ex.: 50' : 'Ex.: 120'} />
        {kind === 'price' ? (
          <>
            <Text style={[s.muted, { marginTop: -6, marginBottom: 14 }]}>
              O preço por horário nunca passa desse valor: de 1 a 3 horários (R$ 150) cai para ele, e quem já paga menos (4 a 6 horários, ou mais de 6) continua com a tabela.
            </Text>
            <Field name="Vale por quantos planos de 4 semanas" value={cycles} onChangeText={setCycles} keyboardType="number-pad" placeholder="3" />
            <Text style={[s.muted, { marginTop: -6, marginBottom: 14 }]}>
              Conta o primeiro plano mais as renovações. Com 3, o professor tem o preço no plano de entrada e em mais 2 renovações, sem digitar o cupom de novo. Depois paga o preço da tabela.
            </Text>
          </>
        ) : null}

        <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 20, marginTop: 4 }}>
          <Text style={[label, { marginBottom: 6, color: c.amber }]}>Quando o cupom para de valer</Text>
          <Text style={[s.muted, { marginBottom: 16 }]}>
            Use um ou os dois. O que vencer primeiro desativa o cupom.
          </Text>
          <Field name="Válido até a data (opcional)" value={expires} onChangeText={setExpires}
            keyboardType="numbers-and-punctuation" placeholder="31/12/2026" />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: -6, marginBottom: 18, flexWrap: 'wrap' }}>
            <Choice text="+7 dias" on={false} onPress={() => inDays(7)} />
            <Choice text="+15 dias" on={false} onPress={() => inDays(15)} />
            <Choice text="+30 dias" on={false} onPress={() => inDays(30)} />
            {expires ? <Choice text="Sem data" on={false} onPress={() => setExpires('')} /> : null}
          </View>
          <Field name="Quantas vezes pode ser usado (opcional)" value={maxUses} onChangeText={setMaxUses}
            keyboardType="number-pad" placeholder="Vazio = sem limite" />
        </View>

        <Text style={[s.body, { color: c.amberText, marginBottom: 6 }]}>{rule}</Text>
        {error ? <Text style={[s.body, { color: c.bad, marginBottom: 8 }]}>{error}</Text> : null}
        <Text style={[s.muted, { fontSize: 14 }]}>
          Cada professor usa o cupom uma vez. Quem já entrou mantém o preço nas renovações.
        </Text>
      </View>
      <Button text={busy ? 'Salvando…' : 'Criar cupom'} kind="amber" onPress={save} disabled={busy || !code || !value} />

      <Text style={[label, { paddingHorizontal: 24, marginTop: 36, marginBottom: 14 }]}>Cupons criados</Text>
      {list.length === 0 ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhum cupom ainda.</Text> : null}
      {list.map((k) => {
        const st = couponState(k);
        const ui = STATE_UI[st];
        return (
          <Card key={k.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Text style={{ fontFamily: f.title, fontSize: 22, color: st === 'ativo' ? c.text : c.muted }}>{k.code}</Text>
              <Chip text={ui.text} tone={ui.tone} />
            </View>
            <Text style={[s.body, { marginTop: 6 }]}>{describe(k)}</Text>
            <Text style={s.muted}>
              {k.max_uses ? `${k.uses} de ${k.max_uses} usos` : `${k.uses} ${k.uses === 1 ? 'uso' : 'usos'}, sem limite`}
              {k.expires_at ? ` · ${st === 'expirado' ? 'venceu em' : 'válido até'} ${fmtBR(k.expires_at)}` : ' · sem data limite'}
            </Text>
            {st === 'ativo' || st === 'desativado' ? (
              <Text onPress={() => toggle(k)}
                style={{ fontFamily: f.bold, color: k.active ? c.bad : c.amber, fontSize: 15, marginTop: 14, paddingVertical: 6 }}>
                {k.active ? 'Desativar cupom' : 'Ativar cupom'}
              </Text>
            ) : (
              <Text style={[s.muted, { marginTop: 10, fontSize: 14 }]}>
                Para voltar a usar, crie um novo cupom com nova data ou novo limite.
              </Text>
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}
