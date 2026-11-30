import React, { useState } from 'react';
import { Redirect } from 'expo-router';
import { View } from 'react-native';
import Agenda from '../../src/Agenda';
import Horarios from '../../src/Horarios';
import { useAuth } from '../../src/lib/auth';
import { c } from '../../src/theme';
import { TopTabs } from '../../src/ui';

// Administrativo: a agenda da sala e a grade para reservar (aula de 4 semanas ou horário avulso).
export default function HorariosTab() {
  const { user, ready } = useAuth();
  const [tab, setTab] = useState(0);
  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/alunos" />;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopTabs tabs={['Agenda', 'Reservar']} active={tab} onChange={setTab} />
      {tab === 0 ? <Agenda /> : <Horarios />}
    </View>
  );
}
