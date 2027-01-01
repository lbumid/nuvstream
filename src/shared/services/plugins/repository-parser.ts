import {
  type CatalogPlugin,
  type HashFn,
  PluginManagerError,
  type PluginRuntime,
  type RepositoryRecord,
  makePluginId,
  normalizeUrl,
  resolveUrl,
} from './types.ts';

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
  for (let i = 0; i < rawLists.length; i++) {
    const raw = asNonEmptyString(rawLists[i]);
    if (!raw) {
      throw new PluginManagerError('INVALID_REPOSITORY', `pluginLists[${i}] must be a URL string`);
    }
    const resolved = resolveUrl(repositoryUrl, raw);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      pluginListUrls.push(resolved);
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
): Promise<CatalogPlugin[]> {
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

  const plugins: CatalogPlugin[] = [];
  for (let i = 0; i < root.length; i++) {
    const obj = root[i];
    if (!isRecord(obj)) {
      throw new PluginManagerError(
        'INVALID_PLUGIN_LIST',
        `Plugin entry at index ${i} is not an object`,
      );
    }
    const internalName = asNonEmptyString(obj.internalName) ?? asNonEmptyString(obj.name);
    if (!internalName) {
      throw new PluginManagerError(
        'INVALID_PLUGIN_LIST',
        `Plugin entry at index ${i} is missing internalName`,
      );
    }
    const name = asNonEmptyString(obj.name) ?? internalName;
    const rawFileUrl = asNonEmptyString(obj.url);
    if (!rawFileUrl) {
      throw new PluginManagerError('INVALID_PLUGIN_LIST', `Plugin '${internalName}' is missing url`);
    }
    const version = asVersionString(obj.version);
    if (!version) {
      throw new PluginManagerError(
        'INVALID_PLUGIN_LIST',
        `Plugin '${internalName}' is missing version`,
      );
    }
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
    };
    plugin.unsupportedReason = options?.platformSupport?.unsupportedReason(plugin) ?? null;
    plugins.push(plugin);
  }
  return plugins;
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
  for (let i = 0; i < rawScrapers.length; i++) {
    const obj = rawScrapers[i];
    if (!isRecord(obj)) {
      throw new PluginManagerError(
        'INVALID_REPOSITORY',
        `scrapers[${i}] must be a JSON object`,
      );
    }
    const name = asNonEmptyString(obj.name) ?? asNonEmptyString(obj.id);
    if (!name) {
      throw new PluginManagerError('INVALID_REPOSITORY', `scrapers[${i}] is missing name`);
    }
    const internalName = asNonEmptyString(obj.id) ?? name;
    const filename = asNonEmptyString(obj.filename) ?? asNonEmptyString(obj.url);
    if (!filename) {
      throw new PluginManagerError(
        'INVALID_REPOSITORY',
        `Nuvio plugin '${internalName}' is missing filename`,
      );
    }
    const version = asVersionString(obj.version);
    if (!version) {
      throw new PluginManagerError(
        'INVALID_REPOSITORY',
        `Nuvio plugin '${internalName}' is missing version`,
      );
    }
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
    };
    plugin.unsupportedReason =
      platformSupport?.unsupportedReason(plugin) ?? (forAndroid ? null : 'Not made for Android');
    catalog.push(plugin);
  }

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
    },
    catalog,
  };
}
