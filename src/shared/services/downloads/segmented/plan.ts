/** Everything needed to turn a segmented stream into a folder that plays offline. */
export type StreamPlan = {
  /** Local playlists or manifests. They only name local files, never the original URLs. */
  texts: { path: string; text: string }[];
  /** Files to download, with paths relative to the download's folder. */
  files: { url: string; path: string }[];
  estimatedBytes: number | null;
};

/** Loads a playlist and reports the URL it finally came from, which relative links resolve against. */
export type FetchText = (url: string) => Promise<{ text: string; url: string }>;

/** Hands out one local name per URL, so a file shared by many byte ranges is downloaded once. */
export class FileList {
  readonly files: StreamPlan['files'] = [];
  private readonly byUrl = new Map<string, string>();

  add(url: string, makePath: () => string): string {
    const known = this.byUrl.get(url);
    if (known) return known;
    const path = makePath();
    this.byUrl.set(url, path);
    this.files.push({ url, path });
    return path;
  }
}

/** Picks the best height that is not above the one the user chose, or the best overall. */
export function pickRendition<T extends { height: number; bandwidth: number }>(
  options: T[],
  preferredHeight?: number | null,
): T | undefined {
  const best = [...options].sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth);
  if (!preferredHeight || !best.some((o) => o.height > 0)) return best[0];
  return best.find((o) => o.height <= preferredHeight) ?? best[best.length - 1];
}
