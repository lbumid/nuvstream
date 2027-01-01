/** What the card of an installed plugin, an installable one or an add-on says. */
import { addonOffers } from '../addons/manifest.ts';
import type { Addon } from '../addons/store.ts';
import { addonHost } from '../addons/url.ts';
import type { CatalogPlugin, InstalledPlugin, Origin } from '../plugins/types.ts';
import { pluginProviders } from './providers.ts';

export type Card = {
  name: string;
  icon: string | null;
  /** Kind, where it is from, language, version, update. */
  meta: string;
  /** Types and, for add-ons, resources; several providers add their count. Empty when nothing is known. */
  offers: string;
  error: string | null;
};

const originName = (origin: Origin) => (origin === 'nuvio' ? 'Nuvio' : 'CloudStream');

const TYPE_WORDS: Record<string, string> = {
  movie: 'Movies',
  animemovie: 'Anime movies',
  series: 'Series',
  tvseries: 'Series',
  tv: 'Series',
  anime: 'Anime',
  ova: 'OVA',
  cartoon: 'Cartoons',
  documentary: 'Documentaries',
  asiandrama: 'Asian drama',
  live: 'Live TV',
  channel: 'Channels',
  torrent: 'Torrents',
  music: 'Music',
  audio: 'Audio',
  audiobook: 'Audiobooks',
  podcast: 'Podcasts',
  nsfw: 'Adult',
  others: 'Other',
  other: 'Other',
  custommedia: 'Other',
};

function typeWords(types: string[], addon = false): string {
  const words = types.map((type) => {
    const key = type.toLowerCase();
    // To Stremio `tv` is live television; to Nuvio it is series.
    if (addon && key === 'tv') return 'Live TV';
    return TYPE_WORDS[key] ?? type.charAt(0).toUpperCase() + type.slice(1);
  });
  return [...new Set(words)].join(', ');
}

/** The power of two CloudStream asks icon hosts for, from 16 to 512. */
function baseTwo(pixels: number): number {
  let size = 16;
  while (size < pixels && size < 512) size *= 2;
  return size;
}

/** An icon address with CloudStream's size marks filled in, or null unless it is http(s). */
export function iconAddress(raw: string | null | undefined, pixels: number): string | null {
  if (!raw) return null;
  const address = raw.trim().replaceAll('%size%', String(baseTwo(pixels))).replaceAll('%exact_size%', String(pixels));
  return /^https?:\/\/[^/]/i.test(address) ? address : null;
}

const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

function languageList(languages: (string | null)[]): string {
  const known = [...new Set(languages.filter((l): l is string => Boolean(l)))];
  return known.length > 3 ? `${known.slice(0, 3).join(', ')} +${known.length - 3}` : known.join(', ');
}

/** A newer version is in the repository than the one installed, or the store marks it so. */
export function hasUpdate(plugin: InstalledPlugin, catalog: CatalogPlugin | null | undefined): boolean {
  return plugin.status === 'update' || Boolean(catalog && catalog.version !== plugin.version);
}

export function installedCard(
  plugin: InstalledPlugin,
  catalog: CatalogPlugin | null | undefined,
  repositoryName: string | null | undefined,
  iconPixels: number,
): Card {
  const providers = pluginProviders(plugin, catalog);
  const on = providers.filter((p) => p.enabled).length;
  const count =
    providers.length > 1 &&
    (plugin.enabled ? `${on} of ${providers.length} providers on` : `${providers.length} providers`);
  const update = hasUpdate(plugin, catalog);
  return {
    name: plugin.name,
    icon: iconAddress(catalog?.iconUrl, iconPixels),
    meta: line(
      originName(plugin.origin),
      repositoryName,
      languageList(providers.map((p) => p.language)),
      `v${plugin.version}`,
      update && 'update available',
    ),
    offers: line(typeWords(providers.flatMap((p) => p.types)), count),
    error: plugin.lastError,
  };
}

export function installableCard(
  plugin: CatalogPlugin,
  repositoryName: string | null | undefined,
  iconPixels: number,
): Card {
  return {
    name: plugin.name,
    icon: iconAddress(plugin.iconUrl, iconPixels),
    meta: line(originName(plugin.origin), repositoryName, plugin.language, `v${plugin.version}`),
    offers: typeWords(plugin.tvTypes.length ? plugin.tvTypes : plugin.types),
    error: null,
  };
}

/** Says the host only: the rest of an add-on's address can hold account keys. */
export function addonCard(addon: Addon, iconPixels: number): Card {
  const { manifest } = addon;
  // Without a manifest an add-on is used for subtitles only.
  const resources = manifest
    ? [
        addonOffers(manifest, 'stream') && 'Streams',
        addonOffers(manifest, 'subtitles') && 'Subtitles',
        manifest.catalogs.length > 0 && 'Catalogs',
      ]
        .filter(Boolean)
        .join(', ')
    : 'Subtitles';
  return {
    name: addon.name,
    icon: iconAddress(addon.logo, iconPixels),
    meta: line('Add-on', addonHost(addon.manifestUrl)),
    offers: line(typeWords(manifest?.types ?? [], true), resources),
    error: addon.lastError,
  };
}
