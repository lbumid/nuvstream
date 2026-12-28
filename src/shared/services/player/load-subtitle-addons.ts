import ky from 'ky';

import type { SubtitleTrack } from '@/shared/services/sources/types';
import { type AddonManifest, addonBaseUrl, addonSubtitlesPath, addonTracks, offersSubtitles, type SubtitleAddon } from './subtitle-addons';

/** Checks that the address belongs to an add-on with subtitles, and reads its name. */
export async function readSubtitleAddon(text: string): Promise<SubtitleAddon> {
  const url = addonBaseUrl(text);
  if (!url) throw new Error('Enter the address of an add-on.');
  const manifest = await ky
    .get(`${url}/manifest.json`, { timeout: 15_000 })
    .json<AddonManifest>()
    .catch(() => {
      throw new Error('No add-on answers at this address.');
    });
  if (!offersSubtitles(manifest)) throw new Error('This add-on has no subtitles.');
  return { url, name: manifest.name?.trim() || new URL(url).hostname };
}

/** Every add-on's subtitles. One that fails is left out. Only the IMDb id and episode number are sent. */
export async function loadAddonSubtitles(
  addons: SubtitleAddon[],
  imdbId: string,
  episode: { season: number; episode: number } | null,
  signal?: AbortSignal,
): Promise<SubtitleTrack[]> {
  if (!/^tt\d+$/.test(imdbId)) return [];
  const lists = await Promise.all(
    addons.map((addon) =>
      ky
        .get(`${addon.url}${addonSubtitlesPath(imdbId, episode)}`, { signal, timeout: 15_000 })
        .json<{ subtitles?: { url?: unknown; lang?: unknown }[] }>()
        .then((response) => addonTracks(addon, response))
        .catch(() => []),
    ),
  );
  return lists.flat();
}
