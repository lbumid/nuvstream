import type { CatalogPlugin, InstalledPlugin } from '../plugins/types.ts';
import { normalizeCloudstreamLinks, normalizeNuvioStreams } from '../sources/normalize.ts';
import type { SourceResolverRuntime } from '../sources/source-resolver.ts';
import type { CloudstreamHomeResponse, StreamSource } from '../sources/types.ts';
import { pluginProviders } from './providers.ts';

export type TestStep = { label: string; ok: boolean; detail: string };

/** `empty` means the provider ran but had no link for the sample, as with an anime-only one. */
export type TestStatus = 'works' | 'empty' | 'error';

export type ProviderTest = { status: TestStatus; steps: TestStep[]; sources: StreamSource[] };

export type TestRuntime = SourceResolverRuntime & {
  homeCloudstream(plugin: InstalledPlugin, provider?: string | null): Promise<CloudstreamHomeResponse>;
};

// The Matrix, which NuvioMobile tests with, and Breaking Bad for providers that only have series.
const SAMPLE_MOVIE = { tmdbId: '603', name: 'The Matrix' };
const SAMPLE_SERIES = { tmdbId: '1396', name: 'Breaking Bad S1E1' };
const FALLBACK_QUERIES = ['love', 'the', 'man'];

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Runs a provider end to end, the way Nuvio and CloudStream test theirs. */
export async function testProvider(
  plugin: InstalledPlugin,
  catalog: CatalogPlugin | null,
  runtime: TestRuntime,
  onStep: (steps: TestStep[]) => void = () => undefined,
  provider = pluginProviders(plugin)[0]!,
): Promise<ProviderTest> {
  const { engineName } = provider;
  const steps: TestStep[] = [];
  const add = (label: string, ok: boolean, detail: string) => {
    steps.push({ label, ok, detail });
    onStep([...steps]);
  };
  const finish = (sources: StreamSource[], failed: boolean): ProviderTest => ({
    status: sources.length > 0 ? 'works' : failed ? 'error' : 'empty',
    steps,
    sources,
  });

  if (plugin.origin === 'nuvio') {
    const types = (catalog?.types ?? []).map((t) => t.toLowerCase());
    const movie = types.length === 0 || types.includes('movie');
    const sample = movie ? SAMPLE_MOVIE : SAMPLE_SERIES;
    const type = movie ? 'movie' : types.includes('tv') ? 'tv' : 'series';
    try {
      const raw = await runtime.runNuvio(
        plugin,
        sample.tmdbId,
        type,
        movie ? null : 1,
        movie ? null : 1,
        JSON.stringify(runtime.getPluginSettings(plugin.id)),
      );
      const sources = normalizeNuvioStreams(plugin.id, plugin.name, raw);
      add('Streams', sources.length > 0, `${count(sources.length, 'link')} for ${sample.name}`);
      return finish(sources, false);
    } catch (err) {
      add('Streams', false, message(err));
      return finish([], true);
    }
  }

  // A home page is optional for an extension, so a failure here does not end the test.
  let names: string[] = [];
  try {
    const home = await runtime.homeCloudstream(plugin, engineName);
    names = home.sections.flatMap((s) => s.items.map((i) => i.name));
    add('Home page', names.length > 0, count(names.length, 'title'));
  } catch (err) {
    add('Home page', false, message(err));
  }

  let failed = false;
  // Titles from its own home page are sure to exist on the site.
  const queries = [...names.slice(0, 2).map((n) => n.split(' ')[0]!), ...FALLBACK_QUERIES].slice(0, 3);
  let items: { name: string; url: string }[] = [];
  for (const query of queries) {
    try {
      items = (await runtime.searchCloudstream!(plugin, query, engineName)).items;
      add('Search', items.length > 0, `${count(items.length, 'result')} for "${query}"`);
      if (items.length > 0) break;
    } catch (err) {
      failed = true;
      add('Search', false, message(err));
    }
  }

  // Only a few results are tried, to go easy on the site.
  for (const item of items.slice(0, 3)) {
    try {
      const loaded = await runtime.loadCloudstream!(plugin, item.url, engineName);
      const data = loaded.dataUrl ?? loaded.episodes[0]?.data ?? null;
      add('Load', data !== null, data === null ? `Nothing playable in ${item.name}` : item.name);
      if (data === null) continue;
      const links = await runtime.loadCloudstreamLinks(plugin, data, engineName);
      const sources = normalizeCloudstreamLinks(plugin.id, links, provider.id);
      add('Links', sources.length > 0, count(sources.length, 'link'));
      if (sources.length > 0) return finish(sources, false);
    } catch (err) {
      failed = true;
      add('Load', false, message(err));
    }
  }
  return finish([], failed);
}
