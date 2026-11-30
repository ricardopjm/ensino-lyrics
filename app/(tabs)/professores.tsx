import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { fmtBR, todayISO } from '../../src/config';
import { deleteTeacher, listTeachers, Teacher } from '../../src/lib/data';
import { confirmAction, notify } from '../../src/notify';
import { c, f } from '../../src/theme';
import { Button, Card, Chip, Header, s } from '../../src/ui';

export default function Professores() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Teacher[]>([]);

  useFocusEffect(useCallback(() => { listTeachers().then(setList).catch(() => {}); }, []));

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const remove = async (t: Teacher) => {
    const ok = await confirmAction(
      `Excluir ${t.name}?`,
      'Ele perde o acesso ao app, os horários dele voltam a ficar livres e os alunos dele também são excluídos. O histórico financeiro é mantido.',
      'Excluir');
    if (!ok) return;
    try {
      await deleteTeacher(t.id);
      setList((l) => l.filter((x) => x.id !== t.id));
    } catch (e: any) {
      notify('Não foi possível excluir', e.message ?? 'Tente novamente.');
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 8, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <Header eyebrow="Somente administradores" title="Seus" em="professores." />
      {list.map((t) => (
        <Card key={t.id}>
          <Text style={[s.body, { fontSize: 18 }]}>{t.name}</Text>
          <Text style={s.muted}>{t.email}</Text>
          {t.phone ? <Text style={s.muted}>{t.phone}</Text> : null}
          <View style={{ marginTop: 10 }}>
            {t.plan_until
              ? <Chip text={t.plan_until < todayISO() ? `PLANO ENCERRADO EM ${fmtBR(t.plan_until)}` : `PLANO DE 4 SEMANAS ATÉ ${fmtBR(t.plan_until)}`}
                  tone={t.plan_until < todayISO() ? 'bad' : 'ok'} />
              : <Chip text="Sem plano contratado" tone="warn" />}
          </View>
          <Text onPress={() => remove(t)}
            style={{ fontFamily: f.regular, color: c.bad, fontSize: 15, marginTop: 12 }}>
            Excluir professor
          </Text>
        </Card>
      ))}
      <Button text="Cadastrar novo professor" onPress={() => router.push('/professor/novo')} />
    </ScrollView>
  );
}
