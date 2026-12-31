/** The genres offered on an empty search, with the TMDB discover filter for each type that has one. */
export const BROWSE_GENRES = [
  // TMDB files TV action under "Action & Adventure" and TV sci-fi under "Sci-Fi & Fantasy".
  { id: 'action', label: 'Action', color: '#3b2c52', movie: { with_genres: '28' }, tv: { with_genres: '10759' } },
  { id: 'scifi', label: 'Sci-Fi', color: '#1d4247', movie: { with_genres: '878' }, tv: { with_genres: '10765' } },
  { id: 'horror', label: 'Horror', color: '#5a3228', movie: { with_genres: '27' }, tv: null },
  { id: 'romance', label: 'Romance', color: '#22355e', movie: { with_genres: '10749' }, tv: null },
  {
    id: 'anime',
    label: 'Anime',
    color: '#4a4420',
    movie: { with_genres: '16', with_original_language: 'ja' },
    tv: { with_genres: '16', with_original_language: 'ja' },
  },
  { id: 'docs', label: 'Docs', color: '#3b2340', movie: { with_genres: '99' }, tv: { with_genres: '99' } },
] as const;

export type BrowseGenre = (typeof BROWSE_GENRES)[number];
