/** Anime pages list an episode once for each dub. */

import type { CloudstreamEpisode } from '../sources/types.ts';

export type Dub = 'subbed' | 'dubbed';

const rank = (episode: CloudstreamEpisode) => (episode.dub === 'subbed' ? 0 : episode.dub === 'dubbed' ? 2 : 1);

/** Of several listings of one episode: subbed, then unspecified, then dubbed. Null when that still leaves two. */
export function preferredDub(episodes: CloudstreamEpisode[]): CloudstreamEpisode | null {
  const best = Math.min(...episodes.map(rank));
  const top = episodes.filter((episode) => rank(episode) === best);
  return top.length === 1 ? top[0]! : null;
}

export const hasBothDubs = (episodes: CloudstreamEpisode[]) =>
  episodes.some((e) => e.dub === 'subbed') && episodes.some((e) => e.dub === 'dubbed');

/** The list for one dub, keeping unmarked episodes that it does not have itself. */
export function episodesOfDub(episodes: CloudstreamEpisode[], dub: Dub): CloudstreamEpisode[] {
  if (!hasBothDubs(episodes)) return episodes;
  const number = (e: CloudstreamEpisode) => `${e.season}:${e.episode}`;
  const chosen = new Set(episodes.filter((e) => e.dub === dub).map(number));
  return episodes.filter((e) => e.dub === dub || (!e.dub && !chosen.has(number(e))));
}
