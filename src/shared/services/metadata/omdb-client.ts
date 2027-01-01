export type OmdbData = {
  rated?: string;
  rottenTomatoes?: string;
  metascore?: string;
  imdbRating?: string;
  director?: string;
  writer?: string;
};

type OmdbResponse = {
  Response: 'True' | 'False';
  Error?: string;
  Rated?: string;
  Director?: string;
  Writer?: string;
  Metascore?: string;
  imdbRating?: string;
  Ratings?: { Source: string; Value: string }[];
};

const known = (value?: string) => (value && value !== 'N/A' ? value : undefined);

/** Parses one or more comma/whitespace-separated OMDb API keys, preserving order and dropping duplicates. */
export function parseOmdbApiKeys(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const key = part.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

/** True when retrying with a backup OMDb API key can succeed (quota hit, invalid key, or transient block). */
function shouldTryNextKey(error?: string): boolean {
  if (!error) return false;
  return /limit|invalid api key|unauthorized|blocked/i.test(error);
}

/** Queries OMDb for IMDb, Rotten Tomatoes, and Metacritic scores, falling back across keys on quota/auth errors. */
export async function fetchOmdbRatings(
  imdbId: string,
  keys: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<OmdbData | null> {
  if (!imdbId || keys.length === 0) return null;

  for (const apiKey of keys) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetchImpl(
        `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(apiKey)}`,
        { signal: controller.signal },
      );
      if (!res.ok) {
        if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) continue;
        return null;
      }
      const data = (await res.json()) as OmdbResponse;
      if (data.Response !== 'True') {
        if (shouldTryNextKey(data.Error)) continue;
        return null;
      }
      return {
        rated: known(data.Rated),
        rottenTomatoes: data.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value,
        metascore: known(data.Metascore),
        imdbRating: known(data.imdbRating),
        director: known(data.Director),
        writer: known(data.Writer),
      };
    } catch {
      // Try backup key on transient network failure or timeout.
      continue;
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}
