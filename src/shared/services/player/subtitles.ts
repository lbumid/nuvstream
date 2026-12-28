export type Cue = { start: number; end: number; text: string };

/** Decodes subtitle files, which are often not UTF-8. */
export function decodeSubtitleBytes(bytes: Uint8Array): string {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    const little = bytes[0] === 0xff;
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode(little ? bytes[i]! | (bytes[i + 1]! << 8) : (bytes[i]! << 8) | bytes[i + 1]!);
    }
    return out;
  }
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  if (!text.includes('\uFFFD')) return text;
  // Not UTF-8: fall back to Latin-1, which covers most Western European files.
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
}

function parseTime(value: string): number {
  const parts = value.trim().replace(',', '.').split(':').map(Number);
  return parts.reduce((total, part) => total * 60 + part, 0);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: ' ', lrm: '', rlm: '', quot: '"' };

const cleanText = (text: string) =>
  text
    .replace(/<[^>]*>|\{\\[^}]*\}/g, '')
    .replace(/&(\w+);/g, (all, name: string) => ENTITIES[name] ?? all)
    .trim();

function parseAss(text: string): Cue[] {
  let fields = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
  let inEvents = false;
  const cues: Cue[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('[')) inEvents = /^\[events\]/i.test(line);
    if (!inEvents) continue;
    if (/^format:/i.test(line)) fields = line.slice(7).split(',').map((f) => f.trim().toLowerCase());
    if (!/^dialogue:/i.test(line)) continue;
    const values = line.slice(9).split(',');
    // The text is always the last field and may itself contain commas.
    const body = values.slice(fields.length - 1).join(',');
    cues.push({
      start: parseTime(values[fields.indexOf('start')] ?? ''),
      end: parseTime(values[fields.indexOf('end')] ?? ''),
      text: cleanText(body.replace(/\\N/gi, '\n').replace(/\\h/g, ' ')),
    });
  }
  return cues;
}

/** Reads SRT, WebVTT and ASS/SSA. Styling and positions are ignored. */
export function parseSubtitles(text: string): Cue[] {
  let cues: Cue[];
  if (/^\[(script info|events)\]/im.test(text)) {
    cues = parseAss(text);
  } else {
    cues = [];
    const lines = text.split(/\r\n|\r|\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i]!.match(/^\s*((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/);
      if (!m) continue;
      const body: string[] = [];
      while (i + 1 < lines.length && lines[i + 1]!.trim() !== '') body.push(lines[++i]!);
      cues.push({ start: parseTime(m[1]!), end: parseTime(m[2]!), text: cleanText(body.join('\n')) });
    }
  }
  return cues.filter((c) => c.text && c.end > c.start).sort((a, b) => a.start - b.start);
}

const SPEAKER = /^([ \t]*-[ \t]*)?(?:[A-Za-z0-9 ()'#.,]+|\[[^\]\r\n]*\]):(?=\s|$)[ \t]*/gm;
const BRACKETS = /\[[^\]]*\][ \t]*/g;
const PARENTHESES = /(?:\((?=[A-Za-z0-9 '#.,"\\\-\r\n]*\))(?![0-9]*\))[^)]*\)|（(?=[A-Za-z0-9 '#.,"\\\-\r\n]*）)(?![0-9]*）)[^）]*）)[ \t]*/g;

/** Drops what is only there for hearing-impaired viewers: "[door slams]", "(sighs)" and "JOHN:". NuvioMobile's rules. */
export function withoutSdh(text: string): string {
  return text
    .replace(SPEAKER, (_, dash?: string) => dash ?? '')
    .replace(BRACKETS, '')
    .replace(PARENTHESES, '')
    .split('\n')
    .filter((line) => /[^\s-]/.test(line))
    .join('\n');
}

export const isStyledSubtitle = (text: string) => /^\[script info\]/im.test(text) && /^dialogue:/im.test(text);

/** The text to show at `seconds`, or an empty string. Overlapping cues are stacked. */
export function subtitleTextAt(cues: Cue[], seconds: number): string {
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cues[middle]!.start <= seconds) low = middle + 1;
    else high = middle;
  }
  // Cues are sorted by start, so only those before `low` can be showing. Long overlaps are rare.
  return cues
    .slice(Math.max(0, low - 20), low)
    .filter((c) => c.end > seconds)
    .map((c) => c.text)
    .join('\n');
}
