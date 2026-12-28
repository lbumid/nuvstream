/** ClearKey keys, which plugins write in several ways. The keys are secret: never log them. */

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** A 16 byte key as hex, from hex (dashes allowed) or base64. */
function toHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const hex = text.replace(/-/g, '');
  if (/^[0-9a-f]{32}$/i.test(hex)) return hex.toLowerCase();
  const digits = [...text.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')].map((c) => BASE64.indexOf(c));
  // 16 bytes are 22 base64 digits, whose last 4 bits are padding.
  if (digits.length !== 22 || digits.includes(-1)) return null;
  const bits = digits.map((d) => d.toString(2).padStart(6, '0')).join('').slice(0, 128);
  return bits.replace(/.{4}/g, (nibble) => parseInt(nibble, 2).toString(16));
}

/** Reads `{kid: key}`, `[{kid, k}]` or `kid:key,kid:key` into the last form in hex. Bad pairs are dropped. */
export function parseClearKeys(raw: unknown): string | undefined {
  let pairs: [unknown, unknown][] = [];
  if (typeof raw === 'string') pairs = raw.split(/[,;]/).map((pair) => pair.split(':') as [string, string]);
  else if (Array.isArray(raw)) pairs = raw.map((entry) => [entry?.kid, entry?.k]);
  else if (raw && typeof raw === 'object') pairs = Object.entries(raw);
  const keys = pairs.map(([kid, key]) => [toHex(kid), toHex(key)]).filter(([kid, key]) => kid && key);
  return [...new Set(keys.map((pair) => pair.join(':')))].join(',') || undefined;
}
