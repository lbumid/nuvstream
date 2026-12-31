export type MediaType = "movie" | "tv";

export type CatalogItem = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  media_type?: MediaType | "person" | "collection";
};

export type CatalogGenre = { id: number; name: string };

export type CatalogSeason = {
  id: number;
  name: string;
  season_number: number;
  episode_count: number;
  poster_path: string | null;
  air_date: string | null;
};

export type CatalogLogo = {
  file_path: string;
  aspect_ratio: number;
  iso_639_1?: string | null;
  width?: number;
  height?: number;
};

export type CatalogCrewMember = {
  id: number;
  name: string;
  job: string;
  department: string;
  profile_path?: string | null;
};

export type CatalogProductionCompany = {
  id: number;
  name: string;
  logo_path?: string | null;
  origin_country?: string;
};

export type CatalogCompanyDetails = CatalogProductionCompany & {
  description?: string;
  headquarters?: string;
  homepage?: string;
  parent_company?: CatalogProductionCompany | null;
};

export type CatalogDetails = CatalogItem & {
  imdb_id?: string;
  external_ids?: { imdb_id?: string };
  genres: CatalogGenre[];
  original_language?: string;
  original_name?: string;
  origin_country?: string[];
  production_companies?: CatalogProductionCompany[];
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  tagline?: string;
  status?: string;
  belongs_to_collection?: {
    id: number;
    name: string;
    poster_path: string | null;
    backdrop_path: string | null;
  } | null;
  seasons?: CatalogSeason[];
  images?: {
    logos?: CatalogLogo[];
    backdrops?: { file_path: string; aspect_ratio: number }[];
    posters?: { file_path: string; aspect_ratio: number }[];
  };
  alternative_titles?: { titles?: { title: string }[]; results?: { title: string }[] };
  videos?: {
    results: {
      id: string;
      key: string;
      name: string;
      site: string;
      type: string;
      official?: boolean;
      published_at?: string;
    }[];
  };
  credits?: {
    cast: CatalogCastMember[];
    crew: CatalogCrewMember[];
  };
  recommendations?: {
    results: CatalogItem[];
  };
};

export type CatalogCastMember = {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
  order: number;
};

export type CatalogSearchItem = CatalogItem & {
  media_type?: MediaType | "person" | "collection";
};

export type CatalogEpisode = {
  id: number;
  episode_number: number;
  season_number: number;
  name: string;
  overview: string;
  still_path: string | null;
  air_date: string;
  vote_average: number;
};

export type CatalogSeasonDetails = {
  id: number;
  season_number: number;
  episodes: CatalogEpisode[];
};

/**
 * TMDB's certification endpoints give an official age rating (e.g. "PG-13",
 * "TV-MA") and, for movies only, a coarse `descriptors` list (e.g. "Violence",
 * "Language") when the source country provided one — not a
 * category+severity breakdown. See shared/services/player.
 */
export type CatalogCertification = {
  certification: string;
  descriptors: string[];
} | null;

export type CatalogPerson = {
  id: number;
  name: string;
  biography: string;
  profile_path: string | null;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  known_for_department: string;
};

export type CatalogPersonCredit = CatalogItem & {
  character?: string;
  job?: string;
  department?: string;
  popularity?: number;
};

export type CatalogPersonExternalIds = {
  imdb_id: string | null;
  instagram_id: string | null;
  twitter_id: string | null;
  facebook_id: string | null;
  wikidata_id: string | null;
};

export type CatalogPersonImage = {
  file_path: string;
  width: number;
  height: number;
  aspect_ratio: number;
};

export type CatalogCollection = {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  parts: CatalogItem[];
};
