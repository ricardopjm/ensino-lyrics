import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { c, f, label, lCurve } from './theme';

export function LogoL({ size = 28, color = c.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size * 0.887} height={size} viewBox="0 0 645 727">
      <Path fill={color} d="M18 0H195A18 18 0 0 1 213 18V498A16 16 0 0 0 229 514H416A16 16 0 0 1 432 530V711A16 16 0 0 1 416 727H272C130 727 0 560 0 463V18A18 18 0 0 1 18 0Z" />
      <Rect x="432" y="295" width="213" height="219" rx="16" fill={color} />
    </Svg>
  );
}

// Ícones simples (traço fino) da barra de baixo e dos botões. Herdam a cor que for passada.
export type IconName = 'agenda' | 'pessoas' | 'dinheiro' | 'mais' | 'alunos' | 'plus';
export function Icon({ name, size = 24, color = c.text }: { name: IconName; size?: number; color?: string }) {
  const p = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'agenda' ? <>
        <Rect x="3.5" y="5" width="17" height="15.5" rx="3.5" {...p} />
        <Line x1="3.5" y1="10" x2="20.5" y2="10" {...p} />
        <Line x1="8" y1="3" x2="8" y2="6.6" {...p} />
        <Line x1="16" y1="3" x2="16" y2="6.6" {...p} />
      </> : null}
      {name === 'pessoas' || name === 'alunos' ? <>
        <Circle cx="9" cy="8.2" r="3.2" {...p} />
        <Path d="M3.2 19.8c0-3.2 2.6-5.4 5.8-5.4s5.8 2.2 5.8 5.4" {...p} />
        <Circle cx="17" cy="9.2" r="2.4" {...p} />
        <Path d="M17 14.3c2.3.2 3.9 1.8 3.9 4.2" {...p} />
      </> : null}
      {name === 'dinheiro' ? <>
        <Circle cx="12" cy="12" r="8.6" {...p} />
        <Path d="M14.6 9.4c-.4-.9-1.4-1.5-2.6-1.5-1.4 0-2.5.8-2.5 1.9 0 2.7 5.1 1.4 5.1 4.1 0 1.1-1.1 1.9-2.6 1.9-1.2 0-2.2-.5-2.7-1.5" {...p} />
        <Line x1="12" y1="6" x2="12" y2="7.9" {...p} />
        <Line x1="12" y1="16.2" x2="12" y2="18" {...p} />
      </> : null}
      {name === 'mais' ? <>
        <Circle cx="5.5" cy="12" r="1.7" fill={color} />
        <Circle cx="12" cy="12" r="1.7" fill={color} />
        <Circle cx="18.5" cy="12" r="1.7" fill={color} />
      </> : null}
      {name === 'plus' ? <>
        <Line x1="12" y1="5" x2="12" y2="19" {...p} />
        <Line x1="5" y1="12" x2="19" y2="12" {...p} />
      </> : null}
    </Svg>
  );
}

// Botão redondo-flutuante com texto, fixo acima da barra de baixo (ação principal da tela).
export function Fab({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={[{ position: 'absolute', right: 20, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 8, height: 52, paddingHorizontal: 20,
        backgroundColor: c.amber, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 }, lCurve(18, 30)]}>
      <Icon name="plus" size={20} color={c.onAmber} />
      <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.onAmber }}>{text}</Text>
    </Pressable>
  );
}

// Aviso de uma linha só, no lugar de parágrafos: bolinha colorida + frase curta.
export function Pill({ text, tone = 'muted' }: { text: string; tone?: 'muted' | 'warn' | 'ok' }) {
  const col = tone === 'warn' ? c.warn : tone === 'ok' ? c.ok : c.muted;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 24, marginBottom: 14 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col }} />
      <Text style={{ fontFamily: f.regular, fontSize: 14, color: col }}>{text}</Text>
    </View>
  );
}

// Título da tela: frase curta, palavra-chave em âmbar.
export function Header({ eyebrow, title, em, right }: { eyebrow: string; title: string; em?: string; right?: React.ReactNode }) {
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={label}>{eyebrow}</Text> : null}
        <Text style={s.title}>
          {title}{em ? ' ' : ''}{em ? <Text style={s.titleEm}>{em}</Text> : null}
        </Text>
      </View>
      {right}
    </View>
  );
}

// Cabeçalho das telas de detalhe (fora do menu): "← Voltar" e o título, sempre no mesmo lugar.
export function DetailHeader({ title, em, back }: { title: string; em?: string; back?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: 24, paddingTop: insets.top + 16, paddingBottom: 18 }}>
      <Text onPress={back ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={{ fontFamily: f.bold, fontSize: 15, color: c.amber, paddingVertical: 6, marginBottom: 6, alignSelf: 'flex-start' }}>← Voltar</Text>
      <Text style={s.title}>{title}{em ? ' ' : ''}{em ? <Text style={s.titleEm}>{em}</Text> : null}</Text>
    </View>
  );
}

// Abas no topo da tela (por exemplo: Agenda | Reservar). Com mais de 3 abas, ficam compactas e rolam de lado.
export function TopTabs({ tabs, active, onChange }: { tabs: string[]; active: number; onChange: (i: number) => void }) {
  const many = tabs.length > 3;
  const items = tabs.map((t, i) => (
    <Pressable key={t} onPress={() => onChange(i)}
      style={[{ flex: many ? undefined : 1, minHeight: 40, paddingHorizontal: many ? 16 : 8, alignItems: 'center', justifyContent: 'center',
                borderWidth: 1, borderColor: i === active ? c.amber : c.line, backgroundColor: i === active ? c.amberSoft : 'transparent' }, lCurve(12, 20)]}>
      <Text style={{ fontFamily: f.bold, fontSize: 14, color: i === active ? c.amber : c.muted }}>{t}</Text>
    </Pressable>
  ));
  return many ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8 }}>{items}</ScrollView>
  ) : (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8 }}>{items}</View>
  );
}

// Seção: título pequeno e, se quiser, uma ação em texto à direita ("Ver tudo"). Agrupa o conteúdo que vem abaixo.
export function Section({ title, action, onAction, children }:
  { title: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, marginBottom: 10 }}>
        <Text style={{ fontFamily: f.bold, fontSize: 15, color: c.text }}>{title}</Text>
        {action ? <Text onPress={onAction} style={{ fontFamily: f.bold, fontSize: 14, color: c.amber, paddingVertical: 4 }}>{action}</Text> : null}
      </View>
      {children}
    </View>
  );
}

// Grupo: um único cartão com várias linhas separadas por um fio. Troca a pilha de cartões soltos.
export function Group({ children, tone }: { children: React.ReactNode; tone?: 'highlight' | 'amber' }) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[s.group, tone === 'highlight' && s.cardHi, tone === 'amber' && s.cardAmber]}>
      {rows.map((r, i) => (
        <View key={i} style={i > 0 ? { borderTopWidth: 1, borderTopColor: c.line } : undefined}>{r}</View>
      ))}
    </View>
  );
}

// Linha de uma lista: título, apoio em uma linha e algo à direita (valor, selo ou link). Toque abre o detalhe.
export function ListRow({ title, sub, right, onPress, tone }:
  { title: string; sub?: string; right?: React.ReactNode; onPress?: () => void; tone?: 'amber' | 'bad' | 'ok' }) {
  const Comp: any = onPress ? Pressable : View;
  const col = tone === 'amber' ? c.amber : tone === 'bad' ? c.bad : tone === 'ok' ? c.ok : c.text;
  return (
    <Comp onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14, minHeight: 56 }}>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: f.bold, fontSize: 16, color: col }}>{title}</Text>
        {sub ? <Text numberOfLines={2} style={[s.muted, { fontSize: 14, lineHeight: 19, marginTop: 1 }]}>{sub}</Text> : null}
      </View>
      {right}
    </Comp>
  );
}

// Bolinha de aviso com a quantidade. Sem novidade, não aparece.
export function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: c.amber, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: f.bold, fontSize: 12, color: c.onAmber }}>{n > 99 ? '99+' : n}</Text>
    </View>
  );
}

export const Chevron = () => <Text style={{ color: c.muted, fontSize: 24, lineHeight: 26 }}>›</Text>;

// Ação secundária em texto (no lugar de botão largo).
export function LinkText({ text, onPress, tone = 'amber' }: { text: string; onPress: () => void; tone?: 'amber' | 'bad' | 'muted' }) {
  return (
    <Text onPress={onPress} style={{ fontFamily: f.bold, fontSize: 14, paddingVertical: 8, paddingHorizontal: 4,
      color: tone === 'bad' ? c.bad : tone === 'muted' ? c.muted : c.amber }}>{text}</Text>
  );
}

// Faixa de números: 2 a 4 indicadores lado a lado num só cartão.
export function StatStrip({ items }: { items: { label: string; value: string; amber?: boolean; onPress?: () => void }[] }) {
  return (
    <View style={[s.group, { flexDirection: 'row' }]}>
      {items.map((it, i) => {
        const Comp: any = it.onPress ? Pressable : View;
        return (
          <Comp key={it.label} onPress={it.onPress}
            style={{ flex: 1, paddingVertical: 16, paddingHorizontal: 14, borderLeftWidth: i > 0 ? 1 : 0, borderLeftColor: c.line }}>
            <Text numberOfLines={1} style={[label, { fontSize: 12 }]}>{it.label}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: f.title, fontSize: 19, marginTop: 4, color: it.amber ? c.amber : c.text }}>{it.value}</Text>
          </Comp>
        );
      })}
    </View>
  );
}

export function Card({ children, onPress, tone }: { children: React.ReactNode; onPress?: () => void; tone?: 'highlight' | 'amber' }) {
  const Comp: any = onPress ? Pressable : View;
  return (
    <Comp onPress={onPress}
      style={[s.card, tone === 'highlight' && s.cardHi, tone === 'amber' && s.cardAmber]}>
      {children}
    </Comp>
  );
}

export function Button({ text, onPress, kind = 'solid', disabled }:
  { text: string; onPress: () => void; kind?: 'solid' | 'line' | 'amber'; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={[s.btn, kind === 'line' && s.btnLine, kind === 'amber' && s.btnAmber, disabled && { opacity: 0.45 }]}>
      <Text style={[s.btnText, kind === 'line' && { color: c.text }, kind === 'amber' && { color: c.onAmber }]}>{text}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { name: string }) {
  const { name, ...rest } = props;
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={[label, { marginBottom: 6 }]}>{name}</Text>
      <TextInput placeholderTextColor="#6F6082" autoCapitalize="none" {...rest} style={[s.input, rest.style]} />
    </View>
  );
}

export function Chip({ text, tone = 'violet' }: { text: string; tone?: 'violet' | 'ok' | 'warn' | 'bad' }) {
  const col = tone === 'violet' ? c.neon : c[tone];
  return (
    <View style={[s.chip, { borderColor: col }]}>
      <Text style={[s.chipText, { color: col }]}>{text}</Text>
    </View>
  );
}

// Botão-pílula de escolha (dias, professores, tipo de reserva...). Selecionado = âmbar suave, sem bloco pesado.
export function Choice({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[{
      minHeight: 42, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1,
      borderColor: on ? c.amber : c.line, backgroundColor: on ? c.amberSoft : 'transparent' }, lCurve(12, 20)]}>
      <Text style={{ fontFamily: f.bold, fontSize: 14, color: on ? c.amber : c.text }}>{text}</Text>
    </Pressable>
  );
}

// Selo discreto de status: texto âmbar sobre fundo suave.
export function Seal({ text }: { text: string }) {
  return (
    <View style={[{ backgroundColor: c.amberSoft, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' }, lCurve(8, 14)]}>
      <Text style={{ fontFamily: f.bold, fontSize: 12, color: c.amber }}>{text}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
  title: { fontFamily: f.title, fontSize: 24, color: c.text, marginTop: 6, lineHeight: 32, letterSpacing: -0.3 },
  titleEm: { color: c.amber },
  card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.line, padding: 18, marginHorizontal: 24, marginBottom: 12,
    borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomRightRadius: 18, borderBottomLeftRadius: 34 },
  group: { backgroundColor: c.card, borderWidth: 1, borderColor: c.line, marginHorizontal: 24, overflow: 'hidden',
    borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomRightRadius: 18, borderBottomLeftRadius: 34 },
  cardHi: { borderColor: c.neonSoft, backgroundColor: c.card2 },
  cardAmber: { borderColor: 'rgba(227,178,107,0.5)' },
  btn: { backgroundColor: c.violet, paddingVertical: 14, minHeight: 52, alignItems: 'center', justifyContent: 'center',
    marginHorizontal: 24, marginTop: 8, borderTopLeftRadius: 14, borderTopRightRadius: 14, borderBottomRightRadius: 14, borderBottomLeftRadius: 26 },
  btnLine: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  btnAmber: { backgroundColor: c.amber },
  btnText: { fontFamily: f.bold, color: c.text, fontSize: 15, letterSpacing: 0.2 },
  input: { fontFamily: f.regular, fontSize: 16, color: c.text, backgroundColor: c.card2, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, minHeight: 50, borderWidth: 1, borderColor: c.line },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  chipText: { fontFamily: f.bold, fontSize: 12 },
  body: { fontFamily: f.regular, fontSize: 16, color: c.text, lineHeight: 24 },
  muted: { fontFamily: f.regular, fontSize: 14, color: c.muted, lineHeight: 21 },
});
