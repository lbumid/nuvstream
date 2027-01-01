import { useSyncExternalStore } from 'react';

import { recordErrorReport } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import type { InstalledPlugin } from '@/shared/services/plugins/types';
import { cloudstreamHome, createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { redactSecrets } from '@/shared/utils/redact';
import { type Provider, pluginProviders } from './providers';
import { type ProviderTest, type TestStep, testProvider } from './test-provider';

export type TestState = { running: true; steps: TestStep[] } | ({ running: false } & ProviderTest);

export type BatchCounts = { done: number; total: number; passed: number; failed: number };
/** What the last batch came to, kept after it ends. */
export type BatchReport = BatchCounts & { stopped: boolean };

type State = {
  results: ReadonlyMap<string, TestState>;
  batch: BatchCounts | null;
  report: BatchReport | null;
};

/** Results are kept while the app runs, so they survive moving between screens. */
let state: State = { results: new Map(), batch: null, report: null };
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

async function runOne(plugin: InstalledPlugin, provider: Provider): Promise<void> {
  const { id } = provider;
  if (state.results.get(id)?.running) return;
  setResult(id, { running: true, steps: [] });
  try {
    const manager = await getPluginManager();
    const key = getTmdbApiKey(manager.store);
    const clean = (steps: TestStep[]) =>
      steps.map((s) => ({ ...s, detail: redactSecrets(s.detail, key ? [key] : []) }));
    const runtime = {
      ...(await createSourceResolverRuntime()),
      homeCloudstream: (p: InstalledPlugin, name?: string | null) => cloudstreamHome(p, 1, name),
    };
    const result = await testProvider(
      plugin,
      manager.store.getCatalogPlugin(plugin.id),
      runtime,
      (steps) => setResult(id, { running: true, steps: clean(steps) }),
      provider,
    );
    setResult(id, { running: false, ...result, steps: clean(result.steps) });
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
          pluginName: provider.name,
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
        pluginName: provider.name,
        pluginOrigin: plugin.origin,
        pluginVersion: plugin.version,
      },
    });
    setResult(id, { running: false, status: 'error', sources: [], steps: [{ label: 'Test', ok: false, detail }] });
  }
}

/** Tests one provider, or every provider of the extension. */
export async function runProviderTest(plugin: InstalledPlugin, provider?: Provider): Promise<void> {
  for (const target of provider ? [provider] : pluginProviders(plugin)) await runOne(plugin, target);
}

/** Tests the providers of these plugins, a few at a time, until done or stopped. */
export async function runProviderTests(plugins: InstalledPlugin[]): Promise<void> {
  if (state.batch) return;
  stopRequested = false;
  const waiting = plugins.flatMap((plugin) => pluginProviders(plugin).map((provider) => ({ plugin, provider })));
  const total = waiting.length;
  const counts: BatchCounts = { done: 0, total, passed: 0, failed: 0 };
  set({ batch: { ...counts }, report: null });
  const worker = async () => {
    for (let next = waiting.shift(); next && !stopRequested; next = waiting.shift()) {
      await runOne(next.plugin, next.provider);
      const result = state.results.get(next.provider.id);
      if (result && !result.running && result.status === 'error') counts.failed++;
      else counts.passed++;
      counts.done++;
      set({ batch: { ...counts } });
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    set({ batch: null, report: { ...counts, stopped: stopRequested } });
  }
}

/** The one result shown for an extension: a running test, else a failed one, else one that works. */
export function extensionTest(results: State['results'], plugin: InstalledPlugin): TestState | undefined {
  const tests = pluginProviders(plugin).flatMap((p) => results.get(p.id) ?? []);
  return (
    tests.find((t) => t.running) ??
    tests.find((t) => !t.running && t.status === 'error') ??
    tests.find((t) => !t.running && t.status === 'works') ??
    tests[0]
  );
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
