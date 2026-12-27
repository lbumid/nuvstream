import type { Origin } from '../plugins/types.ts';
import type { StreamSource, StreamType } from '../sources/types.ts';

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'canceled';

export type DownloadRecord = {
  id: string;
  title: string;
  origin: Origin;
  pluginId: string;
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
