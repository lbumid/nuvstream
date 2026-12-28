/** OMDb adds IMDb, Rotten Tomatoes and Metacritic scores. It is skipped unless a key is set at build time. */
const OMDB_API_KEY = process.env.EXPO_PUBLIC_OMDB_API_KEY ?? '';

export type OmdbData = {
  rated?: string;
  rottenTomatoes?: string;
  metascore?: string;
  imdbRating?: string;
  director?: string;
  writer?: string;
};

const known = (value?: string) => (value && value !== 'N/A' ? value : undefined);

export async function getOmdbRatings(imdbId: string): Promise<OmdbData | null> {
  if (!OMDB_API_KEY || !imdbId) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${OMDB_API_KEY}`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      Response: 'True' | 'False';
      Rated?: string;
      Director?: string;
      Writer?: string;
      Metascore?: string;
      imdbRating?: string;
      Ratings?: { Source: string; Value: string }[];
    };
    if (data.Response !== 'True') return null;
    return {
      rated: known(data.Rated),
      rottenTomatoes: data.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value,
      metascore: known(data.Metascore),
      imdbRating: known(data.imdbRating),
      director: known(data.Director),
      writer: known(data.Writer),
    };
  } catch {
    // Extra scores are optional; the page is complete without them.
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
