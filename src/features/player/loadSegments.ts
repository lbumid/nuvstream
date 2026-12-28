import ky from 'ky';

import { type IntroDbResponse, introDbSegments, type Segment } from './skip';

const BASE_URL = 'https://api.introdb.app';

/** Intro, recap and outro times from IntroDB. Only the IMDb id and episode number are sent. */
export async function loadSegments(
  imdbId: string,
  episode: { season: number; episode: number } | null,
  signal?: AbortSignal,
): Promise<Segment[]> {
  if (!/^tt\d+$/.test(imdbId)) return [];
  const searchParams: Record<string, string | number> = { imdb_id: imdbId, ...(episode ?? { is_movie: 'true' }) };
  try {
    const response = await ky.get(`${BASE_URL}/segments`, { searchParams, signal, timeout: 10_000 }).json<IntroDbResponse>();
    return introDbSegments(response);
  } catch {
    return [];
  }
}
