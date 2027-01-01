/** Subtitles from Stremio add-ons, for titles whose sources bring none. */

import { addonOffers } from '../addons/manifest.ts';
import { type Addon, listAddons } from '../addons/store.ts';
import type { PluginStore } from '../plugins/database.ts';
import type { SubtitleTrack } from '../sources/types.ts';

export const OPENSUBTITLES = { manifestUrl: 'https://opensubtitles-v3.strem.io/manifest.json', name: 'OpenSubtitles v3' };

/** An add-on whose manifest is not known yet was saved for its subtitles. */
export const hasSubtitles = (addon: Addon) => !addon.manifest || addonOffers(addon.manifest, 'subtitles');

export const getSubtitleAddons = (store: PluginStore): Addon[] =>
  listAddons(store).filter((addon) => addon.enabled && hasSubtitles(addon));

export function addonTracks(addon: { name: string }, response: unknown): SubtitleTrack[] {
  const subtitles = (response as { subtitles?: unknown } | null)?.subtitles;
  if (!Array.isArray(subtitles)) return [];
  const seen = new Set<string>();
  return subtitles.flatMap((entry) => {
    const { url, lang } = (entry ?? {}) as { url?: unknown; lang?: unknown };
    if (typeof url !== 'string' || !/^https?:/.test(url) || seen.has(url)) return [];
    seen.add(url);
    return [{ url, language: typeof lang === 'string' && lang ? lang : 'und', addon: addon.name }];
  });
}
