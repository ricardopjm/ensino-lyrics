import { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { c, f, label, lCurve } from '../../src/theme';
import { LogoL } from '../../src/ui';

// Menu da Lyrics: nada de botões lá embaixo. No celular fica numa faixa no TOPO (rola de lado);
// em tela larga (computador/tablet) vira uma barra lateral à esquerda.
function Menu({ state, descriptors, emitter, navigateToTab, wide }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const routes = state.routes.filter((r: any) => descriptors[r.key].options.href !== null);

  const items = routes.map((r: any) => {
    const focused = state.routes[state.index].key === r.key;
    const title = descriptors[r.key].options.title ?? r.name;
    const go = () => {
      const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
      if (!focused && !e.defaultPrevented) navigateToTab(r.key);
    };
    return { key: r.key, focused, title, go };
  });

  if (wide) {
    return (
      <View style={{ width: 250, backgroundColor: c.bgDeep, paddingTop: insets.top + 28, paddingHorizontal: 18, borderRightWidth: 1, borderRightColor: c.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 36, paddingHorizontal: 6 }}>
          <LogoL size={38} />
          <View>
            <Text style={{ fontFamily: f.title, fontSize: 16, color: c.text }}>Lyrics</Text>
            <Text style={[label, { fontSize: 12 }]}>{user?.role === 'admin' ? 'Administração' : 'Professor'}</Text>
          </View>
        </View>
        {items.map((it: any) => (
          <Pressable key={it.key} onPress={it.go}
            style={[{ minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, marginBottom: 6,
              backgroundColor: it.focused ? c.amberSoft : 'transparent' }, lCurve(10, 18)]}>
            <Text style={{ fontFamily: f.bold, fontSize: 15, color: it.focused ? c.amber : c.muted }}>{it.title}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <View style={{ backgroundColor: c.bgDeep, paddingTop: insets.top + 8, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 10, gap: 10 }}>
        <LogoL size={24} />
        <Text style={{ fontFamily: f.title, fontSize: 14, color: c.text, flex: 1 }}>Lyrics</Text>
        <Text style={[label, { fontSize: 12 }]}>{user?.role === 'admin' ? 'Administração' : 'Professor'}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 6 }}>
        {items.map((it: any) => (
          <Pressable key={it.key} onPress={it.go}
            style={[{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1,
              borderColor: it.focused ? c.amber : 'transparent', backgroundColor: it.focused ? c.amberSoft : 'transparent' }, lCurve(10, 16)]}>
            <Text style={{ fontFamily: f.bold, fontSize: 14, color: it.focused ? c.amber : c.muted }}>{it.title}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default function TabsLayout() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const admin = user?.role === 'admin';
  return (
    <Tabs
      tabBar={(p) => <Menu {...p} wide={wide} />}
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'top',
        sceneStyle: { backgroundColor: c.bg },
      }}>
      {/* Professor só enxerga Alunos e Conta; o resto é administrativo (href null remove a aba). */}
      <Tabs.Screen name="index" options={{ title: 'Início' }} />
      <Tabs.Screen name="horarios" options={{ title: 'Horários', href: admin ? undefined : null }} />
      <Tabs.Screen name="alunos" options={{ title: 'Alunos' }} />
      <Tabs.Screen name="interessados" options={{ title: 'Interessados' }} />
      <Tabs.Screen name="professores" options={{ title: 'Professores', href: admin ? undefined : null }} />
      <Tabs.Screen name="financeiro" options={{ title: 'Financeiro', href: admin ? undefined : null }} />
      <Tabs.Screen name="conta" options={{ title: 'Conta' }} />
    </Tabs>
  );
}
