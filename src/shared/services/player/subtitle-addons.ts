/** Subtitles from Stremio add-ons, for titles whose sources bring none. */

import type { PluginStore } from '../plugins/database.ts';
import type { SubtitleTrack } from '../sources/types.ts';

const KEY = 'subtitle_addons';

/** `url` is the add-on's address without "/manifest.json". */
export type SubtitleAddon = { url: string; name: string };

export const OPENSUBTITLES: SubtitleAddon = { url: 'https://opensubtitles-v3.strem.io', name: 'OpenSubtitles v3' };

export function getSubtitleAddons(store: PluginStore): SubtitleAddon[] {
  try {
    const saved: unknown = JSON.parse(store.getSetting(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((a) => typeof a?.url === 'string' && typeof a?.name === 'string') : [];
  } catch {
    return [];
  }
}

export const saveSubtitleAddons = (store: PluginStore, addons: SubtitleAddon[]) => store.setSetting(KEY, JSON.stringify(addons));

/** The base address from what someone pasted, or null when it is not one. */
export function addonBaseUrl(text: string): string | null {
  const url = text.trim().replace(/^stremio:\/\//i, 'https://').replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/i.test(url) ? url : null;
}

export type AddonManifest = { name?: string; resources?: (string | { name?: string })[] };

export const offersSubtitles = (manifest: AddonManifest) =>
  (manifest.resources ?? []).some((resource) => (typeof resource === 'string' ? resource : resource?.name) === 'subtitles');

export function addonSubtitlesPath(imdbId: string, episode: { season: number; episode: number } | null): string {
  return episode ? `/subtitles/series/${imdbId}:${episode.season}:${episode.episode}.json` : `/subtitles/movie/${imdbId}.json`;
}

export function addonTracks(addon: SubtitleAddon, response: { subtitles?: { url?: unknown; lang?: unknown }[] }): SubtitleTrack[] {
  const seen = new Set<string>();
  return (response.subtitles ?? []).flatMap(({ url, lang }) => {
    if (typeof url !== 'string' || !/^https?:/.test(url) || seen.has(url)) return [];
    seen.add(url);
    return [{ url, language: typeof lang === 'string' && lang ? lang : 'und', addon: addon.name }];
  });
}
