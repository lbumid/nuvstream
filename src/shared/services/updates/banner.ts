import type { AppUpdate } from './releases.ts';

export type UpdateBannerInput = {
  canUpdate: boolean;
  inPlayer: boolean;
  update: AppUpdate | null;
  dismissed: string | null;
  downloading: boolean;
  progress: number | null;
  downloadedVersion: string | null;
  error: string | null;
};

export type UpdateBannerModel = {
  title: string;
  subtitle: string;
  /** From 0 to 1 for the topbar background fill. */
  progress: number;
  actionLabel: 'Update' | 'Install' | 'Retry';
  showAction: boolean;
  showClose: boolean;
  hasNotes: boolean;
  isError: boolean;
  isDownloading: boolean;
  isReady: boolean;
};

/** Formats a byte count using compact units like Nuvio's update banner. */
export function formatUpdateSize(sizeBytes: number): string {
  if (sizeBytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let value = sizeBytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 10 || unit === 0 ? String(Math.floor(value)) : String(Math.floor(value * 10) / 10);
  return `${rounded} ${units[unit]}`;
}

/** Computes the topbar update banner content and controls, or null when hidden. */
export function getUpdateBannerModel(input: UpdateBannerInput): UpdateBannerModel | null {
  const { canUpdate, inPlayer, update, dismissed, downloading, progress, downloadedVersion, error } = input;
  if (!canUpdate || inPlayer || !update) return null;
  if (dismissed === update.version && !downloading && error === null) return null;

  const isReady = !downloading && downloadedVersion === update.version;
  const isError = error !== null && !downloading;
  const pct = progress === null ? null : Math.min(100, Math.max(0, Math.floor(progress * 100)));
  const fill = downloading && progress !== null ? Math.min(1, Math.max(0, progress)) : 0;

  const subtitle = isError
    ? error
    : downloading
      ? pct !== null
        ? `Downloading ${pct}%`
        : 'Preparing download…'
      : isReady
        ? 'A new version is ready to install.'
        : 'Update available';

  const title = update.apkSize > 0 ? `${update.version} • ${formatUpdateSize(update.apkSize)}` : update.version;
  const actionLabel: UpdateBannerModel['actionLabel'] = isReady ? 'Install' : isError ? 'Retry' : 'Update';

  return {
    title,
    subtitle,
    progress: fill,
    actionLabel,
    showAction: !downloading,
    showClose: !downloading,
    hasNotes: update.notes.trim().length > 0,
    isError,
    isDownloading: downloading,
    isReady,
  };
}
