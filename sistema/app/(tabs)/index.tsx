import React from 'react';
import { ScrollView } from 'react-native';
import Agenda from '../../src/Agenda';
import ProfessorHome from '../../src/ProfessorHome';
import { useAuth } from '../../src/lib/auth';
import { c } from '../../src/theme';
import { Header } from '../../src/ui';

// Tela inicial: a agenda. O administrador vê a sala; o professor vê os horários dele.
export default function Inicio() {
  const { user, ready } = useAuth();
  if (!ready || !user) return null;
  if (user.role === 'admin') return <Agenda />;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 12, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
      <Header eyebrow={`Olá, ${user.name.split(' ')[0]}`} title="Sua" em="agenda." />
      <ProfessorHome />
    </ScrollView>
  );
}
