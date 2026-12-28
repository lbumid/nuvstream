import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';

import { type Chapter, type ReadRange, readChapters } from './chapters';

function httpReader(url: string, headers: Record<string, string>, signal: AbortSignal): ReadRange {
  return async (offset, length) => {
    const request = new AbortController();
    const stop = () => request.abort();
    signal.addEventListener('abort', stop);
    try {
      const response = await fetch(url, {
        headers: { ...headers, Range: `bytes=${offset}-${offset + length - 1}` },
        signal: request.signal,
      });
      // A server that ignores Range would send the whole film, so drop it.
      if (response.status !== 206) {
        request.abort();
        return null;
      }
      return new Uint8Array(await response.arrayBuffer());
    } finally {
      signal.removeEventListener('abort', stop);
    }
  };
}

function fileReader(uri: string): ReadRange {
  return async (offset, length) => {
    const handle = new File(uri).open();
    try {
      handle.offset = offset;
      return handle.readBytes(length);
    } finally {
      handle.close();
    }
  };
}

/** The chapters of a stream or downloaded file. Empty when there are none or they cannot be read. */
export async function loadChapters(url: string, headers: Record<string, string>, signal: AbortSignal): Promise<Chapter[]> {
  try {
    return await readChapters(/^https?:/i.test(url) ? httpReader(url, headers, signal) : fileReader(url));
  } catch {
    return [];
  }
}
