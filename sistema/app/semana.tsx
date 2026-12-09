import { Redirect } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import Relatorio from '../src/Relatorio';
import { useAuth } from '../src/lib/auth';
import { c } from '../src/theme';
import { DetailHeader } from '../src/ui';

// Aulas da semana: o que foi dado, falta e o que está sem registro.
export default function Semana() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Redirect href="/login" />;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <DetailHeader title="Aulas da" em="semana." />
      <Relatorio hideHeader />
    </View>
  );
}
