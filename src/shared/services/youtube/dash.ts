import type { RawFormat } from './innertube.service.ts';

const MAX_HEIGHT = 1080;

const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const usable = (f: RawFormat, type: string) =>
  !!(f.url && f.initRange && f.indexRange && f.mimeType?.startsWith(type));

function adaptationSet(f: RawFormat): string {
  const [mimeType, codecs = ''] = f.mimeType!.split('; codecs=');
  const size = f.height ? ` width="${f.width}" height="${f.height}"` : '';
  return (
    `<AdaptationSet mimeType="${mimeType}">` +
    `<Representation id="${f.itag}" codecs="${codecs.replace(/"/g, '')}" bandwidth="${f.bitrate ?? 0}"${size}>` +
    `<BaseURL>${escapeXml(f.url!)}</BaseURL>` +
    `<SegmentBase indexRange="${f.indexRange!.start}-${f.indexRange!.end}">` +
    `<Initialization range="${f.initRange!.start}-${f.initRange!.end}"/>` +
    `</SegmentBase></Representation></AdaptationSet>`
  );
}

/**
 * Many videos only come as separate picture and sound tracks. This joins the best H.264 picture and
 * AAC sound into a DASH manifest, returned as a data URI the player can open. Null if either is missing.
 */
export function dashDataUri(formats: RawFormat[] | undefined): { uri: string; height?: number } | null {
  const best = (list: RawFormat[]) => list.sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
  const video = best(
    (formats ?? []).filter((f) => usable(f, 'video/mp4; codecs="avc1') && (f.height ?? 0) <= MAX_HEIGHT),
  );
  // Dubbed videos list several sound tracks; keep the original one.
  const audio = best(
    (formats ?? []).filter((f) => usable(f, 'audio/mp4') && f.audioTrack?.audioIsDefault !== false && !f.isDrc),
  );
  if (!video || !audio) return null;
  const seconds = Number(video.approxDurationMs ?? 0) / 1000;
  const manifest =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT${seconds}S" ` +
    `minBufferTime="PT1.5S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">` +
    `<Period>${adaptationSet(video)}${adaptationSet(audio)}</Period></MPD>`;
  return { uri: `data:application/dash+xml;charset=utf-8,${encodeURIComponent(manifest)}`, height: video.height };
}
