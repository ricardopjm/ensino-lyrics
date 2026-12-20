import { SpaceGrotesk_400Regular } from '@expo-google-fonts/space-grotesk/400Regular';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { Unbounded_600SemiBold } from '@expo-google-fonts/unbounded/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Banner from '../src/Banner';
import { DEMO } from '../src/lib/supabase';
import { AuthProvider, useAuth } from '../src/lib/auth';
import { c, f } from '../src/theme';

SplashScreen.preventAutoHideAsync();

function Guard() {
  const { user, ready } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const onLogin = segments[0] === 'login';
    const isPublic = segments[0] === 'disponibilidade' || segments[0] === 'cadastro' || segments[0] === 'aulas' || segments[0] === 'assistir'; // grade, cadastro e lista de professores: sem login
    if (!user && !onLogin && !isPublic) router.replace('/login');
    if (user && onLogin) router.replace('/');
  }, [user, ready, segments]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Screen name="professor/novo" options={{ presentation: 'modal' }} />
      <Stack.Screen name="renovar" />
      <Stack.Screen name="cadastro" />
      <Stack.Screen name="aulas" />
      <Stack.Screen name="assistir" />
      <Stack.Screen name="aluno/novo" options={{ presentation: 'modal' }} />
      <Stack.Screen name="aluno/[id]" />
      <Stack.Screen name="cupons" />
      <Stack.Screen name="relatorio-mensal" />
      <Stack.Screen name="caixa" />
      <Stack.Screen name="reservar" />
      <Stack.Screen name="semana" />
      <Stack.Screen name="menu" />
      <Stack.Screen name="interessados" />
      <Stack.Screen name="meus-alunos" />
      <Stack.Screen name="professor/[id]" />
    </Stack>
  );
}

// O banner já ocupa a área do topo (barra de status): as telas abaixo dele não repetem esse espaço.
function NoTopInset({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>{children}</SafeAreaInsetsContext.Provider>;
}

// Etiqueta discreta para deixar claro que é a versão de demonstração (dados fictícios, nada é salvo).
function DemoBadge() {
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  if (!DEMO || segments[0] !== 'login') return null; // só na tela de entrada, para não cobrir o conteúdo
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 10, alignItems: 'center', zIndex: 50 }}>
      <Text style={{ fontFamily: f.bold, fontSize: 10, color: c.onAmber, backgroundColor: c.amber,
        paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, overflow: 'hidden' }}>
        DEMONSTRAÇÃO · DADOS FICTÍCIOS · CUPOM: PROMO10
      </Text>
    </View>
  );
}

export default function Root() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, Unbounded_600SemiBold,
  });
  // Se as fontes demorarem ou falharem, abre o app mesmo assim (com a fonte padrão) em vez de tela branca.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 1500); return () => clearTimeout(t); }, []);
  const ready = fontsLoaded || !!fontError || waited;
  useEffect(() => { if (ready) SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <View style={{ flex: 1, backgroundColor: c.bg }}>
          <Banner />
          <View style={{ flex: 1 }}><NoTopInset><Guard /></NoTopInset></View>
        </View>
        <DemoBadge />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
