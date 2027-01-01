import { getPluginManager } from '@/shared/services/plugins/platform';
import { getOmdbApiKey } from '@/shared/services/sources/plugin-settings';

import { fetchOmdbRatings, type OmdbData, parseOmdbApiKeys } from './omdb-client';

export type { OmdbData };

/** Fetches IMDb, Rotten Tomatoes, and Metacritic scores using the OMDb key(s) from Settings or build env. */
export async function getOmdbRatings(imdbId: string): Promise<OmdbData | null> {
  if (!imdbId) return null;
  const manager = await getPluginManager();
  const keys = parseOmdbApiKeys(getOmdbApiKey(manager.store));
  if (keys.length === 0) return null;
  return fetchOmdbRatings(imdbId, keys);
}
