import ky from 'ky';

import { redactSecrets } from '../../utils/redact.ts';
import type {
  ResolvedTmdbRef,
  TmdbDetails,
  TmdbEpisode,
  TmdbMediaType,
  TmdbSeasonSummary,
  TmdbSummary,
} from './types.ts';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

function extractYear(dateStr: string | null | undefined): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const year = Number(dateStr.slice(0, 4));
  return Number.isFinite(year) && year > 1800 ? year : null;
}

function imageUrl(path: string | null | undefined, size: string): string | null {
  return path ? `${TMDB_IMAGE_BASE}/${size}${path}` : null;
}

export class TmdbError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = 'TmdbError';
    this.code = code;
    this.retryable = retryable;
  }
}

export type TmdbClientOptions = {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  language?: string;
};

export class TmdbClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly language: string;
  private readonly http: ReturnType<typeof ky.create>;

  constructor(options: TmdbClientOptions) {
    const trimmed = options.apiKey.trim();
    if (!trimmed) {
      throw new TmdbError('TMDB_KEY_MISSING', 'TMDB API key is required');
    }
    this.apiKey = trimmed;
    this.baseUrl = (options.baseUrl ?? TMDB_BASE_URL).replace(/\/+$/, '');
    this.language = options.language ?? 'en-US';
    this.http = ky.create({
      timeout: options.timeoutMs ?? 15_000,
      retry: 1,
      throwHttpErrors: false,
    });
  }

  private async requestJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const search = new URLSearchParams({
      language: this.language,
      ...params,
    });
    const isBearer = this.apiKey.includes('.') && this.apiKey.length > 40;
    if (!isBearer) {
      search.set('api_key', this.apiKey);
    }
    const url = `${this.baseUrl}${path}?${search.toString()}`;
    let res: Response;
    try {
      res = await this.http.get(url, {
        headers: isBearer ? { Authorization: `Bearer ${this.apiKey}` } : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new TmdbError('TMDB_NETWORK_ERROR', redactSecrets(msg, [this.apiKey]), true);
    }
    if (!res.ok) {
      const retryable = res.status >= 500 || res.status === 429;
      throw new TmdbError(
        res.status === 401 ? 'TMDB_UNAUTHORIZED' : 'TMDB_HTTP_ERROR',
        `TMDB HTTP ${res.status} on ${path}`,
        retryable,
      );
    }
    return (await res.json()) as T;
  }

  async trending(mediaType: TmdbMediaType | 'all' = 'all', page = 1): Promise<TmdbSummary[]> {
    const data = await this.requestJson<{ results?: Record<string, unknown>[] }>(
      `/trending/${mediaType}/week`,
      { page: String(page) },
    );
    return (data.results ?? [])
      .map((item) => this.mapSummary(item, mediaType === 'all' ? undefined : mediaType))
      .filter((x): x is TmdbSummary => x !== null);
  }

  async searchMulti(query: string, page = 1): Promise<TmdbSummary[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const data = await this.requestJson<{ results?: Record<string, unknown>[] }>(
      '/search/multi',
      { query: trimmed, page: String(page), include_adult: 'false' },
    );
    return (data.results ?? [])
      .map((item) => this.mapSummary(item))
      .filter((x): x is TmdbSummary => x !== null);
  }

  async getDetails(id: number, mediaType: TmdbMediaType): Promise<TmdbDetails> {
    const data = await this.requestJson<Record<string, unknown>>(`/${mediaType}/${id}`, {
      append_to_response: 'external_ids,alternative_titles,images',
      // Without this, logos that carry no language are left out.
      include_image_language: `${this.language.slice(0, 2)},en,null`,
    });
    const base = this.mapSummary(data, mediaType);
    if (!base) {
      throw new TmdbError('TMDB_INVALID_RESPONSE', `Invalid details for ${mediaType}/${id}`);
    }
    const externalIds = (data.external_ids ?? {}) as Record<string, unknown>;
    const rawSeasons = Array.isArray(data.seasons) ? (data.seasons as Record<string, unknown>[]) : [];
    const seasons: TmdbSeasonSummary[] = rawSeasons.map((s) => ({
      seasonNumber: Number(s.season_number ?? 0),
      name: String(s.name ?? `Season ${s.season_number ?? 0}`),
      episodeCount: Number(s.episode_count ?? 0),
      airDate: typeof s.air_date === 'string' ? s.air_date : null,
      posterUrl: imageUrl(typeof s.poster_path === 'string' ? s.poster_path : null, 'w342'),
    }));

    const altWrapper = (data.alternative_titles ?? {}) as Record<string, unknown>;
    const altList = Array.isArray(altWrapper.titles)
      ? altWrapper.titles
      : Array.isArray(altWrapper.results)
        ? altWrapper.results
        : [];
    const alternativeTitles = altList
      .map((entry) => {
        const obj = entry as Record<string, unknown>;
        return typeof obj.title === 'string' ? obj.title : null;
      })
      .filter((t): t is string => Boolean(t));

    const genresRaw = Array.isArray(data.genres) ? (data.genres as Record<string, unknown>[]) : [];
    const images = (data.images ?? {}) as { logos?: { file_path?: string; iso_639_1?: string | null }[] };
    // The app cannot draw SVG logos.
    const logos = (images.logos ?? []).filter((logo) => logo.file_path && !logo.file_path.endsWith('.svg'));
    const language = this.language.slice(0, 2);
    const logo = logos.find((l) => l.iso_639_1 === language) ?? logos.find((l) => l.iso_639_1 === 'en') ?? logos[0];
    return {
      ...base,
      logoUrl: imageUrl(logo?.file_path, 'w500'),
      imdbId:
        typeof externalIds.imdb_id === 'string'
          ? externalIds.imdb_id
          : typeof data.imdb_id === 'string'
            ? data.imdb_id
            : null,
      runtimeMinutes:
        typeof data.runtime === 'number'
          ? data.runtime
          : Array.isArray(data.episode_run_time) && typeof data.episode_run_time[0] === 'number'
            ? (data.episode_run_time[0] as number)
            : null,
      genres: genresRaw.map((g) => String(g.name ?? '')).filter(Boolean),
      seasons,
      alternativeTitles,
    };
  }

  async getSeason(tvId: number, seasonNumber: number): Promise<TmdbEpisode[]> {
    const data = await this.requestJson<{ episodes?: Record<string, unknown>[] }>(
      `/tv/${tvId}/season/${seasonNumber}`,
    );
    return (data.episodes ?? []).map((ep) => ({
      episodeNumber: Number(ep.episode_number ?? 0),
      seasonNumber: Number(ep.season_number ?? seasonNumber),
      name: String(ep.name ?? `Episode ${ep.episode_number ?? 0}`),
      overview: typeof ep.overview === 'string' ? ep.overview : '',
      airDate: typeof ep.air_date === 'string' ? ep.air_date : null,
      stillUrl: imageUrl(typeof ep.still_path === 'string' ? ep.still_path : null, 'w300'),
    }));
  }

  /** Converts an IMDb ID (e.g. "tt0903747") into a TMDB ID + media type (SR-6). */
  async findByImdbId(imdbId: string): Promise<ResolvedTmdbRef | null> {
    const normalized = imdbId.trim();
    if (!/^tt\d+$/i.test(normalized)) {
      throw new TmdbError('INVALID_IMDB_ID', `Invalid IMDb ID: ${normalized}`);
    }
    const data = await this.requestJson<{
      movie_results?: Record<string, unknown>[];
      tv_results?: Record<string, unknown>[];
    }>(`/find/${encodeURIComponent(normalized)}`, { external_source: 'imdb_id' });

    const movie = data.movie_results?.[0];
    if (movie && typeof movie.id === 'number') {
      return { id: movie.id, mediaType: 'movie', imdbId: normalized };
    }
    const tv = data.tv_results?.[0];
    if (tv && typeof tv.id === 'number') {
      return { id: tv.id, mediaType: 'tv', imdbId: normalized };
    }
    return null;
  }

  private mapSummary(
    item: Record<string, unknown>,
    forcedType?: TmdbMediaType,
  ): TmdbSummary | null {
    const rawType = forcedType ?? item.media_type;
    if (rawType !== 'movie' && rawType !== 'tv') return null;
    const id = Number(item.id);
    if (!Number.isFinite(id) || id <= 0) return null;
    const title = String(item.title ?? item.name ?? '').trim();
    if (!title) return null;
    const dateStr =
      typeof item.release_date === 'string'
        ? item.release_date
        : typeof item.first_air_date === 'string'
          ? item.first_air_date
          : null;
    return {
      id,
      mediaType: rawType,
      title,
      year: extractYear(dateStr),
      posterUrl: imageUrl(typeof item.poster_path === 'string' ? item.poster_path : null, 'w342'),
      backdropUrl: imageUrl(
        typeof item.backdrop_path === 'string' ? item.backdrop_path : null,
        'w780',
      ),
      overview: typeof item.overview === 'string' ? item.overview : '',
      rating: typeof item.vote_average === 'number' ? item.vote_average : null,
    };
  }
}
