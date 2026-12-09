import { Redirect } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import Horarios from '../src/Horarios';
import { useAuth } from '../src/lib/auth';
import { c } from '../src/theme';
import { DetailHeader } from '../src/ui';

// Administrador reserva um horário (plano de 4 semanas ou avulso).
export default function Reservar() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (user?.role !== 'admin') return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <DetailHeader title="Reservar" em="horário." />
      <Horarios hideHeader />
    </View>
  );
}
