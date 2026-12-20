import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { addDaysISO, todayISO } from './config';
import { useLive } from './live';
import { useAuth } from './lib/auth';
import { getWeeklyReport, listLeads, listOrders } from './lib/data';
import { Badge, Chevron, Group, ListRow, Section } from './ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Quadro "Precisa de você" no topo da Agenda do administrador: tudo o que espera uma ação, numa lista só.
// Cada linha leva direto à tela certa. Sem pendência, as linhas ficam discretas (e ainda servem de atalho).
export default function Pendencias() {
  const { user } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState(0);
  const [leads, setLeads] = useState(0);
  const [unlogged, setUnlogged] = useState(0);

  const load = useCallback(() => {
    if (!user) return;
    const today = todayISO();
    const monday = addDaysISO(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7));
    getWeeklyReport(monday).then((r) => setUnlogged(r.filter((x) => !x.status && x.lesson_date <= today).length)).catch(() => {});
    listLeads(user).then((l) => setLeads(l.filter((x) => x.status === 'novo').length)).catch(() => {});
    listOrders().then((o) => setOrders(o.length)).catch(() => {});
  }, [user]);
  useLive(load, 15000);

  const reportDay = new Date().getDate() >= 28;
  const any = orders + leads + unlogged > 0 || reportDay;

  return (
    <Section title={any ? 'Precisa de você' : 'Atalhos'}>
      <Group tone={any ? 'amber' : undefined}>
        {orders > 0 ? <ListRow title={plural(orders, 'pagamento para confirmar', 'pagamentos para confirmar')} tone="amber"
          right={<Chevron />} onPress={() => router.push('/financeiro')} /> : null}
        {reportDay ? <ListRow title="Fechar o mês" tone="amber" right={<Chevron />} onPress={() => router.push('/relatorio-mensal')} /> : null}
        <ListRow title="Interessados" sub={leads ? (leads === 1 ? '1 pedido novo' : `${leads} pedidos novos`) : 'nada novo'}
          right={leads ? <Badge n={leads} /> : <Chevron />} onPress={() => router.push('/interessados')} />
        <ListRow title="Aulas da semana" sub={unlogged ? `${plural(unlogged, 'aula', 'aulas')} sem registro` : 'tudo registrado'}
          right={unlogged ? <Badge n={unlogged} /> : <Chevron />} onPress={() => router.push('/semana')} />
      </Group>
    </Section>
  );
}
