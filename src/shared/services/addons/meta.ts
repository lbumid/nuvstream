/** An add-on's own details of a title. */

import { httpImage, yearFrom } from './catalog.ts';
import { AddonError } from './load.ts';
import { addonAccepts } from './manifest.ts';
import type { Addon } from './store.ts';
import { resourceUrl } from './url.ts';

const MAX_VIDEOS = 5000;

export type AddonVideo = {
  id: string;
  title: string;
  season: number | null;
  episode: number | null;
  released: string | null;
  thumbnail: string | null;
};

export type AddonMeta = {
  name: string;
  poster: string | null;
  background: string | null;
  description: string | null;
  year: string | null;
  defaultVideoId: string | null;
  /** By season with specials last, then by episode. */
  videos: AddonVideo[];
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const whole = (value: unknown): number | null => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : null);

type Raw = Record<string, unknown>;

const metaOf = (response: unknown): Raw | null => {
  const meta = (response as { meta?: unknown } | null)?.meta;
  return meta && typeof meta === 'object' ? (meta as Raw) : null;
};

const videosOf = (meta: Raw): Raw[] =>
  Array.isArray(meta.videos) ? meta.videos.slice(0, MAX_VIDEOS).filter((v): v is Raw => !!v && typeof v === 'object') : [];

export function parseMeta(response: unknown): AddonMeta | null {
  const meta = metaOf(response);
  const name = text(meta?.name).slice(0, 200);
  if (!meta || !name) return null;

  const videos = new Map<string, AddonVideo>();
  for (const video of videosOf(meta)) {
    const id = text(video.id);
    if (!id || videos.has(id)) continue;
    videos.set(id, {
      id,
      title: (text(video.title) || text(video.name)).slice(0, 200),
      season: whole(video.season),
      episode: whole(video.episode) ?? whole(video.number),
      released: text(video.released) || null,
      thumbnail: httpImage(video.thumbnail),
    });
  }
  const order = (video: AddonVideo) => (video.season === 0 ? Number.MAX_SAFE_INTEGER : (video.season ?? 1));
  return {
    name,
    poster: httpImage(meta.poster),
    background: httpImage(meta.background),
    description: text(meta.description).slice(0, 5000) || null,
    year: yearFrom(meta.releaseInfo, meta.year, meta.released),
    defaultVideoId: text((meta.behaviorHints as Raw | undefined)?.defaultVideoId) || null,
    videos: [...videos.values()].sort((a, b) => order(a) - order(b) || (a.episode ?? 0) - (b.episode ?? 0)),
  };
}

/** The video to play for a title that is one video. Null when it has episodes to choose from. */
export function singleVideoId(meta: AddonMeta, type: string, metaId: string): string | null {
  // A series without videos has nothing to play.
  if (type !== 'movie' && (meta.videos.length > 0 || type === 'series')) return null;
  return meta.defaultVideoId ?? (meta.videos.length === 1 ? meta.videos[0]!.id : metaId);
}

/** The streams an add-on put inside its details, for one video. */
export function embeddedStreams(response: unknown, videoId: string): unknown[] {
  const meta = metaOf(response);
  const streams = meta && videosOf(meta).find((video) => text(video.id) === videoId)?.streams;
  return Array.isArray(streams) ? streams : [];
}

/** Asks the add-on that listed the title first, then the others that cover it. */
export async function loadMeta(
  addons: Addon[],
  addonId: string,
  type: string,
  id: string,
  load: (url: string) => Promise<unknown>,
): Promise<{ addon: Addon; meta: AddonMeta }> {
  const asked = addons
    .filter((a) => a.enabled && a.manifest && addonAccepts(a.manifest, 'meta', type, id))
    .sort((a, b) => Number(b.id === addonId) - Number(a.id === addonId));
  let failure = new AddonError('No enabled add-on has details for this title.');
  for (const addon of asked) {
    try {
      const meta = parseMeta(await load(resourceUrl(addon.manifestUrl, 'meta', type, id)));
      if (meta) return { addon, meta };
      failure = new AddonError('The add-on has no details for this title.');
    } catch (err) {
      failure = err instanceof AddonError ? err : new AddonError('The add-on failed.');
    }
  }
  throw failure;
}
