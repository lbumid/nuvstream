import { File } from 'expo-file-system';
import ky from 'ky';

import type { SubtitleTrack } from '@/shared/services/sources/types';
import { decodeSubtitleBytes } from './subtitles';

const MAX_BYTES = 10 * 1024 * 1024;

/** Loads a local or remote subtitle, sending the track's own headers (PL-4). */
export async function loadSubtitleText(track: SubtitleTrack): Promise<string> {
  if (track.url.startsWith('file:')) return new File(track.url).text();
  const response = await ky.get(track.url, {
    headers: track.headers,
    timeout: false,
    retry: 0,
    throwHttpErrors: false,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new Error('Subtitle file is too large');
  return decodeSubtitleBytes(bytes);
}
