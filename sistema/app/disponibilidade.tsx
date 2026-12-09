import React from 'react';
import { View } from 'react-native';
import Horarios from '../src/Horarios';
import { c } from '../src/theme';
import { DetailHeader } from '../src/ui';

// Pública: o professor consulta os horários livres antes mesmo de ter login.
export default function Disponibilidade() {
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <DetailHeader title="Horários" em="disponíveis." />
      <Horarios hideHeader />
    </View>
  );
}
