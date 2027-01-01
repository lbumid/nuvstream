import {
  type CatalogPlugin,
  type HashFn,
  PluginManagerError,
  type PluginRuntime,
  type RepositoryRecord,
  type SkippedEntry,
  makePluginId,
  normalizeUrl,
  resolveUrl,
} from './types.ts';
import { shortenLinks } from './repository-link.ts';

export const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;

export type ParsedRepository = {
  record: RepositoryRecord;
  catalog: CatalogPlugin[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asVersionString(value: unknown): string | null {
  if (typeof value === 'string') return asNonEmptyString(value);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asNonEmptyString(item))
    .filter((item): item is string => item !== null);
}

function safeResolveOrNull(baseUrl: string, value: unknown): string | null {
  const raw = asNonEmptyString(value);
  if (!raw) return null;
  try {
    return resolveUrl(baseUrl, raw);
  } catch {
    return null;
  }
}

function checkSize(bytes: Uint8Array, maxBytes: number, label: string) {
  if (bytes.byteLength === 0) {
    throw new PluginManagerError('INVALID_REPOSITORY', `${label} is empty`);
  }
  if (bytes.byteLength > maxBytes) {
    throw new PluginManagerError(
      'MANIFEST_TOO_LARGE',
      `${label} exceeds max size of ${maxBytes} bytes (got ${bytes.byteLength})`,
    );
  }
}

function parseJson(bytes: Uint8Array): unknown {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  try {
    return JSON.parse(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new PluginManagerError('INVALID_JSON', `Manifest is not valid JSON: ${detail}`);
  }
}

function skippedEntry(entry: unknown, index: number, err: unknown): SkippedEntry {
  if (!(err instanceof PluginManagerError)) throw err;
  const name = isRecord(entry)
    ? (asNonEmptyString(entry.name) ?? asNonEmptyString(entry.internalName) ?? asNonEmptyString(entry.id))
    : null;
  return { name: name ?? `Entry ${index + 1}`, reason: shortenLinks(err.message) };
}

function broken(reason: string): PluginManagerError {
  return new PluginManagerError('INVALID_ENTRY', reason);
}

/** A repository fails only when nothing in it can be used. An empty one without broken entries is allowed. */
export function assertUsable(catalog: CatalogPlugin[], skipped: SkippedEntry[]): void {
  const first = skipped[0];
  if (catalog.length === 0 && first) {
    throw new PluginManagerError(
      'INVALID_REPOSITORY',
      `Nothing usable in this repository. ${first.name}: ${first.reason}`,
    );
  }
}

/**
 * Parses CloudStream repositories (`pluginLists`) and Nuvio manifests (`scrapers`).
 * Enforces size limits and rejects invalid, empty, ambiguous or unknown formats (PM-1, T1.1).
 */
export async function parseRepository(
  repositoryUrl: string,
  rawBytes: Uint8Array,
  sha256: HashFn,
  options?: {
    maxBytes?: number;
    platformSupport?: Pick<PluginRuntime, 'unsupportedReason'>;
  },
): Promise<ParsedRepository> {
  const normalizedUrl = normalizeUrl(repositoryUrl);
  checkSize(rawBytes, options?.maxBytes ?? MAX_MANIFEST_BYTES, 'Repository manifest');
  const root = parseJson(rawBytes);
  if (!isRecord(root)) {
    throw new PluginManagerError('INVALID_REPOSITORY', 'Repository manifest must be a JSON object');
  }

  const hasPluginLists = 'pluginLists' in root;
  const hasScrapers = 'scrapers' in root;

  if (hasPluginLists && hasScrapers) {
    throw new PluginManagerError(
      'INVALID_REPOSITORY',
      'Repository cannot contain both pluginLists and scrapers',
    );
  }
  if (hasPluginLists) {
    return parseCloudstreamRepository(normalizedUrl, root);
  }
  if (hasScrapers) {
    return parseNuvioRepository(normalizedUrl, root, sha256, options?.platformSupport);
  }
  throw new PluginManagerError(
    'UNKNOWN_REPOSITORY_FORMAT',
    "Repository must contain 'pluginLists' or 'scrapers'",
  );
}

function parseCloudstreamRepository(
  repositoryUrl: string,
  root: Record<string, unknown>,
): ParsedRepository {
  const rawLists = root.pluginLists;
  if (!Array.isArray(rawLists) || rawLists.length === 0) {
    throw new PluginManagerError(
      'INVALID_REPOSITORY',
      "CloudStream 'pluginLists' must be a non-empty array",
    );
  }
  const seen = new Set<string>();
  const pluginListUrls: string[] = [];
  const skipped: SkippedEntry[] = [];
  for (let i = 0; i < rawLists.length; i++) {
    try {
      const raw = asNonEmptyString(rawLists[i]);
      if (!raw) throw broken('Not a URL');
      const resolved = resolveUrl(repositoryUrl, raw);
      if (!seen.has(resolved)) {
        seen.add(resolved);
        pluginListUrls.push(resolved);
      }
    } catch (err) {
      skipped.push(skippedEntry(rawLists[i], i, err));
    }
  }
  return {
    record: {
      url: repositoryUrl,
      name: asNonEmptyString(root.name) ?? repositoryUrl,
      description: asNonEmptyString(root.description),
      origin: 'cloudstream',
      pluginListUrls,
      lastRefreshedAt: null,
      consentAccepted: false,
      lastError: null,
      skipped,
    },
    catalog: [],
  };
}

export async function parseCloudstreamPluginList(
  repositoryUrl: string,
  listUrl: string,
  rawBytes: Uint8Array,
  sha256: HashFn,
  options?: {
    maxBytes?: number;
    platformSupport?: Pick<PluginRuntime, 'unsupportedReason'>;
  },
): Promise<{ catalog: CatalogPlugin[]; skipped: SkippedEntry[] }> {
  const normalizedRepoUrl = normalizeUrl(repositoryUrl);
  const normalizedListUrl = normalizeUrl(listUrl);
  checkSize(rawBytes, options?.maxBytes ?? MAX_MANIFEST_BYTES, 'CloudStream plugin list');
  const root = parseJson(rawBytes);
  if (!Array.isArray(root)) {
    throw new PluginManagerError(
      'INVALID_PLUGIN_LIST',
      'CloudStream plugin list must be a JSON array',
    );
  }

  const catalog: CatalogPlugin[] = [];
  const skipped: SkippedEntry[] = [];
  const parseEntry = async (obj: unknown): Promise<CatalogPlugin> => {
    if (!isRecord(obj)) throw broken('Not an object');
    const internalName = asNonEmptyString(obj.internalName) ?? asNonEmptyString(obj.name);
    if (!internalName) throw broken('Missing internalName');
    const name = asNonEmptyString(obj.name) ?? internalName;
    const rawFileUrl = asNonEmptyString(obj.url);
    if (!rawFileUrl) throw broken('Missing url');
    const version = asVersionString(obj.version);
    if (!version) throw broken('Missing version');
    const fileUrl = resolveUrl(normalizedListUrl, rawFileUrl);
    const fileHash = asNonEmptyString(obj.fileHash)?.replace(/^sha256[-:]/i, '').toLowerCase() ?? null;
    const authorDisabled = obj.status === 0;
    const tvTypes = asStringArray(obj.tvTypes);
    const apiVersion =
      typeof obj.apiVersion === 'number' && Number.isInteger(obj.apiVersion)
        ? obj.apiVersion
        : null;
    const plugin: CatalogPlugin = {
      id: await makePluginId('cloudstream', normalizedRepoUrl, internalName, sha256),
      origin: 'cloudstream',
      repositoryUrl: normalizedRepoUrl,
      internalName,
      name,
      version,
      fileUrl,
      fileHash,
      authorDisabled,
      description: asNonEmptyString(obj.description),
      language: asNonEmptyString(obj.language),
      types: tvTypes,
      tvTypes,
      apiVersion,
      iconUrl: safeResolveOrNull(normalizedListUrl, obj.iconUrl),
      unsupportedReason: null,
      installError: null,
    };
    plugin.unsupportedReason = options?.platformSupport?.unsupportedReason(plugin) ?? null;
    return plugin;
  };

  for (let i = 0; i < root.length; i++) {
    try {
      catalog.push(await parseEntry(root[i]));
    } catch (err) {
      skipped.push(skippedEntry(root[i], i, err));
    }
  }
  return { catalog, skipped };
}

async function parseNuvioRepository(
  repositoryUrl: string,
  root: Record<string, unknown>,
  sha256: HashFn,
  platformSupport?: Pick<PluginRuntime, 'unsupportedReason'>,
): Promise<ParsedRepository> {
  const rawScrapers = root.scrapers;
  if (!Array.isArray(rawScrapers)) {
    throw new PluginManagerError('INVALID_REPOSITORY', "Nuvio 'scrapers' must be a JSON array");
  }

  const catalog: CatalogPlugin[] = [];
  const skipped: SkippedEntry[] = [];
  const seen = new Set<string>();
  const parseEntry = async (obj: unknown): Promise<CatalogPlugin> => {
    if (!isRecord(obj)) throw broken('Not an object');
    const name = asNonEmptyString(obj.name) ?? asNonEmptyString(obj.id);
    if (!name) throw broken('Missing name');
    const internalName = asNonEmptyString(obj.id) ?? name;
    const filename = asNonEmptyString(obj.filename) ?? asNonEmptyString(obj.url);
    if (!filename) throw broken('Missing filename');
    const version = asVersionString(obj.version);
    if (!version) throw broken('Missing version');
    const fileUrl = resolveUrl(repositoryUrl, filename);
    const tvType = asNonEmptyString(obj.tvType);
    const supported = asStringArray(obj.supportedPlatforms).map((p) => p.toLowerCase());
    const disabled = asStringArray(obj.disabledPlatforms).map((p) => p.toLowerCase());
    const forAndroid = (supported.length === 0 || supported.includes('android')) && !disabled.includes('android');
    const plugin: CatalogPlugin = {
      id: await makePluginId('nuvio', repositoryUrl, internalName, sha256),
      origin: 'nuvio',
      repositoryUrl,
      internalName,
      name,
      version,
      fileUrl,
      fileHash: asNonEmptyString(obj.fileHash)?.toLowerCase() ?? null,
      authorDisabled: obj.enabled === false,
      description: asNonEmptyString(obj.description),
      language: asStringArray(obj.contentLanguage).join(', ') || asNonEmptyString(obj.language),
      types: asStringArray(obj.supportedTypes),
      tvTypes: tvType ? [tvType] : [],
      apiVersion: null,
      iconUrl: safeResolveOrNull(repositoryUrl, obj.logo),
      unsupportedReason: null,
      installError: null,
    };
    plugin.unsupportedReason =
      platformSupport?.unsupportedReason(plugin) ?? (forAndroid ? null : 'Not made for Android');
    return plugin;
  };

  for (let i = 0; i < rawScrapers.length; i++) {
    try {
      const plugin = await parseEntry(rawScrapers[i]);
      if (!seen.has(plugin.id)) {
        seen.add(plugin.id);
        catalog.push(plugin);
      }
    } catch (err) {
      skipped.push(skippedEntry(rawScrapers[i], i, err));
    }
  }
  assertUsable(catalog, skipped);

  return {
    record: {
      url: repositoryUrl,
      name: asNonEmptyString(root.name) ?? repositoryUrl,
      description: asNonEmptyString(root.description),
      origin: 'nuvio',
      pluginListUrls: [],
      lastRefreshedAt: null,
      consentAccepted: false,
      lastError: null,
      skipped,
    },
    catalog,
  };
}
