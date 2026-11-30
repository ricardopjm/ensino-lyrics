import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { CASH_GOAL_CENTS } from './config';
import { CashSummary, brl, getCashSummary } from './lib/data';
import { c, f, label } from './theme';
import { Card, Seal, s } from './ui';

// Resumo do caixa na tela inicial; toque para abrir a tela completa.
export default function CaixaMini() {
  const router = useRouter();
  const [cash, setCash] = useState<CashSummary | null>(null);
  useFocusEffect(useCallback(() => { getCashSummary().then(setCash).catch(() => {}); }, []));
  if (!cash) return null;
  const pct = Math.max(Math.min(Math.round((cash.cash_cents / CASH_GOAL_CENTS) * 100), 100), 0);
  const negative = cash.cash_cents < 0;
  return (
    <Card tone={cash.reached ? 'amber' : 'highlight'} onPress={() => router.push('/caixa')}>
      <Seal text={negative ? 'Caixa negativo' : cash.reached ? 'Meta do caixa batida' : 'Caixa da sala'} />
      <Text style={{ fontFamily: f.title, fontSize: 24, color: negative ? c.bad : c.text, marginTop: 12 }}>
        {brl(cash.cash_cents)} <Text style={{ fontSize: 14, color: c.muted }}>DE {brl(CASH_GOAL_CENTS)}</Text>
      </Text>
      <View style={{ height: 12, borderRadius: 6, backgroundColor: c.card2, marginVertical: 12, overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: 12, backgroundColor: c.amber }} />
      </View>
      <Text style={s.muted}>
        Seu saldo para retirar: {brl(cash.admin_balance_cents)}{cash.plan_due ? ' · plano a depositar' : ''}. Toque para lançar alunos, despesas e retiradas.
      </Text>
      <Text style={[label, { marginTop: 8, color: c.amber }]}>Abrir caixa →</Text>
    </Card>
  );
}
