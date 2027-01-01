import { parseClearKeys } from './clear-keys.ts';
import { type TorrentInfo, parseTorrent, torrentUrl } from '../torrent/magnet.ts';
import type {
  CloudstreamLinksResponse,
  SourceFilter,
  StreamSource,
  StreamType,
  SubtitleTrack,
} from './types.ts';
import { withDefaultUserAgent } from './user-agent.ts';

function isValidHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /^https?:\/\/\S+$/i.test(trimmed);
}

export function inferStreamType(url: string, declared?: string | null): StreamType {
  const hint = (declared ?? '').toLowerCase();
  if (hint.includes('dash') || hint.includes('mpd')) return 'dash';
  if (hint.includes('m3u8') || hint.includes('hls')) return 'hls';
  if (hint.includes('torrent') || hint.includes('magnet')) return 'torrent';
  if (hint === 'video' || hint === 'file' || hint === 'mp4') return 'file';

  const clean = url.split('?')[0]!.split('#')[0]!.toLowerCase();
  if (url.toLowerCase().startsWith('magnet:') || clean.endsWith('.torrent')) return 'torrent';
  if (clean.endsWith('.m3u8') || clean.endsWith('.m3u')) return 'hls';
  if (clean.endsWith('.mpd')) return 'dash';
  if (/\.(mp4|mkv|webm|mov|avi|ogv|m4v)$/.test(clean)) return 'file';
  return 'unknown';
}

export function parseQualityHeight(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return undefined;
  const lower = raw.toLowerCase();
  if (lower.includes('4k') || lower.includes('2160') || lower.includes('uhd')) return 2160;
  if (lower.includes('2k') || lower.includes('1440') || lower.includes('qhd')) return 1440;
  if (lower.includes('fhd') || lower.includes('full hd')) return 1080;
  const match = lower.match(/(\d{3,4})\s*p?\b/);
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 144 && num <= 4320 ? num : undefined;
}

function normalizeHeaders(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string' && key.trim()) {
      out[key.trim()] = value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key.trim()] = String(value);
    }
  }
  return out;
}

/** Bytes from a number, or from text such as "1.5 GB" or "1,4 GiB". */
function parseSizeBytes(raw: unknown): number | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : undefined;
  if (typeof raw !== 'string') return undefined;
  const match = /^\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*([KMGT])i?B\s*$/i.exec(raw);
  if (!match) return undefined;
  const text = match[1]!;
  // A comma before exactly three digits separates thousands; otherwise it is the decimal point.
  const value = Number(/,\d{3}(?!\d)/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.'));
  const power = 'KMGT'.indexOf(match[2]!.toUpperCase()) + 1;
  return value > 0 ? Math.round(value * 1024 ** power) : undefined;
}

type BehaviorHints = { videoSize?: unknown; clearKeys?: unknown; proxyHeaders?: { request?: unknown } };

const entrySize = (entry: Record<string, unknown>) =>
  parseSizeBytes(entry.sizeBytes) ??
  parseSizeBytes(entry.size) ??
  parseSizeBytes((entry.behaviorHints as BehaviorHints | undefined)?.videoSize);

/** The entry's headers over its proxy headers, comparing names without case. */
function entryHeaders(entry: Record<string, unknown>): Record<string, string> {
  const own = normalizeHeaders(entry.headers);
  const names = new Set(Object.keys(own).map((name) => name.toLowerCase()));
  const proxy = normalizeHeaders((entry.behaviorHints as BehaviorHints | undefined)?.proxyHeaders?.request);
  const extra = Object.entries(proxy).filter(([name]) => !names.has(name.toLowerCase()));
  return { ...Object.fromEntries(extra), ...own };
}

function normalizeSubtitles(raw: unknown): SubtitleTrack[] {
  if (!Array.isArray(raw)) return [];
  const out: SubtitleTrack[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isValidHttpUrl(obj.url)) continue;
    const language = String(obj.language ?? obj.lang ?? 'Unknown').trim() || 'Unknown';
    const headers = normalizeHeaders(obj.headers);
    out.push({
      url: obj.url.trim(),
      language,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    });
  }
  return out;
}

export function sourceDedupeKey(source: Pick<StreamSource, 'url' | 'headers'>): string {
  const sortedHeaders = Object.keys(source.headers)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map((k) => `${k.toLowerCase()}:${source.headers[k]}`)
    .join('\n');
  return `${source.url.trim()}\n${sortedHeaders}`;
}

function simpleId(prefix: string, url: string, idx: number): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = ((hash << 5) - hash + url.charCodeAt(i)) | 0;
  }
  return `${prefix}:${(hash >>> 0).toString(16)}:${idx}`;
}

const torrentFields = (torrent: TorrentInfo) => ({
  url: torrentUrl(torrent),
  type: 'torrent' as const,
  headers: {},
  drm: false,
  downloadable: false,
  torrent,
});

/** Normalizes raw Nuvio `getStreams()` JSON output into valid `StreamSource` items (SR-3). */
export function normalizeNuvioStreams(
  pluginId: string,
  provider: string,
  rawJson: string,
): StreamSource[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Plugin returned invalid JSON');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Plugin did not return an array of streams');
  }

  const out: StreamSource[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const torrent = parseTorrent(obj);
    if (torrent) {
      out.push({
        id: simpleId(pluginId, torrentUrl(torrent), i),
        origin: 'nuvio',
        pluginId,
        providerId: pluginId,
        provider: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : provider,
        title: typeof obj.title === 'string' ? obj.title : undefined,
        quality: parseQualityHeight(obj.quality ?? obj.title ?? obj.name),
        sizeBytes: entrySize(obj),
        subtitles: normalizeSubtitles(obj.subtitles),
        ...torrentFields(torrent),
      });
      continue;
    }
    if (!isValidHttpUrl(obj.url)) continue;
    const url = obj.url.trim();
    const type = inferStreamType(url, typeof obj.type === 'string' ? obj.type : undefined);
    const headers = withDefaultUserAgent(entryHeaders(obj));
    const subtitles = normalizeSubtitles(obj.subtitles);
    const clearKeys = parseClearKeys(obj.clearKeys ?? (obj.behaviorHints as BehaviorHints | undefined)?.clearKeys);
    const drm = Boolean(obj.drm) || clearKeys !== undefined;
    const quality = parseQualityHeight(obj.quality ?? obj.title ?? obj.name);
    out.push({
      id: simpleId(pluginId, url, i),
      origin: 'nuvio',
      pluginId,
      providerId: pluginId,
      provider: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : provider,
      title: typeof obj.title === 'string' ? obj.title : undefined,
      url,
      type,
      quality,
      sizeBytes: entrySize(obj),
      headers,
      subtitles,
      drm,
      ...(clearKeys ? { clearKeys } : {}),
      downloadable: !drm && (type === 'file' || type === 'hls' || type === 'dash'),
    });
  }
  return out;
}

/** CloudStream's code for an unknown quality, which is not a height. The link's name may still tell it. */
const UNKNOWN_QUALITY = 400;

const cloudstreamQuality = (link: CloudstreamLinksResponse['links'][number]) =>
  parseQualityHeight(link.quality === UNKNOWN_QUALITY ? link.name : link.quality);

/** Normalizes CloudStream `loadLinks()` output into valid `StreamSource` items (SR-3, DL-5). */
export function normalizeCloudstreamLinks(
  pluginId: string,
  response: CloudstreamLinksResponse,
  providerId = pluginId,
): StreamSource[] {
  const sharedSubs = normalizeSubtitles(response.subtitles);
  const out: StreamSource[] = [];
  for (let i = 0; i < response.links.length; i++) {
    const link = response.links[i]!;
    const torrent = parseTorrent({ url: link.url });
    if (torrent) {
      out.push({
        id: simpleId(providerId, torrentUrl(torrent), i),
        origin: 'cloudstream',
        pluginId,
        providerId,
        provider: link.source?.trim() || response.provider,
        title: link.name || undefined,
        quality: cloudstreamQuality(link),
        subtitles: sharedSubs,
        ...torrentFields(torrent),
      });
      continue;
    }
    if (!isValidHttpUrl(link.url)) continue;
    const url = link.url.trim();
    const type = inferStreamType(url, link.type);
    const headers = withDefaultUserAgent(normalizeHeaders(link.headers));
    const drm = Boolean(link.drm);
    const clearKeys = link.kid && link.key ? parseClearKeys({ [link.kid]: link.key }) : undefined;
    out.push({
      id: simpleId(providerId, url, i),
      origin: 'cloudstream',
      pluginId,
      providerId,
      provider: link.source?.trim() || response.provider,
      title: link.name || undefined,
      url,
      type,
      quality: cloudstreamQuality(link),
      headers,
      subtitles: sharedSubs,
      drm,
      ...(clearKeys ? { clearKeys } : {}),
      downloadable:
        response.hasDownloadSupport &&
        !drm &&
        (type === 'file' || type === 'hls' || type === 'dash'),
    });
  }
  return out;
}

export function dedupeSources(sources: StreamSource[]): StreamSource[] {
  const seen = new Set<string>();
  const out: StreamSource[] = [];
  for (const source of sources) {
    const key = sourceDedupeKey(source);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(source);
  }
  return out;
}

export function filterSources(sources: StreamSource[], filter: SourceFilter): StreamSource[] {
  return sources.filter((s) => {
    if (filter.origin && s.origin !== filter.origin) return false;
    if (filter.minQuality !== undefined && (s.quality ?? 0) < filter.minQuality) return false;
    if (filter.types && filter.types.length > 0 && !filter.types.includes(s.type)) return false;
    return true;
  });
}
