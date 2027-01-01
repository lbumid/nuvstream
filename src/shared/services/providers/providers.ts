import type { Addon } from '../addons/store.ts';
import type { CatalogPlugin, InstalledPlugin } from '../plugins/types.ts';
import type { SourceOrigin } from '../sources/types.ts';

/** One thing that is searched, browsed, tested and switched: a Nuvio plugin, a CloudStream provider or an add-on. */
export type Provider = {
  /** The plugin's or add-on's id. An extension with several providers adds `#` and the name. */
  id: string;
  /** The installed plugin or add-on it belongs to. */
  pluginId: string;
  name: string;
  origin: SourceOrigin;
  /** False when either its own switch or the extension's is off. */
  enabled: boolean;
  canBrowse: boolean;
  language: string | null;
  types: string[];
  /** What the engine is asked for; null runs the extension's first provider. */
  engineName: string | null;
  /** The extension's first provider, which everything saved without a provider name belongs to. */
  first: boolean;
};

export function pluginProviders(plugin: InstalledPlugin, catalog?: CatalogPlugin | null): Provider[] {
  const list = plugin.origin === 'cloudstream' ? (plugin.providers ?? []) : [];
  const disabled = new Set(plugin.disabledProviders);
  const base: Provider = {
    id: plugin.id,
    pluginId: plugin.id,
    name: plugin.name,
    origin: plugin.origin,
    enabled: plugin.enabled,
    canBrowse: plugin.origin === 'cloudstream',
    language: catalog?.language ?? null,
    types: catalog ? (catalog.tvTypes.length ? catalog.tvTypes : catalog.types) : [],
    engineName: null,
    first: true,
  };
  if (list.length === 0) return [base];
  const several = list.length > 1;
  return list.map((info, index) => ({
    ...base,
    id: several ? `${plugin.id}#${info.name}` : plugin.id,
    name: several ? info.name : plugin.name,
    enabled: plugin.enabled && !disabled.has(info.name),
    canBrowse: info.hasMainPage,
    language: info.lang || base.language,
    types: info.types,
    // A lone provider is also the first, so it needs no name.
    engineName: several ? info.name : null,
    first: index === 0,
  }));
}

export function addonProvider(addon: Addon): Provider {
  return {
    id: addon.id,
    pluginId: addon.id,
    name: addon.name,
    origin: 'addon',
    enabled: addon.enabled,
    canBrowse: Boolean(addon.manifest?.catalogs.length),
    language: null,
    types: addon.manifest?.types ?? [],
    engineName: null,
    first: true,
  };
}

export function listProviders(
  plugins: InstalledPlugin[],
  addons: Addon[] = [],
  catalogOf?: (pluginId: string) => CatalogPlugin | null,
): Provider[] {
  return [...plugins.flatMap((p) => pluginProviders(p, catalogOf?.(p.id))), ...addons.map(addonProvider)];
}

/** The provider a title names, or else the extension's first, as for titles saved before names were kept. */
export function providerNamed(plugin: InstalledPlugin, name: string | null | undefined): Provider {
  const providers = pluginProviders(plugin);
  return providers.find((p) => p.engineName !== null && p.engineName === name) ?? providers[0]!;
}

/**
 * What a provider's media and resume keys start with. The first keeps the plugin id, so titles
 * saved before stay the same, and the others cannot clash with it on the same address.
 */
export const keyScope = (provider: Provider) => (provider.first ? provider.pluginId : provider.id);

const ANIME_TYPES = new Set(['anime', 'animemovie', 'ova']);

/**
 * True for a provider that lists only anime kinds. One that also lists other kinds (movies, series)
 * is not anime-only, so it stays in every search. A provider that names no types is kept too.
 */
export function isAnimeOnly(provider: Pick<Provider, 'types'>): boolean {
  return provider.types.length > 0 && provider.types.every((type) => ANIME_TYPES.has(type.toLowerCase()));
}
