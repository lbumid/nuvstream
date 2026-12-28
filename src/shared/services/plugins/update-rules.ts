import type { CatalogPlugin, InstalledPlugin, UpdateInfo, UpdateKind } from './types.ts';

/**
 * Implements SPEC section 6 update rules and rollback suppression (PM-4, PM-5, PM-8, T1.3, T1.6).
 */
export function evaluateUpdate(
  installed: InstalledPlugin,
  catalog: CatalogPlugin,
  remoteFileHash: string | null = catalog.fileHash,
): UpdateInfo {
  if (catalog.unsupportedReason) {
    return {
      pluginId: installed.id,
      available: false,
      kind: 'unsupported',
      currentVersion: installed.version,
      remoteVersion: catalog.version,
      reason: catalog.unsupportedReason,
    };
  }
  if (catalog.authorDisabled) {
    return {
      pluginId: installed.id,
      available: false,
      kind: 'disabled-by-author',
      currentVersion: installed.version,
      remoteVersion: catalog.version,
      reason: 'Disabled by author',
    };
  }

  const normalizedHash = remoteFileHash?.toLowerCase() ?? null;
  const rawKind =
    installed.origin === 'cloudstream'
      ? evaluateCloudstream(installed, catalog, normalizedHash)
      : evaluateNuvio(installed, catalog, normalizedHash);

  if (rawKind === 'none') {
    return {
      pluginId: installed.id,
      available: false,
      kind: 'none',
      currentVersion: installed.version,
      remoteVersion: catalog.version,
      reason: null,
    };
  }

  if (isBlockedByRollback(installed, catalog, normalizedHash, rawKind)) {
    return {
      pluginId: installed.id,
      available: false,
      kind: 'blocked-rollback',
      currentVersion: installed.version,
      remoteVersion: catalog.version,
      reason: `Rolled back from version ${installed.rolledBackFromVersion ?? catalog.version}`,
    };
  }

  const reason =
    rawKind === 'code-changed'
      ? 'Code changed'
      : rawKind === 'force-update'
        ? 'Force update (-1)'
        : null;
  return {
    pluginId: installed.id,
    available: true,
    kind: rawKind,
    currentVersion: installed.version,
    remoteVersion: catalog.version,
    reason,
  };
}

function evaluateCloudstream(
  installed: InstalledPlugin,
  catalog: CatalogPlugin,
  remoteHash: string | null,
): UpdateKind {
  if (catalog.version === '-1') {
    return remoteHash === null || remoteHash !== installed.fileHash.toLowerCase()
      ? 'force-update'
      : 'none';
  }
  return compareVersions(catalog.version, installed.version, true) > 0 ? 'new-version' : 'none';
}

function evaluateNuvio(
  installed: InstalledPlugin,
  catalog: CatalogPlugin,
  remoteHash: string | null,
): UpdateKind {
  const cmp = compareVersions(catalog.version, installed.version, false);
  if (cmp > 0) return 'new-version';
  if (cmp === 0 && remoteHash !== null && remoteHash !== installed.fileHash.toLowerCase()) {
    return 'code-changed';
  }
  return 'none';
}

function isBlockedByRollback(
  installed: InstalledPlugin,
  catalog: CatalogPlugin,
  remoteHash: string | null,
  rawKind: UpdateKind,
): boolean {
  const blockedVersion = installed.rolledBackFromVersion;
  const blockedHash = installed.rolledBackFromHash?.toLowerCase() ?? null;
  if (!blockedVersion && !blockedHash) return false;

  if (blockedHash && remoteHash && blockedHash === remoteHash) return true;
  if (rawKind === 'new-version' && blockedVersion && blockedVersion === catalog.version) return true;
  if (
    (rawKind === 'force-update' || rawKind === 'code-changed') &&
    remoteHash === null &&
    blockedVersion === catalog.version
  ) {
    return true;
  }
  return false;
}

export function compareVersions(a: string, b: string, numericFirst = false): number {
  const left = a.trim().replace(/^v/i, '');
  const right = b.trim().replace(/^v/i, '');
  if (left === right) return 0;

  if (numericFirst && /^-?\d+$/.test(left) && /^-?\d+$/.test(right)) {
    const diff = Number(left) - Number(right);
    return diff === 0 ? 0 : diff > 0 ? 1 : -1;
  }

  const [lMain, lPre] = splitPrerelease(left);
  const [rMain, rPre] = splitPrerelease(right);
  const lParts = lMain.split('.');
  const rParts = rMain.split('.');
  const max = Math.max(lParts.length, rParts.length);
  for (let i = 0; i < max; i++) {
    const cmp = compareIdentifier(lParts[i] ?? '0', rParts[i] ?? '0');
    if (cmp !== 0) return cmp;
  }

  if (lPre === null && rPre === null) return 0;
  if (lPre === null) return 1;
  if (rPre === null) return -1;

  const lPreParts = lPre.split('.');
  const rPreParts = rPre.split('.');
  const maxPre = Math.max(lPreParts.length, rPreParts.length);
  for (let i = 0; i < maxPre; i++) {
    const lp = lPreParts[i];
    const rp = rPreParts[i];
    if (lp === undefined) return -1;
    if (rp === undefined) return 1;
    const cmp = compareIdentifier(lp, rp);
    if (cmp !== 0) return cmp;
  }
  return 0;
}

function splitPrerelease(version: string): [string, string | null] {
  const withoutBuild = version.split('+')[0] ?? version;
  const dash = withoutBuild.indexOf('-');
  if (dash < 0) return [withoutBuild, null];
  return [withoutBuild.slice(0, dash), withoutBuild.slice(dash + 1)];
}

function compareIdentifier(a: string, b: string): number {
  const aNum = /^-?\d+$/.test(a);
  const bNum = /^-?\d+$/.test(b);
  if (aNum && bNum) {
    const diff = Number(a) - Number(b);
    return diff === 0 ? 0 : diff > 0 ? 1 : -1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
