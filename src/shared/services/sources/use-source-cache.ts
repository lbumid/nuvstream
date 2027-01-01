import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import { getPluginManager } from '@/shared/services/plugins/platform';
import { createSourceResolverRuntime } from './platform';
import { getTmdbApiKey } from './plugin-settings';
import { mediaRefCacheKey, SourceCache, type SourceCacheSnapshot } from './source-cache';
import { resolveSources } from './source-resolver';
import type { MediaRef } from './types';

/** App-wide in-memory cache of resolved provider streams. */
export const sourceCache = new SourceCache();

async function fetchWithPlugins(ref: MediaRef, onEvent: Parameters<typeof resolveSources>[1]['onEvent']) {
  const manager = await getPluginManager();
  const apiKey = getTmdbApiKey(manager.store);
  await resolveSources(ref, {
    plugins: manager.listInstalledPlugins(),
    runtime: await createSourceResolverRuntime(),
    knownSecrets: apiKey ? [apiKey] : [],
    onEvent,
  });
}

/** Prefetches providers for `ref` and caches the results for the TTL window. */
export function prefetchSources(ref: MediaRef, options?: { force?: boolean }): Promise<SourceCacheSnapshot> {
  return sourceCache.start(ref, fetchWithPlugins, options);
}

/** Invalidates cached sources for one title/episode, or everything when omitted. */
export function invalidateSourceCache(ref?: MediaRef): void {
  sourceCache.invalidate(ref);
}

/** Subscribes to cached/in-flight provider sources for a ref without refetching on every render. */
export function useCachedSources(ref: MediaRef | null): SourceCacheSnapshot | null {
  const key = ref ? mediaRefCacheKey(ref) : null;
  const refObj = useRef(ref);
  refObj.current = ref;

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!refObj.current || !key) return () => {};
      return sourceCache.subscribe(refObj.current, listener);
    },
    [key],
  );
  const getSnapshot = useCallback(
    () => (refObj.current && key ? sourceCache.peek(refObj.current) : null),
    [key],
  );

  return useSyncExternalStore(subscribe, getSnapshot);
}

/** Automatically starts prefetching providers for `ref` when mounted or when the target changes. */
export function usePrefetchSources(ref: MediaRef | null, enabled = true): SourceCacheSnapshot | null {
  const key = ref ? mediaRefCacheKey(ref) : null;
  const refObj = useRef(ref);
  refObj.current = ref;

  useEffect(() => {
    if (!enabled || !key || !refObj.current) return;
    void prefetchSources(refObj.current);
  }, [enabled, key]);

  return useCachedSources(enabled ? ref : null);
}
