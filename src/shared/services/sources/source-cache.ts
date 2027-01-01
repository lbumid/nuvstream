import { sourceDedupeKey } from './normalize.ts';
import type { MediaRef, ProviderState, SourceEvent, StreamSource } from './types.ts';

/** How long prefetched provider results remain fresh in memory (10 minutes). */
export const DEFAULT_SOURCE_CACHE_TTL_MS = 10 * 60 * 1000;

export type SourceCacheStatus = 'idle' | 'fetching' | 'done' | 'error';

export type SourceCacheSnapshot = {
  key: string;
  status: SourceCacheStatus;
  sources: StreamSource[];
  providers: ProviderState[];
  /** Elapsed milliseconds from search start until each provider emitted its first source. */
  latencies: Record<string, number>;
  startedAt: number;
  fetchedAt: number | null;
  error: string | null;
};

type CacheEntry = {
  snapshot: SourceCacheSnapshot;
  promise: Promise<SourceCacheSnapshot> | null;
  listeners: Set<() => void>;
  activeRunId: number;
};

export type SourceFetcher = (
  ref: MediaRef,
  onEvent: (event: SourceEvent) => void,
) => Promise<unknown>;

/** Deterministic cache key for a movie, episode, CloudStream item, or add-on video. */
export function mediaRefCacheKey(ref: MediaRef): string {
  if (ref.kind === 'tmdb') {
    const id = String(ref.id).trim();
    if (ref.type === 'tv' && typeof ref.season === 'number' && typeof ref.episode === 'number') {
      return `tmdb:tv:${id}:s${ref.season}e${ref.episode}`;
    }
    return `tmdb:${ref.type}:${id}`;
  }
  if (ref.kind === 'cloudstream') {
    return `cs:${ref.scope ?? ref.pluginId}:${ref.data}`;
  }
  return `addon:${ref.addonId}:${ref.type}:${ref.id}`;
}

export class SourceCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly ttlMs: number;
  private readonly clock: () => number;
  private nextRunId = 0;

  constructor(options: { ttlMs?: number; clock?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_SOURCE_CACHE_TTL_MS;
    this.clock = options.clock ?? Date.now;
  }

  private isFresh(snapshot: SourceCacheSnapshot): boolean {
    if (snapshot.status === 'fetching') return true;
    if (snapshot.status !== 'done' || snapshot.fetchedAt === null) return false;
    return this.clock() - snapshot.fetchedAt < this.ttlMs;
  }

  private notify(entry: CacheEntry): void {
    entry.listeners.forEach((listener) => listener());
  }

  private getOrCreateEntry(key: string): CacheEntry {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        snapshot: {
          key,
          status: 'idle',
          sources: [],
          providers: [],
          latencies: {},
          startedAt: 0,
          fetchedAt: null,
          error: null,
        },
        promise: null,
        listeners: new Set(),
        activeRunId: 0,
      };
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Returns the current snapshot if fetching or still within TTL, otherwise null. */
  get(ref: MediaRef): SourceCacheSnapshot | null {
    const key = mediaRefCacheKey(ref);
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.snapshot.status === 'fetching' || this.isFresh(entry.snapshot)) {
      return entry.snapshot;
    }
    return null;
  }

  /** Returns the latest snapshot regardless of expiry (useful for UI showing state). */
  peek(ref: MediaRef): SourceCacheSnapshot | null {
    return this.entries.get(mediaRefCacheKey(ref))?.snapshot ?? null;
  }

  /** Subscribes to incremental updates for a ref. Returns an unsubscribe callback. */
  subscribe(ref: MediaRef, listener: () => void): () => void {
    const entry = this.getOrCreateEntry(mediaRefCacheKey(ref));
    entry.listeners.add(listener);
    return () => {
      entry.listeners.delete(listener);
    };
  }

  /**
   * Starts fetching providers for `ref` if not already cached (within TTL) or in flight.
   * Incremental events update subscribers immediately as providers answer.
   */
  start(ref: MediaRef, fetcher: SourceFetcher, options: { force?: boolean } = {}): Promise<SourceCacheSnapshot> {
    const key = mediaRefCacheKey(ref);
    const entry = this.getOrCreateEntry(key);

    if (!options.force) {
      if (entry.promise) return entry.promise;
      if (this.isFresh(entry.snapshot)) return Promise.resolve(entry.snapshot);
    }

    const runId = ++this.nextRunId;
    entry.activeRunId = runId;
    const startedAt = this.clock();
    const seenKeys = new Set<string>();
    const sources: StreamSource[] = [];
    const providers: ProviderState[] = [];
    const latencies: Record<string, number> = {};

    const snapshot: SourceCacheSnapshot = {
      key,
      status: 'fetching',
      sources: [],
      providers: [],
      latencies: {},
      startedAt,
      fetchedAt: null,
      error: null,
    };
    entry.snapshot = snapshot;
    this.notify(entry);

    const promise = (async () => {
      try {
        await fetcher(ref, (event) => {
          // Ignore stale events if a forced refresh or invalidation superseded this run.
          if (entry.activeRunId !== runId) return;
          if (event.kind === 'source') {
            const dedupeKey = sourceDedupeKey(event.source);
            if (seenKeys.has(dedupeKey)) return;
            seenKeys.add(dedupeKey);
            sources.push(event.source);
            const providerKey = event.source.providerId ?? event.source.pluginId;
            if (!(providerKey in latencies)) {
              latencies[providerKey] = Math.max(0, this.clock() - startedAt);
            }
          } else {
            const idx = providers.findIndex((p) => p.providerId === event.state.providerId);
            if (idx >= 0) providers[idx] = event.state;
            else providers.push(event.state);
          }
          entry.snapshot = {
            ...entry.snapshot,
            sources: [...sources],
            providers: [...providers],
            latencies: { ...latencies },
          };
          this.notify(entry);
        });
        if (entry.activeRunId === runId) {
          entry.snapshot = {
            ...entry.snapshot,
            status: 'done',
            fetchedAt: this.clock(),
          };
          this.notify(entry);
        }
        return entry.snapshot;
      } catch (err) {
        if (entry.activeRunId === runId) {
          entry.snapshot = {
            ...entry.snapshot,
            status: 'error',
            fetchedAt: this.clock(),
            error: err instanceof Error ? err.message : String(err),
          };
          this.notify(entry);
        }
        return entry.snapshot;
      } finally {
        if (entry.activeRunId === runId) {
          entry.promise = null;
        }
      }
    })();

    entry.promise = promise;
    return promise;
  }

  /** Clears a single ref or the entire cache. */
  invalidate(ref?: MediaRef): void {
    if (!ref) {
      for (const entry of this.entries.values()) {
        entry.activeRunId++;
        entry.promise = null;
        entry.snapshot = {
          key: entry.snapshot.key,
          status: 'idle',
          sources: [],
          providers: [],
          latencies: {},
          startedAt: 0,
          fetchedAt: null,
          error: null,
        };
        this.notify(entry);
      }
      this.entries.clear();
      return;
    }
    const key = mediaRefCacheKey(ref);
    const entry = this.entries.get(key);
    if (!entry) return;
    entry.activeRunId++;
    entry.promise = null;
    entry.snapshot = {
      key,
      status: 'idle',
      sources: [],
      providers: [],
      latencies: {},
      startedAt: 0,
      fetchedAt: null,
      error: null,
    };
    this.notify(entry);
  }
}
