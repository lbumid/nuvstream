import type { MediaRef, SourceOrigin, StreamSource, StreamType, SubtitleTrack } from '../sources/types.ts';

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'canceled';

/** What a download belongs to, so it can be filed under its movie or series. */
export type DownloadMeta = {
  key: string;
  kind: 'movie' | 'series';
  showTitle: string;
  posterUrl: string | null;
  /** For the player's loading and pause screens. */
  backdropUrl?: string | null;
  logoUrl?: string | null;
  season?: number | null;
  episode?: number | null;
  episodeName?: string | null;
  /** Where playback progress is stored, shared with streaming the same title. */
  resumeKey: string;
};

export type DownloadRecord = {
  id: string;
  title: string;
  origin: SourceOrigin;
  pluginId: string;
  /** Which of the extension's providers it came from. Missing on older downloads. */
  providerId?: string | null;
  provider: string;
  url: string;
  streamType: StreamType;
  headers: Record<string, string>;
  drm: boolean;
  downloadable: boolean;
  status: DownloadStatus;
  localPath: string | null;
  tempPath: string | null;
  bytesDownloaded: number;
  totalBytes: number | null;
  refreshAttempted: boolean;
  error: string | null;
  /** Height and name of the chosen source, used to find it again when its link expires. */
  quality: number | null;
  sourceTitle: string | null;
  mediaRef: MediaRef | null;
  meta: DownloadMeta | null;
  /** Remote tracks while downloading; local files once completed. */
  subtitles: SubtitleTrack[];
  /** Profiles that asked for this download. None means it belongs to everyone. */
  profileIds?: string[];
  createdAt: number;
  updatedAt: number;
};

export type DownloadTaskResult = {
  bytesDownloaded: number;
  totalBytes: number | null;
};

export type DownloadTaskHandle = {
  start(): Promise<DownloadTaskResult>;
  pause(): Promise<void>;
  cancel(): Promise<void>;
};

export type DownloadExecutor = {
  getFreeDiskBytes(): Promise<number | null>;
  createTempPath(id: string, streamType: StreamType): string;
  createFinalPath(id: string, streamType: StreamType): string;
  moveToFinal(tempPath: string, finalPath: string): Promise<void>;
  deleteSafely(path: string | null): Promise<void>;
  fileExists(path: string | null): boolean;
  /** Saves subtitles for offline use and returns the tracks that could be saved. */
  saveSubtitles?(id: string, tracks: SubtitleTrack[]): Promise<SubtitleTrack[]>;
  createTask(
    record: DownloadRecord,
    onProgress: (bytesDownloaded: number, totalBytes: number | null) => void,
  ): DownloadTaskHandle;
};

export type DownloadError = Error & {
  httpStatus?: number;
  code?: string;
};

export type RefreshSourceFn = (record: DownloadRecord) => Promise<StreamSource | null>;

/** A source from a provider other than the ones already tried, or null. */
export type FindAlternativeFn = (record: DownloadRecord, triedProviders: string[]) => Promise<StreamSource | null>;

/**
 * Whether another provider should take over a failed download. A dropped connection keeps the part
 * already downloaded, so only the source's own failures give that up.
 */
export function shouldChangeProvider(err: unknown, bytesDownloaded: number): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (/space|ENOSPC/i.test(msg)) return false;
  return bytesDownloaded === 0 || isExpiredLinkError(err) || /\bHTTP 5\d\d\b/.test(msg);
}

export class DownloadValidationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DownloadValidationError';
    this.code = code;
  }
}

export function isExpiredLinkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as DownloadError).httpStatus;
  if (status === 403 || status === 404 || status === 410) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(403|404|410)\b/.test(msg);
}
