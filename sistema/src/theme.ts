// Identidade Lyrics (skill "lyrics"): fundo escuro, violeta neon, âmbar-madeira (OSB) como acento.
// Fontes: Unbounded (só títulos, peso médio) e Space Grotesk (apoio e texto corrido). Visual do app: limpo e leve.
export const c = {
  bg: '#140A1E',        // fundo do app
  bgDeep: '#090610',    // preto da marca
  card: '#1A0F27',      // cartões
  card2: '#231535',     // cartões em destaque / campos
  line: 'rgba(255,255,255,0.09)',
  amberSoft: 'rgba(227,178,107,0.16)', // fundo suave de item selecionado
  neonSoft: 'rgba(180,76,255,0.40)',   // contorno suave de destaque
  violet: '#672A82',    // roxo da marca
  neon: '#B44CFF',      // neon violeta (usar em poucos elementos)
  lilac: '#CDBCE0',
  amber: '#E3B26B',     // âmbar-madeira (acento)
  amberText: '#F5D9A5',
  onAmber: '#1A0F08',   // texto escuro sobre âmbar
  text: '#FFFFFF',
  muted: '#A99CBB',
  ok: '#4ADE9A',
  warn: '#E3B26B',
  bad: '#FF7A59',       // vermelho-alaranjado (nunca rosa/magenta)
};

export const f = {
  title: 'Unbounded_600SemiBold',   // só em títulos (o app ficou mais leve: antes era 800)
  titleBlack: 'Unbounded_600SemiBold',
  light: 'SpaceGrotesk_400Regular',
  regular: 'SpaceGrotesk_400Regular',
  bold: 'SpaceGrotesk_600SemiBold',
};

// Curva do "L": canto inferior esquerdo bem arredondado.
export const lCurve = (r = 22, big = 56) => ({
  borderTopLeftRadius: r, borderTopRightRadius: r, borderBottomRightRadius: r, borderBottomLeftRadius: big,
});

// Legenda discreta acima de títulos e campos (antes era caixa alta com muito espaçamento).
export const label = {
  fontFamily: f.regular,
  fontSize: 13,
  letterSpacing: 0.3,
  color: c.muted,
};
