import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { addDaysISO, hoursFor, isClosed, todayISO } from './config';
import { Slot, WEEKDAYS, getTakenOn } from './lib/data';
import { confirmAction, notify } from './notify';
import { label } from './theme';
import { Button, Choice, s } from './ui';

// Escolha do novo dia da semana e/ou hora do horário fixo. O servidor confere de novo se está livre.
export default function FixedPicker({ slot, onConfirm }: { slot: Slot; onConfirm: (weekday: number, start: string) => Promise<void> }) {
  const [weekday, setWeekday] = useState(slot.weekday);
  const [start, setStart] = useState('');
  const [taken, setTaken] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Ocupação na próxima data desse dia da semana (de amanhã em diante).
  useEffect(() => {
    let date = addDaysISO(todayISO(), 1);
    while (new Date(date + 'T12:00:00').getDay() !== weekday || isClosed(date)) date = addDaysISO(date, 1);
    getTakenOn(date).then(setTaken).catch((e) => notify('Erro', e.message));
  }, [weekday]);

  const free = hoursFor(weekday).filter((h) => !taken.includes(h) && !(weekday === slot.weekday && h === slot.start));
  const next = `${WEEKDAYS[weekday]} ${start}`;

  const confirm = async () => {
    const ok = await confirmAction('Mudar o horário fixo?',
      `${WEEKDAYS[slot.weekday]} ${slot.start} passa a ser ${next}, em todas as semanas daqui para frente.`, 'Mudar');
    if (!ok) return;
    setBusy(true);
    try { await onConfirm(weekday, start); setStart(''); }
    catch (e: any) { notify('Não foi possível mudar', e.message); }
    setBusy(false);
  };

  return (
    <View>
      <Text style={[label, { marginBottom: 8 }]}>Dia da semana</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {[1, 2, 3, 4, 5, 6].map((d) => (
          <Choice key={d} text={WEEKDAYS[d].slice(0, 3)} on={weekday === d} onPress={() => { setWeekday(d); setStart(''); }} />
        ))}
      </View>
      <Text style={[label, { marginBottom: 8 }]}>Horário livre</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {free.map((h) => <Choice key={h} text={h} on={start === h} onPress={() => setStart(h)} />)}
      </View>
      {free.length === 0 ? <Text style={s.muted}>Nenhum horário livre nesse dia.</Text> : null}
      {start ? <Button text={busy ? 'Mudando…' : `Mudar para ${next}`} kind="amber" onPress={confirm} disabled={busy} /> : null}
    </View>
  );
}
