import { Redirect } from 'expo-router';
import React from 'react';

// O caixa agora fica na tela Financeiro.
export default function Caixa() { return <Redirect href="/financeiro" />; }
