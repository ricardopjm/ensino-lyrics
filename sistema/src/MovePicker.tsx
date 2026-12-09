import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { MOVE_MIN_HOURS, addDaysISO, fmtBR, hoursFor, isClosed, shortNotice, todayISO } from './config';
import { WEEKDAYS, getTakenOn } from './lib/data';
import { confirmAction, notify } from './notify';
import { label } from './theme';
import { Button, Choice, s } from './ui';

// Escolha da nova data e do novo horário livre para mover uma aula (horário fixo) ou uma reserva avulsa.
// Só o administrador usa. O prazo de 24 h é a regra dos professores: aqui só avisa. `limit` = última data permitida.
export default function MovePicker({ fromDate, fromStart, limit, title, detail, onConfirm }: {
  fromDate: string; fromStart: string; limit: string;
  title: string;            // ex.: "Mover esta aula?"
  detail: string;           // frase explicando o que muda, mostrada na confirmação
  onConfirm: (toDate: string, toStart: string) => Promise<void>;
}) {
  const [toDate, setToDate] = useState(fromDate < todayISO() ? todayISO() : fromDate);
  const [toTaken, setToTaken] = useState<string[]>([]);
  const [toStart, setToStart] = useState('');
  const [busy, setBusy] = useState(false);

  // Horários ocupados na nova data (já considera aulas movidas, avulsos e horários fixos).
  useEffect(() => {
    getTakenOn(toDate).then(setToTaken).catch((e) => notify('Erro', e.message));
  }, [toDate]);

  const days: string[] = [];
  for (let i = 0; i <= 60; i++) {
    const iso = addDaysISO(todayISO(), i);
    if (iso > limit) break;
    if (new Date(iso + 'T12:00:00').getDay() !== 0 && !isClosed(iso)) days.push(iso);
  }

  const free = isClosed(toDate) ? [] : hoursFor(new Date(toDate + 'T12:00:00').getDay()).filter((h) =>
    !toTaken.includes(h)
    && new Date(`${toDate}T${h}:00`).getTime() > Date.now()
    && !(toDate === fromDate && h === fromStart));

  const confirm = async () => {
    if (!toStart) return;
    const ok = await confirmAction(
      title,
      `${fmtBR(fromDate)} às ${fromStart} vai para ${fmtBR(toDate)} às ${toStart}. ${detail}`
        + (shortNotice(fromDate, fromStart) ? `\n\nAtenção: faltam menos de ${MOVE_MIN_HOURS} horas, fora do prazo combinado com os professores.` : ''),
      'Mover');
    if (!ok) return;
    setBusy(true);
    try { await onConfirm(toDate, toStart); }
    catch (e: any) { notify('Não foi possível mover', e.message); }
    setBusy(false);
  };

  return (
    <View style={{ marginTop: 12 }}>
      <Text style={[label, { marginBottom: 8 }]}>Nova data · até {fmtBR(limit).slice(0, 5)}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
        {days.map((iso) => (
          <Choice key={iso} on={toDate === iso}
            text={`${WEEKDAYS[new Date(iso + 'T12:00:00').getDay()].slice(0, 3)} ${iso.slice(8)}/${iso.slice(5, 7)}`}
            onPress={() => { setToDate(iso); setToStart(''); }} />
        ))}
      </ScrollView>
      <Text style={[label, { marginBottom: 8 }]}>Horário livre</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {free.map((h) => <Choice key={h} text={h} on={toStart === h} onPress={() => setToStart(h)} />)}
      </View>
      {free.length === 0 ? <Text style={s.muted}>Nenhum horário livre nesse dia.</Text> : null}
      {toStart ? <Button text={busy ? 'Movendo…' : `Mover para ${fmtBR(toDate).slice(0, 5)} às ${toStart}`} kind="amber" onPress={confirm} disabled={busy} /> : null}
    </View>
  );
}
