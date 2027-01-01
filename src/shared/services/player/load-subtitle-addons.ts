import { fetchAddonJson } from '../addons/load.ts';
import { addonAccepts } from '../addons/manifest.ts';
import type { Addon } from '../addons/store.ts';
import { resourceUrl } from '../addons/url.ts';
import type { SubtitleTrack } from '../sources/types.ts';
import { addonTracks } from './subtitle-addons.ts';

/** Every add-on's subtitles. One that fails is left out. Only the IMDb id and episode number are sent. */
export async function loadAddonSubtitles(
  addons: Addon[],
  imdbId: string,
  episode: { season: number; episode: number } | null,
  signal?: AbortSignal,
  load: (url: string) => Promise<unknown> = fetchAddonJson,
): Promise<SubtitleTrack[]> {
  if (!/^tt\d+$/.test(imdbId)) return [];
  const type = episode ? 'series' : 'movie';
  const id = episode ? `${imdbId}:${episode.season}:${episode.episode}` : imdbId;
  const lists = await Promise.all(
    addons
      .filter((addon) => !addon.manifest || addonAccepts(addon.manifest, 'subtitles', type, id))
      .map((addon) =>
        load(resourceUrl(addon.manifestUrl, 'subtitles', type, id))
          .then((response) => addonTracks(addon, response))
          .catch(() => []),
      ),
  );
  return signal?.aborted ? [] : lists.flat();
}
