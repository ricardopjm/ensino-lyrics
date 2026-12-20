// Pix "copia e cola" (BR Code estático) com valor. A chave fica no .env (EXPO_PUBLIC_PIX_*), nunca no repositório.
export const PIX = {
  key: process.env.EXPO_PUBLIC_PIX_KEY ?? '',
  name: process.env.EXPO_PUBLIC_PIX_NAME ?? '',
  city: process.env.EXPO_PUBLIC_PIX_CITY ?? '',
};

const clean = (t: string, max: number) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().slice(0, max).trim();
const tlv = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;

// CRC16-CCITT (0x1021, início 0xFFFF), exigido no fim do código.
function crc16(s: string) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function pixPayload(cents: number, key = PIX.key, name = PIX.name, city = PIX.city): string {
  const body =
    tlv('00', '01') + tlv('01', '11') +
    tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', key)) +
    tlv('52', '0000') + tlv('53', '986') +
    (cents > 0 ? tlv('54', (cents / 100).toFixed(2)) : '') +
    tlv('58', 'BR') + tlv('59', clean(name, 25) || 'LYRICS') + tlv('60', clean(city, 15) || 'BRASIL') +
    tlv('62', tlv('05', '***'));
  return body + '6304' + crc16(body + '6304');
}
