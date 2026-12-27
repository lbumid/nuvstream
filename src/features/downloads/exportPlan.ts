import { type XmlNode, childOf, childrenOf, parseXml } from './segmented/xml.ts';

/** One stretch of a local file, decrypted with AES-128-CBC first when it has a key. */
export type ExportPart = {
  path: string;
  offset?: number;
  length?: number;
  /** Name of the key file, or a `data:` URI. */
  key?: string;
  /** 32 hex digits. */
  iv?: string;
};

/**
 * How to turn a downloaded stream into one file. Each track is its parts joined in order; with more
 * than one track (video and audio apart) they have to be re-muxed together.
 */
export type ExportPlan = { tracks: ExportPart[][]; extension: string };

type Read = (name: string) => Promise<string>;

function attributes(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of line.slice(line.indexOf(':') + 1).matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) {
    out[m[1]!] = m[2]!.replace(/^"|"$/g, '');
  }
  return out;
}

const linesOf = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const toIv = (hex: string) => hex.replace(/^0x/i, '').padStart(32, '0');

/** Reads one media playlist into the parts of a track. */
function hlsTrack(lines: string[]): { parts: ExportPart[]; fmp4: boolean } {
  const parts: ExportPart[] = [];
  let fmp4 = false;
  let sequence = 0;
  let key: { uri: string; iv?: string } | null = null;
  let range: { length: number; offset?: number } | null = null;
  let lastInit = '';
  /** Where the previous byte range of each file ended, for ranges given without an offset. */
  const ends = new Map<string, number>();

  const parseRange = (value: string) => {
    const [length, offset] = value.split('@');
    return { length: Number(length), offset: offset === undefined ? undefined : Number(offset) };
  };
  const part = (path: string, bytes: typeof range, iv: string | undefined): ExportPart => {
    const out: ExportPart = { path };
    if (bytes) {
      out.offset = bytes.offset ?? ends.get(path) ?? 0;
      out.length = bytes.length;
      ends.set(path, out.offset + out.length);
    }
    if (key) {
      out.key = key.uri;
      out.iv = iv;
    }
    return out;
  };

  for (const line of lines) {
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      sequence = Number(line.slice(line.indexOf(':') + 1)) || 0;
    } else if (line.startsWith('#EXT-X-KEY:')) {
      const { METHOD, URI = '', IV } = attributes(line);
      if (METHOD === 'NONE') key = null;
      else if (METHOD === 'AES-128' && URI) key = { uri: URI, iv: IV ? toIv(IV) : undefined };
      else throw new Error('This download is DRM protected, so it cannot be saved.');
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const { URI = '', BYTERANGE } = attributes(line);
      fmp4 = true;
      const id = `${URI} ${BYTERANGE ?? ''}`;
      if (URI && id !== lastInit) parts.push(part(URI, BYTERANGE ? parseRange(BYTERANGE) : null, key?.iv));
      lastInit = id;
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      range = parseRange(line.slice(line.indexOf(':') + 1));
    } else if (!line.startsWith('#')) {
      // Without an explicit IV, the segment's sequence number is the IV.
      parts.push(part(line, range, key?.iv ?? toIv(sequence.toString(16))));
      sequence++;
      range = null;
    }
  }
  if (parts.length === 0) throw new Error('The downloaded playlist has no video.');
  return { parts, fmp4 };
}

export async function planHlsExport(read: Read): Promise<ExportPlan> {
  const root = linesOf(await read('index.m3u8'));
  const variantAt = root.findIndex((l) => l.startsWith('#EXT-X-STREAM-INF:'));
  if (variantAt < 0) {
    const { parts, fmp4 } = hlsTrack(root);
    return { tracks: [parts], extension: fmp4 ? 'mp4' : 'ts' };
  }

  const videoName = root.slice(variantAt + 1).find((l) => !l.startsWith('#'));
  if (!videoName) throw new Error('The downloaded playlist is empty.');
  const group = attributes(root[variantAt]!).AUDIO;
  const renditions = root
    .filter((l) => l.startsWith('#EXT-X-MEDIA:'))
    .map(attributes)
    .filter((m) => m.TYPE === 'AUDIO' && m['GROUP-ID'] === group);
  // A default rendition without a URI means that audio is already inside the video.
  const audioName = (renditions.find((m) => m.DEFAULT === 'YES') ?? renditions[0])?.URI;

  const video = hlsTrack(linesOf(await read(videoName)));
  if (!audioName || audioName === videoName) {
    return { tracks: [video.parts], extension: video.fmp4 ? 'mp4' : 'ts' };
  }
  const audio = hlsTrack(linesOf(await read(audioName)));
  return { tracks: [video.parts, audio.parts], extension: 'mp4' };
}

/** The files of one representation, in playing order, as `planDash` named them. */
function dashTrack(representation: XmlNode, files: string[]): ExportPart[] {
  const template = childOf(representation, 'SegmentTemplate');
  const list = childOf(representation, 'SegmentList');
  let names: string[];
  if (template) {
    const [head, tail = ''] = (template.attrs.media ?? '').split(/\$(?:Number|Time)\$/);
    const numberOf = (name: string) => Number(name.slice(head!.length, name.length - tail.length));
    const segments = files
      .filter((f) => f.startsWith(head!) && f.endsWith(tail) && Number.isInteger(numberOf(f)))
      .sort((a, b) => numberOf(a) - numberOf(b));
    names = [template.attrs.initialization ?? '', ...segments];
  } else if (list) {
    names = [
      childOf(list, 'Initialization')?.attrs.sourceURL ?? '',
      ...childrenOf(list, 'SegmentURL').map((u) => u.attrs.media ?? ''),
    ];
  } else {
    const base = childOf(representation, 'SegmentBase');
    names = [
      (base && childOf(base, 'Initialization')?.attrs.sourceURL) ?? '',
      childOf(representation, 'BaseURL')?.text.trim() ?? '',
    ];
  }
  // Byte ranges of one file share its local name, so each file is taken once.
  const unique = [...new Set(names.filter(Boolean))];
  if (unique.length === 0) throw new Error('The downloaded manifest has no video.');
  return unique.map((path) => ({ path }));
}

export function planDashExport(manifest: string, files: string[]): ExportPlan {
  const periods = childrenOf(parseXml(manifest), 'Period');
  if (periods.length !== 1) {
    throw new Error('This video is split into several parts, so it can only be played in the app.');
  }
  const sets = childrenOf(periods[0]!, 'AdaptationSet').flatMap((set) => {
    const rep = childOf(set, 'Representation');
    if (!rep) return [];
    const mime = rep.attrs.mimeType ?? set.attrs.mimeType ?? '';
    const kind = set.attrs.contentType ?? (mime.split('/')[0] || (rep.attrs.height ? 'video' : ''));
    return [{ rep, kind }];
  });
  const chosen = ['video', 'audio'].flatMap((kind) => sets.find((s) => s.kind === kind) ?? []);
  if (chosen.length === 0) throw new Error('The downloaded manifest has no video.');
  return { tracks: chosen.map((s) => dashTrack(s.rep, files)), extension: 'mp4' };
}
