import { useSyncExternalStore } from 'react';

import { recordErrorReport } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import type { InstalledPlugin } from '@/shared/services/plugins/types';
import { cloudstreamHome, createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { redactSecrets } from '@/shared/utils/redact';
import { type ProviderTest, type TestStep, testProvider } from './test-provider';

export type TestState = { running: true; steps: TestStep[] } | ({ running: false } & ProviderTest);

type State = { results: ReadonlyMap<string, TestState>; batch: { done: number; total: number } | null };

/** Results are kept while the app runs, so they survive moving between screens. */
let state: State = { results: new Map(), batch: null };
const listeners = new Set<() => void>();
let stopRequested = false;

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

const setResult = (id: string, result: TestState) => set({ results: new Map(state.results).set(id, result) });

export function useProviderTests(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

export async function runProviderTest(plugin: InstalledPlugin): Promise<void> {
  if (state.results.get(plugin.id)?.running) return;
  setResult(plugin.id, { running: true, steps: [] });
  try {
    const manager = await getPluginManager();
    const key = getTmdbApiKey(manager.store);
    const clean = (steps: TestStep[]) =>
      steps.map((s) => ({ ...s, detail: redactSecrets(s.detail, key ? [key] : []) }));
    const runtime = { ...(await createSourceResolverRuntime()), homeCloudstream: cloudstreamHome };
    const result = await testProvider(plugin, manager.store.getCatalogPlugin(plugin.id), runtime, (steps) =>
      setResult(plugin.id, { running: true, steps: clean(steps) }),
    );
    setResult(plugin.id, { running: false, ...result, steps: clean(result.steps) });
    if (result.status === 'error') {
      const failedSteps = clean(result.steps)
        .filter((s) => !s.ok)
        .map((s) => `${s.label}: ${s.detail}`)
        .join(' | ');
      recordErrorReport({
        category: 'provider_error',
        error: failedSteps || 'Provider test failed',
        knownSecrets: key ? [key] : [],
        context: {
          operation: 'testProvider',
          pluginId: plugin.id,
          pluginName: plugin.name,
          pluginOrigin: plugin.origin,
          pluginVersion: plugin.version,
        },
      });
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    recordErrorReport({
      category: 'provider_error',
      error: err,
      context: {
        operation: 'testProvider',
        pluginId: plugin.id,
        pluginName: plugin.name,
        pluginOrigin: plugin.origin,
        pluginVersion: plugin.version,
      },
    });
    setResult(plugin.id, { running: false, status: 'error', sources: [], steps: [{ label: 'Test', ok: false, detail }] });
  }
}

/** Tests a list of providers, a few at a time, until done or stopped. */
export async function runProviderTests(plugins: InstalledPlugin[]): Promise<void> {
  if (state.batch) return;
  stopRequested = false;
  const waiting = [...plugins];
  let done = 0;
  set({ batch: { done, total: plugins.length } });
  const worker = async () => {
    for (let plugin = waiting.shift(); plugin && !stopRequested; plugin = waiting.shift()) {
      await runProviderTest(plugin);
      set({ batch: { done: ++done, total: plugins.length } });
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    set({ batch: null });
  }
}

export function stopProviderTests(): void {
  stopRequested = true;
}

export function testSummary(result: TestState | undefined): { text: string; tone: 'good' | 'bad' | 'plain' } | null {
  if (!result) return null;
  if (result.running) return { text: 'Testing…', tone: 'plain' };
  if (result.status === 'works') return { text: `Works · ${result.sources.length} links`, tone: 'good' };
  return result.status === 'empty' ? { text: 'No links', tone: 'plain' } : { text: 'Failed', tone: 'bad' };
}
