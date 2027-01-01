import type { InstalledPlugin } from '../plugins/types.ts';
import { type Provider, pluginProviders } from '../providers/providers.ts';
import type { StreamSource } from '../sources/types.ts';
import type { DownloadRecord } from './types.ts';

/**
 * Which provider of the download's extension to ask for a new link: the one it came from, or the
 * first when that is not saved or no longer there.
 */
export function refreshProvider(
  record: Pick<DownloadRecord, 'pluginId' | 'providerId'>,
  plugins: InstalledPlugin[],
): (provider: Provider) => boolean {
  const known = plugins
    .filter((p) => p.id === record.pluginId)
    .flatMap((p) => pluginProviders(p))
    .some((p) => p.id === record.providerId);
  return (p) => (known ? p.id === record.providerId : p.first);
}

/** Finds the source a download came from among freshly resolved ones, or null if it is gone. */
export function pickRefreshedSource(
  record: Pick<DownloadRecord, 'provider' | 'streamType' | 'quality' | 'sourceTitle'> & { pluginId?: string },
  sources: StreamSource[],
): StreamSource | null {
  // Two add-ons can share a name, so the same provider goes first. A new address changes its id.
  const own = sources.filter((s) => s.pluginId === record.pluginId);
  // Another type or quality would not continue the same file.
  const same = (own.length ? own : sources).filter(
    (s) =>
      s.downloadable &&
      s.provider === record.provider &&
      s.type === record.streamType &&
      (s.quality ?? null) === record.quality,
  );
  const exact = same.find((s) => (s.title ?? null) === record.sourceTitle);
  return exact ?? (same.length === 1 ? same[0]! : null);
}
