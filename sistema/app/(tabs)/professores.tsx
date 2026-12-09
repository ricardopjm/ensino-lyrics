import { Redirect } from 'expo-router';
import React from 'react';

// Antiga aba: os professores ficam em Pessoas.
export default function ProfessoresTab() { return <Redirect href="/pessoas" />; }
