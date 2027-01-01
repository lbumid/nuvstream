import { type DownloadRecord, type DownloadTaskHandle, DownloadValidationError, isExpiredLinkError } from '../types.ts';
import { planDash } from './dash.ts';
import { planHls } from './hls.ts';
import type { StreamPlan } from './plan.ts';

export type SegmentedIo = {
  fetchText(url: string, headers: Record<string, string>, signal: AbortSignal): Promise<{ text: string; url: string }>;
  /** Saves to `path` only once complete, and returns the size in bytes. */
  downloadFile(url: string, path: string, headers: Record<string, string>, signal: AbortSignal): Promise<number>;
  /** Size in bytes, or null when the file does not exist. */
  fileSize(path: string): number | null;
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  /** Deletes the folder's contents, leaving an empty folder. */
  resetFolder(path: string): Promise<void>;
  getFreeDiskBytes(): Promise<number | null>;
};

const DEFAULT_CONNECTIONS = 4;
const ATTEMPTS = 3;
const HEADROOM_BYTES = 50 * 1024 * 1024;

/** Reuses finished files only if the stream still has the same shape as before. */
async function prepareFolder(folder: string, plan: StreamPlan, io: SegmentedIo): Promise<void> {
  const saved = await Promise.all(plan.texts.map((t) => io.readText(`${folder}/${t.path}`)));
  if (saved.every((text, i) => text === plan.texts[i]!.text)) return;
  await io.resetFolder(folder);
  for (const t of plan.texts) await io.writeText(`${folder}/${t.path}`, t.text);
}

/** Downloads an HLS or DASH stream into a folder. Starting it again continues where it stopped. */
export function createSegmentedTask(
  record: DownloadRecord,
  io: SegmentedIo,
  onProgress: (bytesDownloaded: number, totalBytes: number | null) => void,
  connections = DEFAULT_CONNECTIONS,
): DownloadTaskHandle {
  const controller = new AbortController();
  const { signal } = controller;
  let running: Promise<unknown> = Promise.resolve();

  const run = async () => {
    const folder = record.tempPath!.replace(/\/+$/, '');
    const planner = record.streamType === 'dash' ? planDash : planHls;
    const plan = await planner(record.url, (url) => io.fetchText(url, record.headers, signal), record.quality);
    signal.throwIfAborted();
    await prepareFolder(folder, plan, io);

    let bytes = 0;
    let done = 0;
    const waiting = plan.files.filter((f) => {
      const size = io.fileSize(`${folder}/${f.path}`);
      if (size === null) return true;
      bytes += size;
      done++;
      return false;
    });
    if (plan.estimatedBytes) {
      const free = await io.getFreeDiskBytes();
      if (free !== null && free < plan.estimatedBytes - bytes + HEADROOM_BYTES) {
        throw new DownloadValidationError('INSUFFICIENT_SPACE', 'Not enough free storage space.');
      }
    }
    // The real total is unknown until the end, so it is projected from the files finished so far.
    const report = () => onProgress(bytes, done > 0 ? Math.round((bytes / done) * plan.files.length) : null);
    if (done > 0) report();

    // One failure stops the other workers too, so nothing writes to the folder after run() ends.
    const stop = new AbortController();
    const forward = () => stop.abort();
    signal.addEventListener('abort', forward);
    let failure: unknown;
    const worker = async () => {
      for (let file = waiting.shift(); file && !stop.signal.aborted; file = waiting.shift()) {
        // No delay between attempts: Android pauses JavaScript timers while the app is in the background.
        for (let attempt = 1; ; attempt++) {
          try {
            // Awaited first: `bytes += await` would read the total before the other workers add to it.
            const size = await io.downloadFile(file.url, `${folder}/${file.path}`, record.headers, stop.signal);
            bytes += size;
            done++;
            report();
            break;
          } catch (err) {
            if (stop.signal.aborted) return;
            if (attempt < ATTEMPTS && !isExpiredLinkError(err)) continue;
            failure = err;
            stop.abort();
            return;
          }
        }
      }
    };
    await Promise.all(Array.from({ length: connections }, worker));
    signal.removeEventListener('abort', forward);
    signal.throwIfAborted();
    if (failure) throw failure;
    return { bytesDownloaded: bytes, totalBytes: bytes };
  };

  const stopAndWait = async () => {
    controller.abort();
    await running.catch(() => undefined);
  };
  return {
    start() {
      const result = run();
      running = result;
      return result;
    },
    pause: stopAndWait,
    cancel: stopAndWait,
  };
}
