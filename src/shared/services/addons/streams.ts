import { inferStreamType, normalizeNuvioStreams, parseQualityHeight } from '../sources/normalize.ts';
import type { StreamSource } from '../sources/types.ts';

const MAX_STREAMS = 500;
// Stricter than for plugins: add-on text is free text, where a bare number is often a year.
const QUALITY = /(?<![a-z0-9])(4k|uhd|2k|qhd|fhd|full hd|\d{3,4}p)(?![a-z0-9])/i;
const SIZE = /\d+(?:[.,]\d+)?\s*[KMGT]i?B\b/i;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const firstMatch = (pattern: RegExp, texts: (string | undefined)[]) =>
  texts.map((t) => t && pattern.exec(t)?.[0]).find(Boolean);

/** Turns an add-on's stream answer into sources. Website, YouTube and Usenet results are left out. */
export function parseAddonStreams(addon: { id: string; name: string }, response: unknown): StreamSource[] {
  const streams = (response as { streams?: unknown } | null)?.streams;
  if (!Array.isArray(streams)) return [];
  const entries = streams.slice(0, MAX_STREAMS).flatMap((stream: unknown) => {
    if (!stream || typeof stream !== 'object') return [];
    const raw = stream as Record<string, unknown>;
    const url = text(raw.url);
    const infoHash = url ? undefined : text(raw.infoHash);
    if (!url && !infoHash) return [];

    const hints = (raw.behaviorHints && typeof raw.behaviorHints === 'object' ? raw.behaviorHints : {}) as Record<string, unknown>;
    const name = text(raw.name);
    const title = text(raw.title);
    const description = text(raw.description);
    const filename = text(hints.filename);
    const byName = url && filename && inferStreamType(url) === 'unknown' ? inferStreamType(filename) : 'unknown';
    return [
      {
        url,
        infoHash,
        fileIdx: raw.fileIdx,
        sources: raw.sources,
        subtitles: raw.subtitles,
        behaviorHints: hints,
        type: byName === 'unknown' ? undefined : byName,
        title: (title ?? description ?? name)?.replace(/\s*[\r\n]+\s*/g, ' · ').slice(0, 200),
        // Zero stops the shared parser from guessing from the title.
        quality: parseQualityHeight(firstMatch(QUALITY, [name, title, description, filename])) ?? 0,
        size: typeof hints.videoSize === 'number' ? hints.videoSize : firstMatch(SIZE, [description, title, name]),
      },
    ];
  });
  return normalizeNuvioStreams(addon.id, addon.name, JSON.stringify(entries)).map((source) => ({
    ...source,
    origin: 'addon',
    provider: addon.name,
  }));
}
