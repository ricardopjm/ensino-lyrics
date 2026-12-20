import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STUDIO } from './config';
import { c, f } from './theme';
import { LogoL } from './ui';

// Banner fixo no topo do app: frases da Lyrics em movimento sobre vídeos curtos que se alternam.
// Pequeno de propósito (64 px). Sem preço, uma sala só, nada de "silêncio".
type Slide = { video: string; before: string; key: string; after: string; sub: string };
const SLIDES: Slide[] = [
  { video: 'b1', before: 'Onde a música é ', key: 'valorizada', after: '.', sub: 'Hub de ensino musical' },
  { video: 'b2', before: 'Tudo pronto para você ', key: 'ensinar', after: '.', sub: 'Sala completa para professores' },
  { video: 'b3', before: 'Seu horário em ', key: 'poucos toques', after: '.', sub: STUDIO.instagram },
  { video: 'b4', before: 'Quem ensina merece um lugar à ', key: 'altura', after: '.', sub: STUDIO.address },
  { video: 'b5', before: 'Chegue. Ensine. ', key: 'Cresça', after: '.', sub: 'ensinolyrics.com.br' },
  { video: 'b6', before: 'Venha ', key: 'conhecer', after: '.', sub: `${STUDIO.address} · ${STUDIO.instagram}` },
];
const SLIDE_MS = 6000;
const h = React.createElement as any;

export default function Banner() {
  const insets = useSafeAreaInsets();
  const web = Platform.OS === 'web';
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const [still, setStill] = useState(false);   // quem pediu "menos movimento" vê o banner sem vídeo
  const a1 = useRef(new Animated.Value(0)).current;
  const y1 = useRef(new Animated.Value(10)).current;
  const a2 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!web) return;
    setStill(!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    // Some enquanto alguém digita (o teclado já come metade da tela).
    const field = (e: any) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName ?? '');
    const on = (e: any) => { if (field(e)) setHidden(true); };
    const off = (e: any) => { if (field(e)) setHidden(false); };
    document.addEventListener('focusin', on); document.addEventListener('focusout', off);
    return () => { document.removeEventListener('focusin', on); document.removeEventListener('focusout', off); };
  }, [web]);

  // Linha do tempo de cada quadro: texto entra, fica, sai; depois troca para o próximo vídeo.
  useEffect(() => {
    a1.setValue(0); y1.setValue(10); a2.setValue(0);
    Animated.parallel([
      Animated.timing(a1, { toValue: 1, duration: 650, useNativeDriver: false }),
      Animated.timing(y1, { toValue: 0, duration: 650, useNativeDriver: false }),
      Animated.sequence([Animated.delay(350), Animated.timing(a2, { toValue: 1, duration: 600, useNativeDriver: false })]),
    ]).start();
    const out = setTimeout(() => {
      Animated.parallel([
        Animated.timing(a1, { toValue: 0, duration: 400, useNativeDriver: false }),
        Animated.timing(a2, { toValue: 0, duration: 400, useNativeDriver: false }),
      ]).start();
    }, SLIDE_MS - 450);
    const next = setTimeout(() => { setPrev(i); setI((x) => (x + 1) % SLIDES.length); }, SLIDE_MS);
    return () => { clearTimeout(out); clearTimeout(next); };
  }, [i]);
  useEffect(() => { if (prev === null) return; const t = setTimeout(() => setPrev(null), 1200); return () => clearTimeout(t); }, [prev]);

  if (hidden) return null;
  const s = SLIDES[i];
  const video = (idx: number, fade: boolean) => h('video', {
    key: 'v' + idx, src: `/banner/${SLIDES[idx].video}.mp4`, autoPlay: true, muted: true, loop: true, playsInline: true, preload: 'auto',
    'aria-hidden': true,
    style: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover', animation: fade ? 'lyBnrIn 900ms ease-out both' : undefined },
  });

  // O vídeo ocupa o banner inteiro, inclusive a faixa sob a barra de status do celular (o "fog" do navegador fica por cima
  // do vídeo, como parte do visual). O texto fica abaixo dessa faixa, com respiro, sobre um degradê escuro mais firme.
  const top = insets.top;
  return (
    <View accessibilityRole="header" style={{ backgroundColor: c.bgDeep, borderBottomWidth: 1, borderBottomColor: c.line, overflow: 'hidden' }}>
      {web ? h('style', { key: 'st' }, '@keyframes lyBnrIn{from{opacity:0;transform:scale(1.08)}to{opacity:1;transform:scale(1)}}') : null}
      {web && !still ? <>{prev !== null ? video(prev, false) : null}{video(i, prev !== null)}</> : null}
      {web ? h('div', { style: { position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(9,6,16,.9) 0%, rgba(50,18,86,.6) 60%, rgba(9,6,16,.3) 100%)' } }) : null}
      {web ? h('div', { style: { position: 'absolute', left: 0, right: 0, top: 0, height: top + 44, background: 'linear-gradient(180deg, rgba(9,6,16,.78) 0%, rgba(9,6,16,0) 100%)' } }) : null}
      <View style={{ paddingTop: top + 10, paddingBottom: 12, paddingHorizontal: 18, minHeight: top + 112, flexDirection: 'row', alignItems: 'flex-end', gap: 14 }}>
        <LogoL size={32} />
        <View style={{ flex: 1 }}>
          <Animated.Text numberOfLines={2} style={{ opacity: a1, transform: [{ translateY: y1 }], fontFamily: f.title, fontSize: 14, lineHeight: 19, color: c.text, textShadowColor: 'rgba(0,0,0,.9)', textShadowRadius: 8 }}>
            {s.before}<Text style={{ color: c.amber }}>{s.key}</Text>{s.after}
          </Animated.Text>
          <Animated.Text numberOfLines={1} style={{ opacity: a2, fontFamily: f.regular, fontSize: 12.5, color: '#E6DCF2', marginTop: 3, textShadowColor: 'rgba(0,0,0,.9)', textShadowRadius: 8 }}>{s.sub}</Animated.Text>
        </View>
      </View>
    </View>
  );
}
