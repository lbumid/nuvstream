import ky from 'ky';

import {
  type AniListMedia,
  type AniSkipResponse,
  type AnimeSkipEpisode,
  aniSkipSegments,
  animeSkipSegments,
  pickAnime,
} from './anime-skip';
import { mergeSegments, type Segment } from './skip';

const SEARCH = `query ($search: String) {
  Page(perPage: 15) { media(search: $search, type: ANIME) { id idMal format episodes title { romaji english } } }
}`;

async function findAnime(titles: string[], season: number | null, episode: number, signal?: AbortSignal) {
  // AniList finds later seasons more reliably when the season is part of the search.
  const search = season && season > 1 ? `${titles[0]} season ${season}` : titles[0];
  const response = await ky
    .post('https://graphql.anilist.co', { json: { query: SEARCH, variables: { search } }, signal, timeout: 10_000, retry: 0 })
    .json<{ data: { Page: { media: AniListMedia[] } } }>();
  return pickAnime(response.data.Page.media, titles, season, episode);
}

async function fromAniSkip(malId: number, episode: number, signal?: AbortSignal): Promise<Segment[]> {
  const types = ['op', 'ed', 'recap', 'mixed-op', 'mixed-ed'].map((type) => `types=${type}`).join('&');
  const url = `https://api.aniskip.com/v2/skip-times/${malId}/${episode}?${types}&episodeLength=0`;
  // It answers 404, with a normal body, when it has no times.
  return aniSkipSegments(await ky.get(url, { signal, timeout: 10_000, throwHttpErrors: false }).json<AniSkipResponse>());
}

async function fromAnimeSkip(aniListId: number, episode: number, clientId: string, signal?: AbortSignal): Promise<Segment[]> {
  const ask = <T>(query: string) =>
    ky
      .post('https://api.anime-skip.com/graphql', { json: { query }, headers: { 'X-Client-ID': clientId }, signal, timeout: 10_000, retry: 0 })
      .json<{ data: T }>();
  const shows = await ask<{ findShowsByExternalId: { id: string }[] }>(
    `{ findShowsByExternalId(service: ANILIST, serviceId: "${aniListId}") { id } }`,
  );
  for (const { id } of shows.data.findShowsByExternalId) {
    const found = await ask<{ findEpisodesByShowId: AnimeSkipEpisode[] }>(
      `{ findEpisodesByShowId(showId: "${id}") { number baseDuration timestamps { at type { name } } } }`,
    );
    const segments = animeSkipSegments(found.data.findEpisodesByShowId, episode);
    if (segments.length > 0) return segments;
  }
  return [];
}

/** Skip times for an anime episode, or a movie when `season` is null. Only its title and numbers are sent. */
export async function loadAnimeSegments(
  anime: { titles: string[]; season: number | null; episode: number },
  clientId: string,
  signal?: AbortSignal,
): Promise<Segment[]> {
  try {
    const media = await findAnime(anime.titles, anime.season, anime.episode, signal);
    if (!media) return [];
    const none = () => [] as Segment[];
    return mergeSegments(
      ...(await Promise.all([
        media.idMal ? fromAniSkip(media.idMal, anime.episode, signal).catch(none) : [],
        clientId ? fromAnimeSkip(media.id, anime.episode, clientId, signal).catch(none) : [],
      ])),
    );
  } catch {
    return [];
  }
}
