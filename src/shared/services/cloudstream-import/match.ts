// Finds the TMDB title for each title of a backup: by saved ids, then by exact title, type and year.
import { normalizeTitle } from '../matching/matcher.ts';
import type { TmdbClient } from '../metadata/tmdb-client.ts';
import type { TmdbMediaType } from '../metadata/types.ts';
import type { BackupTitle } from './parse.ts';

export type TmdbLookup = Pick<TmdbClient, 'requestJson' | 'findByImdbId'>;

export type TmdbTitle = { id: number; mediaType: TmdbMediaType; title: string; posterPath: string | null };

export type MatchResult = {
  /** By CloudStream id. */
  matched: Map<number, TmdbTitle>;
  unmatched: string[];
  /** TMDB could not be asked about these. Importing again tries them again. */
  unchecked: string[];
  keyRejected: boolean;
};

type Found = {
  id?: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
};

const AT_ONCE = 4;

function toTitle(found: Found, mediaType: TmdbMediaType): TmdbTitle | null {
  const title = found.title ?? found.name;
  return found.id && title ? { id: found.id, mediaType, title, posterPath: found.poster_path ?? null } : null;
}

const codeOf = (err: unknown) => (err as { code?: string } | null)?.code;

async function byIds(title: BackupTitle, tmdb: TmdbLookup): Promise<TmdbTitle | null> {
  try {
    const ref = title.imdbId ? await tmdb.findByImdbId(title.imdbId) : null;
    const id = ref?.id ?? title.tmdbId;
    const type = ref?.mediaType ?? title.type;
    if (!id || !type) return null;
    return toTitle(await tmdb.requestJson<Found>(`/${type}/${id}`), type);
  } catch (err) {
    if (codeOf(err) === 'TMDB_UNAUTHORIZED') throw err;
    // A stale id: the title may still be found by name.
    return null;
  }
}

async function byName(title: BackupTitle, tmdb: TmdbLookup): Promise<TmdbTitle | null> {
  const wanted = normalizeTitle(title.name);
  // A name with no Latin letters or digits normalises to nothing and cannot be compared.
  if (!wanted || !title.type) return null;
  const data = await tmdb.requestJson<{ results?: Found[] }>(`/search/${title.type}`, {
    query: title.name,
    include_adult: 'false',
  });
  const exact = (data.results ?? []).filter((found) => {
    const names = [found.title, found.name, found.original_title, found.original_name];
    const year = Number((found.release_date ?? found.first_air_date ?? '').slice(0, 4));
    return names.some((n) => n && normalizeTitle(n) === wanted) && (title.year === null || year === title.year);
  });
  return exact.length === 1 ? toTitle(exact[0]!, title.type) : null;
}

export async function matchTitles(
  titles: BackupTitle[],
  tmdb: TmdbLookup,
  onProgress?: (done: number) => void,
): Promise<MatchResult> {
  const result: MatchResult = { matched: new Map(), unmatched: [], unchecked: [], keyRejected: false };
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < titles.length && !result.keyRejected) {
      const title = titles[next++]!;
      try {
        const found = (await byIds(title, tmdb)) ?? (await byName(title, tmdb));
        if (found) result.matched.set(title.id, found);
        else result.unmatched.push(title.name);
      } catch (err) {
        if (codeOf(err) === 'TMDB_UNAUTHORIZED') result.keyRejected = true;
        else result.unchecked.push(title.name);
      }
      onProgress?.(++done);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return result;
}
