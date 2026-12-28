import type { StreamSource } from '../sources/types.ts';

const usable = (s: StreamSource) => s.downloadable && !s.drm && s.type !== 'torrent';

/**
 * Picks a source without asking: the provider already used for this show, then 1080p, then the
 * next best below it. Anything larger is only used when there is nothing else.
 */
export function pickDownloadSource(sources: StreamSource[], provider?: string | null, maxHeight = 1080): StreamSource | null {
  const rank = (s: StreamSource) => {
    const height = s.quality ?? 0;
    const quality = height > maxHeight ? -1 : height;
    return (s.provider === provider ? 100_000 : 0) + quality;
  };
  return sources.filter(usable).sort((a, b) => rank(b) - rank(a))[0] ?? null;
}

/** Resolves sources until there is a usable one, then allows a little longer for a better one. */
export async function findDownloadSource(
  resolve: (onSource: (source: StreamSource) => void, signal: AbortSignal) => Promise<unknown>,
  options: { provider?: string | null; signal: AbortSignal; settleMs?: number; maxHeight?: number },
): Promise<StreamSource | null> {
  const enough = new AbortController();
  const stop = () => enough.abort();
  options.signal.addEventListener('abort', stop);
  const found: StreamSource[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await resolve((source) => {
      found.push(source);
      if (usable(source)) timer ??= setTimeout(stop, options.settleMs ?? 8000);
    }, enough.signal);
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener('abort', stop);
  }
  return options.signal.aborted ? null : pickDownloadSource(found, options.provider, options.maxHeight);
}
