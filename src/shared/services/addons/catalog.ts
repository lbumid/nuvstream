/** Add-on catalogs: which are shown, their pages, and what opening an entry leads to. */

import type { AddonCatalog } from './manifest.ts';
import type { Addon } from './store.ts';
import { extraSegment, resourceUrl } from './url.ts';

const MAX_ITEMS = 100;

export type CatalogEntry = { id: string; type: string; name: string; poster: string | null; year: string | null };

/** `count` is what the add-on sent, which is what `skip` counts. */
export type CatalogPage = { items: CatalogEntry[]; count: number };

export type AddonCatalogRef = { addon: Addon; catalog: AddonCatalog };

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export const httpImage = (value: unknown): string | null => (/^https?:\/\//i.test(text(value)) ? text(value) : null);

export const yearFrom = (...values: unknown[]): string | null =>
  values.map((v) => /(?:19|20)\d\d/.exec(typeof v === 'number' ? String(v) : text(v))?.[0]).find(Boolean) ?? null;

export function parseCatalog(response: unknown, catalogType: string): CatalogPage {
  const metas = (response as { metas?: unknown } | null)?.metas;
  if (!Array.isArray(metas)) return { items: [], count: 0 };
  const items = new Map<string, CatalogEntry>();
  for (const meta of metas.slice(0, MAX_ITEMS)) {
    const id = text(meta?.id);
    const name = text(meta?.name).slice(0, 200);
    if (!id || !name) continue;
    const own = text(meta.type);
    const type = own && !own.includes(':') ? own : catalogType;
    items.set(`${type}:${id}`, { id, type, name, poster: httpImage(meta.poster), year: yearFrom(meta.releaseInfo, meta.released) });
  }
  return { items: [...items.values()], count: metas.length };
}

const TYPE_LABELS: Record<string, string> = { movie: 'Movies', series: 'Series', tv: 'TV', channel: 'Channels', anime: 'Anime' };

export const catalogTitle = (catalog: AddonCatalog) =>
  `${catalog.name} · ${TYPE_LABELS[catalog.type] ?? catalog.type.charAt(0).toUpperCase() + catalog.type.slice(1)}`;

export const hasExtra = (catalog: AddonCatalog, name: string) => catalog.extra.some((e) => e.name === name);

const catalogsOf = (addons: Addon[]): AddonCatalogRef[] =>
  addons.flatMap((addon) =>
    addon.enabled && addon.manifest ? addon.manifest.catalogs.map((catalog) => ({ addon, catalog })) : [],
  );

/** The catalogs that can be listed without asking for anything first. */
export const homeCatalogs = (addons: Addon[]) => catalogsOf(addons).filter(({ catalog }) => !catalog.extra.some((e) => e.isRequired));

export const searchCatalogs = (addons: Addon[]) =>
  catalogsOf(addons).filter(
    ({ catalog }) => hasExtra(catalog, 'search') && !catalog.extra.some((e) => e.isRequired && e.name !== 'search'),
  );

export async function loadCatalog(
  addon: Addon,
  catalog: AddonCatalog,
  extras: [string, string | number][],
  load: (url: string) => Promise<unknown>,
): Promise<CatalogPage> {
  const extra = extraSegment(extras);
  return parseCatalog(await load(resourceUrl(addon.manifestUrl, 'catalog', catalog.type, catalog.id, extra)), catalog.type);
}

/** Runs at most `max` tasks at a time. An aborted one is not started, and gives up its place. */
export function createLimit(max: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function limit<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    while (running >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    let stop = () => {};
    running++;
    try {
      if (signal?.aborted) throw new Error('Cancelled');
      const aborted = new Promise<never>((_, reject) => {
        stop = () => reject(new Error('Cancelled'));
        signal?.addEventListener('abort', stop, { once: true });
      });
      return await Promise.race([task(), aborted]);
    } finally {
      signal?.removeEventListener('abort', stop);
      running--;
      waiting.shift()?.();
    }
  };
}

/** Which page an entry opens: TMDB's for an IMDb or TMDB id, else the add-on's own. */
export function titleTarget(
  id: string,
): { kind: 'imdb'; imdbId: string } | { kind: 'tmdb'; tmdbId: number } | { kind: 'addon' } {
  if (/^tt\d+$/.test(id)) return { kind: 'imdb', imdbId: id };
  const tmdb = /^tmdb:(\d+)$/.exec(id);
  return tmdb ? { kind: 'tmdb', tmdbId: Number(tmdb[1]) } : { kind: 'addon' };
}

/** The library key of a title on an add-on's page. */
export const addonMediaKey = (addonId: string, type: string, metaId: string) => `${addonId}:${type}:${metaId}`;

export function parseAddonMediaKey(mediaKey: string): { addonId: string; type: string; metaId: string } | null {
  const match = /^(addon:[0-9a-f]+):([^:]+):(.+)$/.exec(mediaKey);
  return match ? { addonId: match[1]!, type: match[2]!, metaId: match[3]! } : null;
}
