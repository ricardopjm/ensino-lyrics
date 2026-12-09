import React from 'react';
import { View } from 'react-native';
import AlunosList from '../src/AlunosList';
import { c } from '../src/theme';
import { DetailHeader } from '../src/ui';

// Alunos do próprio administrador (quando ele também dá aula).
export default function MeusAlunos() {
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <DetailHeader title="Meus" em="alunos." />
      <AlunosList hideHeader />
    </View>
  );
}
