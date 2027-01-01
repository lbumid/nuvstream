import { isDataSaving } from '@/shared/state/data-saver';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';

import type {
  CatalogCertification,
  CatalogCollection,
  CatalogCompanyDetails,
  CatalogDetails,
  CatalogItem,
  CatalogLogo,
  CatalogPerson,
  CatalogPersonCredit,
  CatalogPersonExternalIds,
  CatalogPersonImage,
  CatalogSearchItem,
  CatalogSeasonDetails,
  MediaType,
} from './catalog.types';
import { TmdbClient } from './tmdb-client';

const CERTIFICATION_REGION = 'US';

type ImageSize = 'w92' | 'w154' | 'w185' | 'w300' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original';

/** Smaller sizes for data saver, one step down from each. */
const SAVER_SIZE: Partial<Record<ImageSize, ImageSize>> = {
  original: 'w780',
  w1280: 'w780',
  w780: 'w500',
  w500: 'w342',
  w342: 'w185',
  w300: 'w185',
  w154: 'w92',
};

export function tmdbImageUrl(path: string | null | undefined, size: ImageSize = 'w342'): string | null {
  if (!path) return null;
  const chosen = isDataSaving() ? (SAVER_SIZE[size] ?? size) : size;
  return `https://image.tmdb.org/t/p/${chosen}${path}`;
}

/** Failures throw, so React Query can tell an outage or a bad key from "no results". */
async function request<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const manager = await getPluginManager();
  const apiKey = getTmdbApiKey(manager.store);
  if (!apiKey) throw new Error('Add a TMDB API key in Settings.');
  return new TmdbClient({ apiKey }).requestJson<T>(path, params);
}

async function list(path: string, page: number): Promise<CatalogItem[]> {
  const data = await request<{ results?: CatalogItem[] }>(path, { page: String(page) });
  return data.results ?? [];
}

export const tmdb = {
  getTrending: (type: MediaType, page = 1) => list(`/trending/${type}/week`, page),
  getPopular: (type: MediaType, page = 1) => list(`/${type}/popular`, page),
  getTopRated: (type: MediaType, page = 1) => list(`/${type}/top_rated`, page),

  async search(query: string, page = 1): Promise<CatalogSearchItem[]> {
    const data = await request<{ results?: CatalogSearchItem[] }>('/search/multi', {
      query: query.trim(),
      include_adult: 'false',
      page: String(page),
    });
    return (data.results ?? []).filter((r) => r.media_type === 'movie' || r.media_type === 'tv');
  },

  getDetails: (id: number, type: MediaType) =>
    request<CatalogDetails>(`/${type}/${id}`, {
      append_to_response: 'external_ids,images,videos,credits,recommendations,alternative_titles',
      include_image_language: 'en,null',
    }),

  /** The title alone, for when only its poster is needed. */
  getSummary: (id: number, type: MediaType) => request<{ poster_path?: string | null }>(`/${type}/${id}`),

  getImages: (id: number, type: MediaType) =>
    request<{ logos?: CatalogLogo[] }>(`/${type}/${id}/images`, { include_image_language: 'en,null' }),

  getSeason: (tvId: number, season: number) => request<CatalogSeasonDetails>(`/tv/${tvId}/season/${season}`),

  async getCertification(id: number, type: MediaType): Promise<CatalogCertification> {
    if (type === 'movie') {
      const data = await request<{
        results: { iso_3166_1: string; release_dates: { certification: string; descriptors?: string[] }[] }[];
      }>(`/movie/${id}/release_dates`);
      const entry = data.results
        .find((r) => r.iso_3166_1 === CERTIFICATION_REGION)
        ?.release_dates.find((d) => d.certification);
      return entry ? { certification: entry.certification, descriptors: entry.descriptors ?? [] } : null;
    }
    const data = await request<{ results: { iso_3166_1: string; rating: string }[] }>(`/tv/${id}/content_ratings`);
    const region = data.results.find((r) => r.iso_3166_1 === CERTIFICATION_REGION && r.rating);
    return region ? { certification: region.rating, descriptors: [] } : null;
  },

  getPerson: (id: number) => request<CatalogPerson>(`/person/${id}`),

  /** Cast and crew together; cast entries get the "Acting" department, which TMDB leaves out. */
  async getPersonCredits(id: number): Promise<CatalogPersonCredit[]> {
    const data = await request<{ cast?: CatalogPersonCredit[]; crew?: CatalogPersonCredit[] }>(
      `/person/${id}/combined_credits`,
    );
    return [...(data.cast ?? []).map((c) => ({ ...c, department: 'Acting' })), ...(data.crew ?? [])]
      .filter((c) => c.media_type === 'movie' || c.media_type === 'tv')
      .sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0));
  },

  getPersonExternalIds: (id: number) => request<CatalogPersonExternalIds>(`/person/${id}/external_ids`),

  async getPersonImages(id: number): Promise<CatalogPersonImage[]> {
    const data = await request<{ profiles?: CatalogPersonImage[] }>(`/person/${id}/images`);
    return data.profiles ?? [];
  },

  getCollection: (id: number) => request<CatalogCollection>(`/collection/${id}`),

  getCompany: (id: number) => request<CatalogCompanyDetails>(`/company/${id}`),

  /** Popular titles matching a discover filter, such as a genre. */
  async discover(type: MediaType, filter: Record<string, string>, page = 1): Promise<CatalogItem[]> {
    const data = await request<{ results?: CatalogItem[] }>(`/discover/${type}`, {
      ...filter,
      include_adult: 'false',
      sort_by: 'popularity.desc',
      page: String(page),
    });
    return (data.results ?? []).map((item) => ({ ...item, media_type: item.media_type ?? type }));
  },

  async getCompanyTitles(id: number, type: MediaType, page = 1): Promise<CatalogItem[]> {
    const data = await request<{ results?: CatalogItem[] }>(`/discover/${type}`, {
      with_companies: String(id),
      sort_by: 'popularity.desc',
      page: String(page),
    });
    return (data.results ?? []).map((item) => ({ ...item, media_type: item.media_type ?? type }));
  },
};
