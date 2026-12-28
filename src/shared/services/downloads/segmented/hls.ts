import { DownloadValidationError } from '../types.ts';
import { type FetchText, FileList, type StreamPlan, pickRendition } from './plan.ts';

const LOW_LATENCY_TAGS = /^#EXT-X-(PART|PART-INF|PRELOAD-HINT|RENDITION-REPORT|SERVER-CONTROL):/;
const MEDIA_EXTENSIONS = /\.(ts|aac|mp3|ac3|ec3|mp4|m4s|m4a|m4v|cmfv|cmfa|vtt|webvtt)$/i;

function attributes(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of line.slice(line.indexOf(':') + 1).matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) {
    out[m[1]!] = m[2]!.replace(/^"|"$/g, '');
  }
  return out;
}

const setUri = (line: string, uri: string) => line.replace(/URI="[^"]*"/, () => `URI="${uri}"`);

function lines(text: string): string[] {
  const out = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (out[0] !== '#EXTM3U') {
    throw new DownloadValidationError('STREAM_UNSUPPORTED', 'The server did not return a valid HLS playlist.');
  }
  if (out.some((l) => l.startsWith('#EXT-X-DEFINE:'))) {
    throw new DownloadValidationError('STREAM_UNSUPPORTED', 'This HLS playlist uses variables, which cannot be downloaded.');
  }
  return out;
}

function planMedia(prefix: string, text: string, baseUrl: string, files: FileList) {
  const out: string[] = [];
  let seconds = 0;
  let segments = 0;
  let extras = 0;
  let isFmp4 = false;
  let ended = false;
  let vod = false;

  const resolve = (uri: string) => new URL(uri, baseUrl).href;

  for (const line of lines(text)) {
    if (!line.startsWith('#')) {
      const url = resolve(line);
      const extension = new URL(url).pathname.match(MEDIA_EXTENSIONS)?.[0].toLowerCase();
      const index = segments++;
      out.push(files.add(url, () => `${prefix}_${index}${extension ?? (isFmp4 ? '.m4s' : '.ts')}`));
    } else if (line.startsWith('#EXT-X-KEY:')) {
      const { METHOD, KEYFORMAT, URI } = attributes(line);
      if (METHOD === 'NONE') {
        out.push(line);
        continue;
      }
      if (METHOD !== 'AES-128' || (KEYFORMAT && KEYFORMAT !== 'identity') || !URI) {
        throw new DownloadValidationError('DRM_UNSUPPORTED', 'DRM-protected streams cannot be downloaded.');
      }
      if (URI.startsWith('data:')) out.push(line);
      else out.push(setUri(line, files.add(resolve(URI), () => `${prefix}_key${extras++}.key`)));
    } else if (line.startsWith('#EXT-X-MAP:')) {
      isFmp4 = true;
      const { URI = '' } = attributes(line);
      out.push(setUri(line, files.add(resolve(URI), () => `${prefix}_init${extras++}.mp4`)));
    } else if (line.startsWith('#EXT-X-SKIP:')) {
      throw new DownloadValidationError('LIVE_UNSUPPORTED', 'Live streams cannot be downloaded.');
    } else if (!LOW_LATENCY_TAGS.test(line)) {
      if (line.startsWith('#EXTINF:')) seconds += Number.parseFloat(line.slice(8)) || 0;
      if (line === '#EXT-X-ENDLIST') ended = true;
      if (line === '#EXT-X-PLAYLIST-TYPE:VOD') vod = true;
      out.push(line);
    }
  }
  if (!ended && !vod) {
    throw new DownloadValidationError('LIVE_UNSUPPORTED', 'Live streams cannot be downloaded.');
  }
  if (segments === 0) {
    throw new DownloadValidationError('STREAM_UNSUPPORTED', 'The HLS playlist has no video segments.');
  }
  if (!ended) out.push('#EXT-X-ENDLIST');
  return { text: `${out.join('\n')}\n`, seconds };
}

/** Plans one video quality plus all of its audio and subtitle tracks. */
export async function planHls(
  url: string,
  fetchText: FetchText,
  preferredHeight?: number | null,
): Promise<StreamPlan> {
  const root = await fetchText(url);
  const files = new FileList();
  const rootLines = lines(root.text);

  if (!rootLines.some((l) => l.startsWith('#EXT-X-STREAM-INF:'))) {
    const media = planMedia('v', root.text, root.url, files);
    return { texts: [{ path: 'index.m3u8', text: media.text }], files: files.files, estimatedBytes: null };
  }

  const variants = rootLines.flatMap((line, i) => {
    const uri = rootLines[i + 1];
    if (!line.startsWith('#EXT-X-STREAM-INF:') || !uri || uri.startsWith('#')) return [];
    const attrs = attributes(line);
    return [{
      line,
      uri,
      attrs,
      height: Number(attrs.RESOLUTION?.split('x')[1]) || 0,
      bandwidth: Number(attrs['AVERAGE-BANDWIDTH'] ?? attrs.BANDWIDTH) || 0,
    }];
  });
  const variant = pickRendition(variants, preferredHeight);
  if (!variant) {
    throw new DownloadValidationError('STREAM_UNSUPPORTED', 'The HLS playlist lists no playable quality.');
  }

  const texts: StreamPlan['texts'] = [];
  const planned = new Map<string, string>();
  const addPlaylist = async (uri: string, prefix: string) => {
    const mediaUrl = new URL(uri, root.url).href;
    const known = planned.get(mediaUrl);
    if (known) return { path: known, seconds: 0 };
    const loaded = await fetchText(mediaUrl);
    const media = planMedia(prefix, loaded.text, loaded.url, files);
    const path = `${prefix}.m3u8`;
    planned.set(mediaUrl, path);
    texts.push({ path, text: media.text });
    return { path, seconds: media.seconds };
  };

  const video = await addPlaylist(variant.uri, 'v');
  const master = ['#EXTM3U', ...rootLines.filter((l) => /^#EXT-X-(VERSION:|INDEPENDENT-SEGMENTS$)/.test(l))];
  let track = 0;
  for (const line of rootLines) {
    if (!line.startsWith('#EXT-X-MEDIA:')) continue;
    const media = attributes(line);
    const wanted = media.TYPE !== 'VIDEO' && variant.attrs[media.TYPE ?? ''] === media['GROUP-ID'];
    if (!wanted) continue;
    master.push(media.URI ? setUri(line, (await addPlaylist(media.URI, `t${track++}`)).path) : line);
  }
  master.push(variant.line.replace(/,VIDEO="[^"]*"/, ''), video.path);

  // The entry playlist goes last, so an interrupted write never leaves a playable-looking folder.
  texts.push({ path: 'index.m3u8', text: `${master.join('\n')}\n` });
  return {
    texts,
    files: files.files,
    estimatedBytes: variant.bandwidth ? Math.round((variant.bandwidth * video.seconds) / 8) : null,
  };
}
