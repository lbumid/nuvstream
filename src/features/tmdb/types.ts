export type TmdbMediaType = 'movie' | 'tv';

export type TmdbSummary = {
  id: number;
  mediaType: TmdbMediaType;
  title: string;
  year: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  rating: number | null;
};

export type TmdbSeasonSummary = {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string | null;
  posterUrl: string | null;
};

export type TmdbEpisode = {
  episodeNumber: number;
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  stillUrl: string | null;
};

export type TmdbDetails = TmdbSummary & {
  imdbId: string | null;
  /** The title drawn as artwork, when TMDB has one. */
  logoUrl: string | null;
  runtimeMinutes: number | null;
  genres: string[];
  seasons: TmdbSeasonSummary[];
  alternativeTitles: string[];
};

export type ResolvedTmdbRef = {
  id: number;
  mediaType: TmdbMediaType;
  imdbId: string | null;
};
