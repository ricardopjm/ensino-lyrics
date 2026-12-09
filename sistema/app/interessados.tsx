import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { MAX_SLOT_STUDENTS } from '../src/config';
import { useAuth } from '../src/lib/auth';
import { Lead, LeadStatus, Slot, WEEKDAYS, closeLead, listLeads, listSlots, setLeadStatus } from '../src/lib/data';
import { notify } from '../src/notify';
import { c, f, label, lCurve } from '../src/theme';
import { Button, Chip, Choice, DetailHeader, s } from '../src/ui';
import { openWhatsAppTo } from '../src/whatsapp';

const STATUS: Record<LeadStatus, { text: string; tone: 'violet' | 'ok' | 'warn' | 'bad' }> = {
  novo: { text: 'Novo', tone: 'warn' }, contatado: { text: 'Contatado', tone: 'violet' },
  fechado: { text: 'Fechou aulas', tone: 'ok' }, descartado: { text: 'Descartado', tone: 'bad' },
};

const fmtPhone = (d: string) => {
  const n = d.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : d;
};
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Alunos que pediram aula pela lista pública. Professor vê os dele; administrador vê todos e avisa o professor.
export default function Interessados() {
  const { user } = useAuth();
  const admin = user?.role === 'admin';
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [closing, setClosing] = useState<Lead | null>(null); // pedido que está sendo fechado
  const [freeSlots, setFreeSlots] = useState<Slot[]>([]);
  const [slotId, setSlotId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try { setLeads(await listLeads(user)); } catch (e: any) { setLeads([]); notify('Não foi possível carregar', e.message); }
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const mark = async (l: Lead, st: LeadStatus) => {
    try { await setLeadStatus(l.id, st); await load(); } catch (e: any) { notify('Erro', e.message); }
  };

  const startClose = async (l: Lead) => {
    setClosing(l); setSlotId(null);
    try { setFreeSlots((await listSlots(user!)).filter((x) => x.teacherId === l.teacher_id && (x.students?.length ?? (x.student ? 1 : 0)) < MAX_SLOT_STUDENTS)); } catch { setFreeSlots([]); }
  };
  const confirmClose = async () => {
    if (!closing) return;
    try {
      await closeLead(closing, slotId);
      notify('Aluno cadastrado', `${closing.student_name} agora é aluno ativo na aba Alunos${slotId ? ' e já está no horário escolhido' : ''}.`);
      setClosing(null); await load();
    } catch (e: any) { notify('Não foi possível', e.message); }
  };

  const callStudent = async (l: Lead) => {
    const text = `Olá, ${l.student_name}! Aqui é ${admin && l.teacher_id !== user?.id ? 'da Lyrics' : user?.name}. Vi que você pediu aula${l.instrument ? ` de ${l.instrument}` : ''}. Vamos combinar o melhor horário?`;
    try { await openWhatsAppTo(l.student_whatsapp, text); if (l.status === 'novo') await mark(l, 'contatado'); }
    catch (e: any) { notify('WhatsApp', e.message); }
  };

  const warnTeacher = async (l: Lead) => {
    if (!l.teacher_phone) return notify('Sem WhatsApp', 'Este professor não tem WhatsApp cadastrado.');
    const text = `Olá, ${l.teacher_name}! Um aluno se interessou pelas suas aulas${l.instrument ? ` de ${l.instrument}` : ''}: ${l.student_name}, WhatsApp ${fmtPhone(l.student_whatsapp)}.` +
      `${l.message ? ` Recado: "${l.message}".` : ''} Entre em contato com ele para combinar e reserve o horário direto no sistema da Lyrics.`;
    try { await openWhatsAppTo(l.teacher_phone, text); } catch (e: any) { notify('WhatsApp', e.message); }
  };

  const open = (leads ?? []).filter((l) => l.status === 'novo' || l.status === 'contatado');
  const closed = (leads ?? []).filter((l) => l.status === 'fechado' || l.status === 'descartado');

  const Row = ({ l }: { l: Lead }) => (
    <View style={[{ backgroundColor: c.card, borderWidth: 1, borderColor: l.status === 'novo' ? c.amber : c.line, padding: 18, marginHorizontal: 24, marginBottom: 14 }, lCurve(14, 44)]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: f.title, fontSize: 16, color: c.text }}>{l.student_name}</Text>
          <Text style={[s.muted, { marginTop: 2 }]}>{fmtPhone(l.student_whatsapp)} · {fmtWhen(l.created_at)}</Text>
        </View>
        <Chip text={STATUS[l.status].text} tone={STATUS[l.status].tone} />
      </View>
      <Text style={[s.body, { marginTop: 8 }]}>
        {l.instrument ? `Quer aula de ${l.instrument}.` : 'Pediu aula.'}{admin ? ` Professor: ${l.teacher_id === user?.id ? 'você' : l.teacher_name}.` : ''}
      </Text>
      {l.message ? <Text style={[s.muted, { marginTop: 4 }]}>“{l.message}”</Text> : null}
      <View style={{ marginHorizontal: -24, marginTop: 6 }}>
        {l.status === 'novo' || l.status === 'contatado' ? (
          <>
            <Button text="Chamar o aluno no WhatsApp" kind="amber" onPress={() => callStudent(l)} />
            {admin && l.teacher_id !== user?.id ? <Button text="Avisar o professor" kind="line" onPress={() => warnTeacher(l)} /> : null}
            {closing?.id === l.id ? (
              <View style={{ marginHorizontal: 24, marginTop: 10 }}>
                <Text style={[s.body, { marginBottom: 8 }]}>Em qual horário fixo ele vai ter aula?</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {freeSlots.map((x) => (
                    <Choice key={x.id} text={`${WEEKDAYS[x.weekday]} ${x.start}`} on={slotId === x.id} onPress={() => setSlotId(slotId === x.id ? null : x.id)} />
                  ))}
                </View>
                {freeSlots.length === 0 ? <Text style={s.muted}>Nenhum horário com vaga. Ele será cadastrado só como aluno ativo.</Text> : null}
                <View style={{ marginHorizontal: -24 }}>
                  <Button text={slotId ? 'Cadastrar aluno neste horário' : 'Cadastrar como aluno ativo'} kind="amber" onPress={confirmClose} />
                  <Button text="Cancelar" kind="line" onPress={() => setClosing(null)} />
                </View>
              </View>
            ) : (
              <Button text="Aluno fechou aulas" kind="line" onPress={() => startClose(l)} />
            )}
            <Button text="Descartar" kind="line" onPress={() => mark(l, 'descartado')} />
          </>
        ) : (
          <Button text="Reabrir" kind="line" onPress={() => mark(l, 'novo')} />
        )}
      </View>
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={c.amber}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      contentContainerStyle={{ paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <DetailHeader title="Alunos" em="interessados." />
      <Text style={[s.muted, { paddingHorizontal: 24, marginBottom: 18 }]}>
        {admin
          ? 'Pedidos da lista pública. Avise o professor pelo WhatsApp.'
          : 'Alunos que escolheram você. Chame no WhatsApp e combine o horário.'}
      </Text>
      {leads === null ? null : open.length === 0 ? (
        <Text style={[s.body, { paddingHorizontal: 24 }]}>Nenhum pedido em aberto por enquanto.</Text>
      ) : open.map((l) => <Row key={l.id} l={l} />)}
      {closed.length ? <Text style={[label, { paddingHorizontal: 24, marginVertical: 14 }]}>Encerrados</Text> : null}
      {closed.map((l) => <Row key={l.id} l={l} />)}
    </ScrollView>
  );
}
