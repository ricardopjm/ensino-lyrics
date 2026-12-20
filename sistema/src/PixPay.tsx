import React, { useMemo, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { DEMO } from './lib/supabase';
import { brl } from './lib/data';
import { notify } from './notify';
import { PIX, pixPayload } from './pix';
import { c, f } from './theme';
import { Button } from './ui';

function Qr({ text, size = 220 }: { text: string; size?: number }) {
  const cells = useMemo(() => {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount();
    const out: [number, number][] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) out.push([x, y]);
    return { n, out };
  }, [text]);
  const m = 2; // margem em módulos
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${cells.n + m * 2} ${cells.n + m * 2}`}>
      <Rect x={0} y={0} width={cells.n + m * 2} height={cells.n + m * 2} fill="#fff" />
      {cells.out.map(([x, y]) => <Rect key={x + '-' + y} x={x + m} y={y + m} width={1.02} height={1.02} fill="#000" />)}
    </Svg>
  );
}

async function copy(text: string) {
  try {
    if (Platform.OS === 'web' && navigator.clipboard) await navigator.clipboard.writeText(text);
    else throw new Error('x');
    notify('Copiado', 'Cole no app do seu banco, em Pix copia e cola.');
  } catch { notify('Copie o código', text); }
}

// Pagamento por Pix dentro do app: QR + copia e cola com o valor certo. Depois de pagar, o professor avisa a Lyrics pelo WhatsApp.
export default function PixPay({ cents, onPaid, compact }: { cents: number; onPaid: () => void; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const key = PIX.key || (DEMO ? 'demo@lyrics.com' : '');
  const code = useMemo(() => (key ? pixPayload(cents, key, PIX.name || 'Lyrics', PIX.city || 'Brasil') : ''), [cents, key]);
  if (!key) return <Text style={{ fontFamily: f.regular, color: c.bad, padding: 20 }}>O Pix da Lyrics ainda não foi configurado no app.</Text>;
  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <Text style={{ fontFamily: f.title, fontSize: 26, color: c.amber }}>{brl(cents)}</Text>
      <View style={{ backgroundColor: '#fff', padding: 8, borderRadius: 14 }}><Qr text={code} size={compact ? 160 : 220} /></View>
      <View style={{ alignSelf: 'stretch', marginHorizontal: -24 }}>
        <Button text={copied ? 'Código copiado' : 'Copiar código Pix'} kind="line" onPress={() => { copy(code); setCopied(true); }} />
        <Button text="Pagamento efetuado" kind="amber" onPress={onPaid} />
      </View>
      <Text style={{ fontFamily: f.regular, fontSize: 13, color: c.muted }}>Cartão: só pessoalmente, na Lyrics.</Text>
    </View>
  );
}
