import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { c, f, label, lCurve } from './theme';

export function LogoL({ size = 28, color = c.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size * 0.887} height={size} viewBox="0 0 645 727">
      <Path fill={color} d="M18 0H195A18 18 0 0 1 213 18V498A16 16 0 0 0 229 514H416A16 16 0 0 1 432 530V711A16 16 0 0 1 416 727H272C130 727 0 560 0 463V18A18 18 0 0 1 18 0Z" />
      <Rect x="432" y="295" width="213" height="219" rx="16" fill={color} />
    </Svg>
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

// Abas no topo da tela (por exemplo: Agenda | Reservar).
export function TopTabs({ tabs, active, onChange }: { tabs: string[]; active: number; onChange: (i: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8 }}>
      {tabs.map((t, i) => (
        <Pressable key={t} onPress={() => onChange(i)}
          style={[{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                    borderColor: i === active ? c.amber : c.line, backgroundColor: i === active ? c.amberSoft : 'transparent' }, lCurve(12, 20)]}>
          <Text style={{ fontFamily: f.bold, fontSize: 14, color: i === active ? c.amber : c.muted }}>{t}</Text>
        </Pressable>
      ))}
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
