export type Origin = 'cloudstream' | 'nuvio';

export type PluginStatus =
  | 'ready'
  | 'update'
  | 'disabled-by-author'
  | 'failed'
  | 'unsupported';

export type UpdateKind =
  | 'none'
  | 'new-version'
  | 'force-update'
  | 'code-changed'
  | 'blocked-rollback'
  | 'disabled-by-author'
  | 'unsupported';

export type InstallStep =
  | 'downloading'
  | 'test-loading'
  | 'moving-to-rollback'
  | 'activating-new'
  | 'committing-db';

export const INSTALL_STEPS: readonly InstallStep[] = [
  'downloading',
  'test-loading',
  'moving-to-rollback',
  'activating-new',
  'committing-db',
];

export type RepositoryRecord = {
  url: string;
  name: string;
  description: string | null;
  origin: Origin;
  pluginListUrls: string[];
  lastRefreshedAt: number | null;
  consentAccepted: boolean;
  lastError: string | null;
  /** Entries and plugin lists left out by the last fetch because they are broken. */
  skipped: SkippedEntry[];
};

export type SkippedEntry = { name: string; reason: string };

export type CatalogPlugin = {
  id: string;
  origin: Origin;
  repositoryUrl: string;
  internalName: string;
  name: string;
  version: string;
  fileUrl: string;
  fileHash: string | null;
  authorDisabled: boolean;
  description: string | null;
  language: string | null;
  types: string[];
  tvTypes: string[];
  apiVersion: number | null;
  iconUrl: string | null;
  unsupportedReason: string | null;
  /** Why the last install attempt failed; null when it has not failed. */
  installError: string | null;
};

/** One provider (`MainAPI`) that a CloudStream extension registers. */
export type ProviderInfo = {
  name: string;
  lang: string;
  types: string[];
  hasMainPage: boolean;
};

export type InstalledPlugin = {
  id: string;
  origin: Origin;
  repositoryUrl: string;
  internalName: string;
  name: string;
  version: string;
  previousVersion: string | null;
  fileHash: string;
  previousFileHash: string | null;
  hashVerified: boolean;
  rolledBackFromVersion: string | null;
  rolledBackFromHash: string | null;
  enabled: boolean;
  status: PluginStatus;
  activePath: string;
  previousPath: string | null;
  lastError: string | null;
  unsupportedReason: string | null;
  installedAt: number;
  updatedAt: number;
  /** The extension's providers; null until they are known. */
  providers?: ProviderInfo[] | null;
  /** Names of the providers switched off. */
  disabledProviders?: string[];
};

export type UpdateInfo = {
  pluginId: string;
  available: boolean;
  kind: UpdateKind;
  currentVersion: string | null;
  remoteVersion: string | null;
  reason: string | null;
};

export type ManagerSettings = {
  autoUpdateEnabled: boolean;
};

export type SafeModeState = {
  active: boolean;
  crashTimestamps: number[];
  triggeredAt: number | null;
};

export type BatchUpdateResult = {
  updated: string[];
  skipped: Record<string, string>;
  failed: Record<string, string>;
};

export type InstallJournal = {
  pluginId: string;
  step: InstallStep;
  tempPath: string;
  targetActivePath: string;
  rollbackPath: string;
  oldActivePath: string | null;
  oldPreviousPath: string | null;
};

export class PluginManagerError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = 'PluginManagerError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface PluginFileStore {
  readonly activeDir: string;
  readonly rollbackDir: string;
  readonly tmpDir: string;
  activeFile(pluginId: string, origin: Origin, fileHash: string): string;
  rollbackFile(pluginId: string, origin: Origin, fileHash: string): string;
  createTempPath(pluginId: string, origin: Origin): string;
  exists(path: string): boolean;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  readText(path: string): Promise<string>;
  sha256File(path: string): Promise<string>;
  markReadOnly(path: string): Promise<void>;
  moveReplacing(source: string, target: string): Promise<void>;
  deleteSafely(path: string | null | undefined): Promise<void>;
  cleanupTempFiles(): Promise<void>;
  writeJournal(journal: InstallJournal): Promise<void>;
  readJournal(): Promise<InstallJournal | null>;
  clearJournal(): Promise<void>;
}

export interface PluginRuntime {
  /** Resolves with the providers of an extension. */
  testLoad(origin: Origin, filePath: string, plugin: CatalogPlugin): Promise<ProviderInfo[] | void>;
  /** The providers of an installed extension, which stays loaded. */
  providers?(filePath: string): Promise<ProviderInfo[]>;
  /** Takes what a file registered out of the engine. */
  unload?(filePath: string): Promise<void>;
  unsupportedReason(plugin: CatalogPlugin): string | null;
}

export interface SafeModeBridge {
  readState(): Promise<SafeModeState>;
  writeState(state: SafeModeState): Promise<void>;
  exitSafeMode(): Promise<SafeModeState>;
}

export interface HttpFetcher {
  fetchBytes(url: string, maxBytes: number): Promise<Uint8Array>;
  /** Where the address ends up after its redirects. Needed for short codes. */
  resolveRedirect?(url: string): Promise<string>;
}

export type HashFn = (input: string | Uint8Array) => Promise<string>;

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PluginManagerError('INVALID_URL', `Invalid URL: ${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new PluginManagerError('INVALID_URL', 'Only http and https URLs are supported');
  }
  if (!parsed.hostname) {
    throw new PluginManagerError('INVALID_URL', `URL is missing a host: ${trimmed}`);
  }
  return parsed.toString();
}

export function resolveUrl(baseUrl: string, relativeOrAbsolute: string): string {
  const candidate = relativeOrAbsolute.trim();
  if (!candidate) {
    throw new PluginManagerError('INVALID_URL', 'Empty URL in repository manifest');
  }
  const base = normalizeUrl(baseUrl);
  let resolved: URL;
  try {
    resolved = new URL(candidate, base);
  } catch {
    throw new PluginManagerError('INVALID_URL', `Invalid URL '${candidate}'`);
  }
  return normalizeUrl(resolved.toString());
}

/** Deterministic plugin ID: origin + short hash of normalized repo URL + internalName. */
export async function makePluginId(
  origin: Origin,
  repositoryUrl: string,
  internalName: string,
  sha256: HashFn,
): Promise<string> {
  const repoHash = (await sha256(normalizeUrl(repositoryUrl))).slice(0, 16);
  return `${origin}:${repoHash}:${internalName.trim()}`;
}
