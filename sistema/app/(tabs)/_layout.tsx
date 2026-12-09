import { Tabs, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { listLeads, listOrders } from '../../src/lib/data';
import { c, f, lCurve } from '../../src/theme';
import { Badge, LogoL } from '../../src/ui';

// Menu da Lyrics: poucas telas, sempre todas visíveis, sem rolar de lado. Nada de botões lá embaixo.
// O resto (cupons, relatórios, conta...) fica no botão "Menu". Em tela larga vira uma barra lateral.
function Menu({ state, descriptors, emitter, navigateToTab, wide }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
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
  const items = state.routes.filter((r: any) => descriptors[r.key].options.href !== null).map(item);
  // O Menu não é uma aba da barra: abre pela rota.
  const more = { key: 'menu', title: '☰  Menu', focused: false, go: () => router.push('/menu'), news: 0 };

  const tab = (it: any, style: any) => (
    <Pressable key={it.key} onPress={it.go} accessibilityRole="button"
      style={[{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: style.flex ? 'center' : 'flex-start', gap: 6, paddingHorizontal: 8, borderWidth: 1,
        borderColor: it.focused ? c.amber : 'transparent', backgroundColor: it.focused ? c.amberSoft : 'transparent' }, style, lCurve(10, 18)]}>
      <Text style={{ fontFamily: f.bold, fontSize: 15, color: it.focused ? c.amber : c.muted }}>{it.title}</Text>
      <Badge n={it.news} />
    </Pressable>
  );

  if (wide) {
    return (
      <View style={{ width: 220, backgroundColor: c.bgDeep, paddingTop: insets.top + 28, paddingHorizontal: 18, borderRightWidth: 1, borderRightColor: c.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 32, paddingHorizontal: 6 }}>
          <LogoL size={34} />
          <Text style={{ fontFamily: f.title, fontSize: 16, color: c.text }}>Lyrics</Text>
        </View>
        {items.map((it: any) => tab(it, { marginBottom: 6 }))}
        {tab(more, { marginTop: 18 })}
      </View>
    );
  }

  return (
    <View style={{ backgroundColor: c.bgDeep, paddingTop: insets.top + 8, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 6, gap: 10 }}>
        <LogoL size={24} />
        <Text style={{ fontFamily: f.title, fontSize: 14, color: c.text, flex: 1 }}>Lyrics</Text>
        <Pressable onPress={more.go} accessibilityRole="button" hitSlop={10}
          style={[{ paddingVertical: 7, paddingHorizontal: 14, borderWidth: 1, borderColor: c.amber, backgroundColor: c.amberSoft }, lCurve(10, 16)]}>
          <Text style={{ fontFamily: f.bold, fontSize: 14, color: c.amber }}>{more.title}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingBottom: 10 }}>
        {items.map((it: any) => tab(it, { flex: 1 }))}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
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
        tabBarPosition: wide ? 'left' : 'top',
        sceneStyle: { backgroundColor: c.bg },
      }}>
      {/* Administrador: Agenda, Pessoas e Financeiro. Professor: Agenda e Alunos.
          O resto abre pelo botão Menu (telas fora das abas). href null tira a aba da barra, a rota continua existindo. */}
      <Tabs.Screen name="index" options={{ title: 'Agenda' }} />
      <Tabs.Screen name="pessoas" options={{ title: 'Pessoas', href: hideForTeacher }} />
      <Tabs.Screen name="financeiro" options={{ title: 'Financeiro', href: hideForTeacher }} />
      <Tabs.Screen name="alunos" options={{ title: 'Alunos', href: hideForAdmin }} />
      <Tabs.Screen name="horarios" options={{ href: null }} />
      <Tabs.Screen name="professores" options={{ href: null }} />
    </Tabs>
  );
}
