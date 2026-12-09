import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ReportRow, WEEKDAYS, getWeeklyReport } from './lib/data';
import { c, f, label } from './theme';
import { Chevron, Chip, Group, Header, ListRow, Section, StatStrip, s } from './ui';

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (d: Date) => { const m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); m.setHours(12, 0, 0, 0); return m; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const short = (d: Date) => `${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Relatório semanal: cada aula prevista da semana e o que foi registrado.
export default function Relatorio({ hideHeader }: { hideHeader?: boolean } = {}) {
  const router = useRouter();
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [error, setError] = useState('');
  const today = iso(new Date());

  useFocusEffect(useCallback(() => {
    setRows(null);
    getWeeklyReport(iso(monday)).then((r) => { setRows(r); setError(''); }).catch((e) => setError(e.message));
  }, [monday]));

  const stats = useMemo(() => {
    const r = rows ?? [];
    const done = r.filter((x) => x.status === 'aula').length;
    const missed = r.filter((x) => x.status === 'falta').length;
    const pending = r.filter((x) => !x.status && x.lesson_date <= today).length; // já passou e ninguém registrou
    const upcoming = r.filter((x) => !x.status && x.lesson_date > today).length;
    const students = new Set(r.filter((x) => x.status === 'aula' && x.student).map((x) => x.student)).size;
    return { total: r.length, done, missed, pending, upcoming, students };
  }, [rows, today]);

  const days = useMemo(() => {
    const m = new Map<string, ReportRow[]>();
    (rows ?? []).forEach((r) => m.set(r.lesson_date, [...(m.get(r.lesson_date) ?? []), r]));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const isThisWeek = iso(monday) === iso(mondayOf(new Date()));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      {hideHeader ? null : <Header eyebrow="" title="Suas" em="aulas." />}

      {/* navegação entre semanas */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, marginBottom: 16 }}>
        <Pressable onPress={() => setMonday(addDays(monday, -7))} hitSlop={12}>
          <Text style={{ fontFamily: f.bold, fontSize: 14, color: c.amber }}>‹ Anterior</Text>
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ fontFamily: f.title, fontSize: 15, color: c.text }}>{short(monday)} a {short(addDays(monday, 6))}</Text>
          {isThisWeek ? <Text style={[label, { fontSize: 12 }]}>Esta semana</Text>
            : <Text onPress={() => setMonday(mondayOf(new Date()))} style={[label, { fontSize: 12, color: c.amber }]}>Voltar para esta semana</Text>}
        </View>
        <Pressable onPress={() => setMonday(addDays(monday, 7))} hitSlop={12}>
          <Text style={{ fontFamily: f.bold, fontSize: 14, color: c.amber }}>Próxima ›</Text>
        </Pressable>
      </View>

      {error ? <Text style={[s.body, { color: c.bad, paddingHorizontal: 24 }]}>{error}</Text> : null}
      {!rows && !error ? <Text style={[s.muted, { paddingHorizontal: 24 }]}>Carregando…</Text> : null}

      {rows ? (
        <>
          <View style={{ marginBottom: 24 }}>
            <StatStrip items={[
              { label: 'Dadas', value: `${stats.done}/${stats.total}`, amber: true },
              { label: 'Faltas', value: String(stats.missed) },
              { label: stats.pending > 0 ? 'Sem registro' : 'Previstas', value: String(stats.pending > 0 ? stats.pending : stats.upcoming) },
            ]} />
            <Text style={[s.muted, { paddingHorizontal: 28, marginTop: 8, fontSize: 13 }]}>{plural(stats.students, 'aluno atendido', 'alunos atendidos')} na semana</Text>
          </View>

          {days.length === 0 ? (
            <Text style={[s.muted, { paddingHorizontal: 24 }]}>Nenhuma aula prevista nesta semana.</Text>
          ) : null}

          {days.map(([date, list]) => {
            const d = new Date(date + 'T12:00:00');
            return (
              <Section key={date} title={`${WEEKDAYS[d.getDay()]} · ${short(d)}`}>
                <Group>
                  {list.map((r) => {
                    const tone = r.status === 'aula' ? 'ok' : r.status === 'falta' ? 'bad' : r.lesson_date <= today ? 'warn' : 'violet';
                    const text = r.status === 'aula' ? 'Dada' : r.status === 'falta' ? 'Falta' : r.lesson_date <= today ? 'Sem registro' : 'Prevista';
                    return (
                      <ListRow key={r.slot_id + r.lesson_date} title={`${r.start} · ${r.student ?? 'Sem aluno'}`} sub={r.note ?? undefined}
                        right={<Chip text={text} tone={tone} />}
                        onPress={() => router.push({ pathname: '/horario/[id]', params: { id: r.slot_id, date: r.lesson_date } })} />
                    );
                  })}
                </Group>
              </Section>
            );
          })}
        </>
      ) : null}
    </ScrollView>
  );
}
