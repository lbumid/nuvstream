export type AddonResource = { name: string; types: string[]; idPrefixes: string[] };

export type AddonManifest = {
  id: string;
  name: string;
  logo: string | null;
  types: string[];
  resources: AddonResource[];
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v !== '') : [];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Null when this is not an add-on manifest, such as a repository's. */
export function parseAddonManifest(json: unknown): AddonManifest | null {
  if (!json || typeof json !== 'object') return null;
  const root = json as Record<string, unknown>;
  if ('scrapers' in root || 'pluginLists' in root) return null;
  if (!text(root.id) || !Array.isArray(root.resources) || !Array.isArray(root.types)) return null;

  const types = strings(root.types);
  const idPrefixes = strings(root.idPrefixes);
  const resources = root.resources.flatMap((entry: unknown): AddonResource[] => {
    if (typeof entry === 'string') return [{ name: entry, types, idPrefixes }];
    const long = (entry ?? {}) as Record<string, unknown>;
    if (!text(long.name)) return [];
    const ownTypes = strings(long.types);
    const ownPrefixes = strings(long.idPrefixes);
    return [
      {
        name: text(long.name),
        types: ownTypes.length ? ownTypes : types,
        idPrefixes: ownPrefixes.length ? ownPrefixes : idPrefixes,
      },
    ];
  });
  return { id: text(root.id), name: text(root.name).slice(0, 80), logo: text(root.logo) || null, types, resources };
}

export const addonOffers = (manifest: AddonManifest, resource: string) =>
  manifest.resources.some((r) => r.name === resource);

/** Whether the add-on is asked for this resource, type and id. */
export const addonAccepts = (manifest: AddonManifest, resource: string, type: string, id: string) =>
  manifest.resources.some(
    (r) =>
      r.name === resource &&
      r.types.includes(type) &&
      (r.idPrefixes.length === 0 || r.idPrefixes.some((prefix) => id.startsWith(prefix))),
  );

export type VideoRef = {
  mediaType: 'movie' | 'tv';
  imdbId: string | null;
  tmdbId?: string;
  season?: number;
  episode?: number;
};

/** The type and id to ask with: IMDb where accepted, else TMDB if the add-on names it. Null: do not ask. */
export function addonVideoId(
  manifest: AddonManifest,
  resource: string,
  video: VideoRef,
): { type: string; id: string } | null {
  const type = video.mediaType === 'movie' ? 'movie' : 'series';
  let suffix = '';
  if (video.mediaType === 'tv') {
    if (video.season === undefined || video.episode === undefined) return null;
    suffix = `:${video.season}:${video.episode}`;
  }
  const namesTmdb = manifest.resources.some(
    (r) => r.name === resource && r.idPrefixes.some((prefix) => prefix.startsWith('tmdb')),
  );
  const ids = [video.imdbId, namesTmdb && video.tmdbId ? `tmdb:${video.tmdbId}` : null];
  for (const base of ids) {
    if (base && addonAccepts(manifest, resource, type, `${base}${suffix}`)) return { type, id: `${base}${suffix}` };
  }
  return null;
}
