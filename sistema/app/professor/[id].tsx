import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { fmtBR } from '../../src/config';
import { useAuth } from '../../src/lib/auth';
import { Slot, Teacher, WEEKDAYS, deleteTeacher, listSlots, listTeachers } from '../../src/lib/data';
import { confirmAction, notify } from '../../src/notify';
import { c } from '../../src/theme';
import { Chevron, DetailHeader, Group, LinkText, ListRow, Section, s } from '../../src/ui';
import { openWhatsAppTo } from '../../src/whatsapp';

// Perfil do professor (só administrador): contato, horários com os alunos e exclusão.
export default function Professor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, ready } = useAuth();
  const router = useRouter();
  const [teacher, setTeacher] = useState<Teacher | null | undefined>(undefined);
  const [slots, setSlots] = useState<Slot[]>([]);

  useFocusEffect(useCallback(() => {
    if (user?.role !== 'admin') return;
    listTeachers().then((l) => setTeacher(l.find((t) => t.id === id) ?? null)).catch((e) => notify('Professor', e.message));
    listSlots(user).then((l) => setSlots(l.filter((x) => x.teacherId === id))).catch(() => {});
  }, [user, id]));

  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/pessoas'));

  const remove = async (t: Teacher) => {
    const ok = await confirmAction(`Excluir ${t.name}?`,
      'Ele perde o acesso ao app, os horários dele voltam a ficar livres e os alunos dele também são excluídos. O histórico financeiro é mantido.',
      'Excluir');
    if (!ok) return;
    try { await deleteTeacher(t.id); back(); } catch (e: any) { notify('Não foi possível excluir', e.message ?? 'Tente novamente.'); }
  };

  const call = async (t: Teacher) => {
    try { await openWhatsAppTo(t.phone, `Olá, ${t.name.split(' ')[0]}! Aqui é da Lyrics.`); }
    catch (e: any) { notify('WhatsApp', e.message); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <DetailHeader title={teacher?.name ?? 'Professor'} back={back} />
      {teacher === undefined ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : null}
      {teacher === null ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Professor não encontrado.</Text> : null}
      {teacher ? (
        <>
          <View style={{ marginBottom: 24 }}>
            <Group>
              {teacher.phone ? <ListRow title="Chamar no WhatsApp" sub={teacher.phone} right={<Chevron />} onPress={() => call(teacher)} /> : null}
              <ListRow title="E-mail" sub={teacher.email} />
              <ListRow title="Plano" sub={teacher.plan_until ? `Até ${fmtBR(teacher.plan_until)}` : 'Sem plano ativo'} />
            </Group>
          </View>
          <Section title="Horários e alunos">
            <Group>
              {slots.length === 0 ? <ListRow title="Nenhum horário fixo" /> : slots.map((x) => (
                <ListRow key={x.id} title={`${WEEKDAYS[x.weekday]} ${x.start}`}
                  sub={[x.student || 'Sem aluno', x.paidUntil ? `até ${fmtBR(x.paidUntil).slice(0, 5)}` : ''].filter(Boolean).join(' · ')}
                  right={<Chevron />} onPress={() => router.push(`/horario/${x.id}`)} />
              ))}
            </Group>
          </Section>
          <View style={{ alignItems: 'center' }}><LinkText text="Excluir professor" tone="bad" onPress={() => remove(teacher)} /></View>
        </>
      ) : null}
    </ScrollView>
  );
}
