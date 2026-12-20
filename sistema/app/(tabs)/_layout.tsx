import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { listLeads, listOrders } from '../../src/lib/data';
import { c, f, lCurve } from '../../src/theme';
import { Badge, Icon, IconName, LogoL } from '../../src/ui';

// Menu da Lyrics: poucas telas, sempre todas visíveis. No celular é uma barra embaixo (ícone + nome); em tela larga, uma barra lateral.
// Cupons e relatório ficam em Dinheiro; vitrine, dados da sala e sair ficam em Mais.
function Menu({ state, descriptors, emitter, navigateToTab, wide }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // Avisos nas abas, para quem está em outra tela: pedidos a confirmar (Financeiro) e interessados novos (Agenda).
  const [news, setNews] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!user) return;
    const load = () => {
      listLeads(user).then((l) => setNews((x) => ({ ...x, index: l.filter((y) => y.status === 'novo').length }))).catch(() => {});
      if (user.role === 'admin') listOrders().then((o) => setNews((x) => ({ ...x, financeiro: o.length }))).catch(() => {});
    };
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [user, state.index]);
  if (!user) return null;   // sem o perfil ainda: não mostra o menu (evita piscar as abas erradas)
  const current = state.routes[state.index];

  const item = (r: any) => {
    const focused = current.key === r.key;
    const go = () => {
      const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
      if (!focused && !e.defaultPrevented) navigateToTab(r.key);
    };
    return { key: r.key, focused, title: descriptors[r.key].options.title ?? r.name, go, news: focused ? 0 : news[r.name] ?? 0 };
  };
  const items = state.routes.filter((r: any) => descriptors[r.key].options.href !== null).map((r: any) => ({ ...item(r), name: r.name }));
  const ICON: Record<string, IconName> = { index: 'agenda', pessoas: 'pessoas', financeiro: 'dinheiro', alunos: 'alunos', mais: 'mais' };

  if (wide) {
    return (
      <View style={{ width: 220, backgroundColor: c.bgDeep, paddingTop: insets.top + 28, paddingHorizontal: 18, borderRightWidth: 1, borderRightColor: c.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 32, paddingHorizontal: 6 }}>
          <LogoL size={34} />
          <Text style={{ fontFamily: f.title, fontSize: 16, color: c.text }}>Lyrics</Text>
        </View>
        {items.map((it: any) => (
          <Pressable key={it.key} onPress={it.go} accessibilityRole="button"
            style={[{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, marginBottom: 6, borderWidth: 1,
              borderColor: it.focused ? c.amber : 'transparent', backgroundColor: it.focused ? c.amberSoft : 'transparent' }, lCurve(10, 18)]}>
            <Icon name={ICON[it.name] ?? 'mais'} size={22} color={it.focused ? c.amber : c.muted} />
            <Text style={{ fontFamily: f.bold, fontSize: 15, color: it.focused ? c.amber : c.muted, flex: 1 }}>{it.title}</Text>
            <Badge n={it.news} />
          </Pressable>
        ))}
      </View>
    );
  }

  // Celular: barra embaixo, ao alcance do polegar. Ícone + nome, a aba aberta em âmbar.
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.bgDeep, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 8 }}>
      {items.map((it: any) => (
        <Pressable key={it.key} onPress={it.go} accessibilityRole="button" accessibilityLabel={it.title} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
          <View style={[{ width: 56, height: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: it.focused ? c.amberSoft : 'transparent' }, lCurve(15, 15)]}>
            <Icon name={ICON[it.name] ?? 'mais'} size={22} color={it.focused ? c.amber : c.muted} />
            {it.news ? <View style={{ position: 'absolute', top: -2, right: 2 }}><Badge n={it.news} /></View> : null}
          </View>
          <Text style={{ fontFamily: f.bold, fontSize: 12, color: it.focused ? c.amber : c.muted }}>{it.title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function TabsLayout() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 900;
  const admin = user?.role === 'admin';
  // Enquanto o usuário ainda carrega (link direto, ex.: /pessoas), nenhuma aba é escondida: se escondesse, o roteador
  // não consegue abrir a rota pedida e joga para o Início. Depois que o perfil chega, cada papel vê só as suas abas.
  const known = !!user;
  const hideForTeacher = known && !admin ? null : undefined;
  const hideForAdmin = known && admin ? null : undefined;
  return (
    <Tabs
      tabBar={(p) => <Menu {...p} wide={wide} />}
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: c.bg, paddingTop: wide ? 0 : insets.top + 6 },
      }}>
      {/* Administrador: Agenda, Pessoas, Dinheiro e Mais. Professor: Agenda, Alunos e Mais.
          As outras telas abrem por dentro destas. href null tira a aba da barra, a rota continua existindo. */}
      <Tabs.Screen name="index" options={{ title: 'Agenda' }} />
      <Tabs.Screen name="pessoas" options={{ title: 'Pessoas', href: hideForTeacher }} />
      <Tabs.Screen name="financeiro" options={{ title: 'Dinheiro', href: hideForTeacher }} />
      <Tabs.Screen name="alunos" options={{ title: 'Alunos', href: hideForAdmin }} />
      <Tabs.Screen name="mais" options={{ title: 'Mais' }} />
      <Tabs.Screen name="horarios" options={{ href: null }} />
      <Tabs.Screen name="professores" options={{ href: null }} />
    </Tabs>
  );
}
