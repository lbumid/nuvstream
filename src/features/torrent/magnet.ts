export type TorrentInfo = {
  /** 40 or 64 lowercase hex digits. */
  infoHash: string;
  fileIndex: number | null;
  fileName: string | null;
  trackers: string[];
};

/** The public trackers NuvioMobile adds to every torrent. */
const DEFAULT_TRACKERS = [
  'udp://zer0day.ch:1337/announce',
  'udp://tracker.publictracker.xyz:6969/announce',
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://open.stealth.si:80/announce',
  'http://tracker.renfei.net:8080/announce',
  'udp://udp.tracker.projectk.org:23333/announce',
  'udp://tracker.tryhackx.org:6969/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://tracker.theoks.net:6969/announce',
  'udp://tracker.startwork.cv:1337/announce',
  'udp://tracker.qu.ax:6969/announce',
  'udp://tracker.plx.im:6969/announce',
  'udp://tracker.nyaa.vc:6969/announce',
  'udp://tracker.iperson.xyz:6969/announce',
  'udp://tracker.gmi.gd:6969/announce',
  'udp://tracker.fnix.net:6969/announce',
  'udp://tracker.flatuslifir.is:6969/announce',
  'udp://tracker.ducks.party:1984/announce',
  'udp://tracker.bluefrog.pw:2710/announce',
];

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

function toHex(hash: string): string | null {
  const value = hash.trim().toLowerCase();
  if (/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(value)) return value;
  if (!/^[a-z2-7]{32}$/.test(value)) return null;
  let bits = '';
  for (const char of value) bits += BASE32.indexOf(char).toString(2).padStart(5, '0');
  return bits.match(/.{4}/g)!.map((b) => Number.parseInt(b, 2).toString(16)).join('');
}

const isTracker = (url: string) => /^(udp|https?|wss?):\/\/\S+$/i.test(url);

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

/** Recognises a plugin result that names a torrent: `infoHash`, `magnet:` or `torrent://hash/index`. */
export function parseTorrent(entry: Record<string, unknown>): TorrentInfo | null {
  const url = typeof entry.url === 'string' ? entry.url.trim() : '';
  let hash = typeof entry.infoHash === 'string' ? entry.infoHash : '';
  let fileIndex = typeof entry.fileIdx === 'number' ? entry.fileIdx : null;
  let fileName: string | null = null;
  const trackers: string[] = [];

  if (/^magnet:\?/i.test(url)) {
    for (const pair of url.slice(url.indexOf('?') + 1).split('&')) {
      const [name, ...rest] = pair.split('=');
      const value = decode(rest.join('='));
      if (name === 'xt' && !hash) hash = value.replace(/^urn:(btih:|btmh:1220)/i, '');
      else if (name === 'tr') trackers.push(value);
      else if (name === 'dn') fileName = value;
    }
  } else {
    const scheme = /^torrent:\/\/([^/?]+)(?:\/(\d+))?/i.exec(url);
    if (scheme) {
      hash ||= scheme[1]!;
      if (scheme[2] !== undefined) fileIndex ??= Number(scheme[2]);
    } else if (url && !entry.infoHash) {
      return null;
    }
  }
  const infoHash = toHex(hash);
  if (!infoHash) return null;

  const hints = entry.behaviorHints as { filename?: unknown } | undefined;
  if (typeof hints?.filename === 'string') fileName = hints.filename;
  else if (typeof entry.filename === 'string') fileName = entry.filename;
  if (Array.isArray(entry.sources)) {
    for (const item of entry.sources) {
      if (typeof item === 'string' && item.startsWith('tracker:')) trackers.push(item.slice('tracker:'.length));
    }
  }
  return { infoHash, fileIndex, fileName, trackers: [...new Set(trackers.filter(isTracker))] };
}

export function buildMagnet(info: Pick<TorrentInfo, 'infoHash' | 'trackers'>): string {
  const topic = info.infoHash.length === 64 ? `urn:btmh:1220${info.infoHash}` : `urn:btih:${info.infoHash}`;
  const trackers = [...new Set([...DEFAULT_TRACKERS, ...info.trackers])];
  return `magnet:?xt=${topic}${trackers.map((t) => `&tr=${encodeURIComponent(t)}`).join('')}`;
}

/** A short, stable address for a torrent file, used to tell sources apart. */
export const torrentUrl = (info: TorrentInfo) =>
  `magnet:?xt=urn:btih:${info.infoHash}${info.fileIndex === null ? '' : `&so=${info.fileIndex}`}`;
