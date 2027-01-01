import type { CloudstreamSearchItem } from '../sources/types.ts';
import type { TmdbSummary } from '../metadata/types.ts';

export type SearchGroupStatus = 'loading' | 'found' | 'empty' | 'error';

export type SearchGroup = {
  id: string;
  label: string;
  origin: 'tmdb' | 'cloudstream' | 'addon';
  pluginId?: string;
  /** The extension's provider, when it has several. */
  providerName?: string | null;
  status: SearchGroupStatus;
  tmdbItems: TmdbSummary[];
  csItems: CloudstreamSearchItem[];
  error?: string;
};

export type SearchProviderTask = {
  id: string;
  label: string;
  origin: 'tmdb' | 'cloudstream' | 'addon';
  pluginId?: string;
  /** The extension's provider, when it has several. */
  providerName?: string | null;
  run: (query: string, signal: AbortSignal) => Promise<{
    tmdbItems?: TmdbSummary[];
    csItems?: CloudstreamSearchItem[];
  }>;
};

export type SearchSnapshot = {
  requestId: number;
  query: string;
  groups: SearchGroup[];
};

/**
 * Coordinates parallel TMDB + CloudStream searches with request-id fencing
 * so stale responses from an older query never overwrite a newer one (T3.1, DS-2, NF-3).
 */
export class SearchCoordinator {
  private currentId = 0;
  private controller: AbortController | null = null;
  private readonly onUpdate: (snapshot: SearchSnapshot) => void;

  constructor(onUpdate: (snapshot: SearchSnapshot) => void) {
    this.onUpdate = onUpdate;
  }

  cancel(): void {
    this.currentId++;
    this.controller?.abort();
    this.controller = null;
  }

  async search(query: string, tasks: SearchProviderTask[]): Promise<SearchSnapshot> {
    this.cancel();
    const requestId = ++this.currentId;
    const trimmed = query.trim();
    if (!trimmed) {
      const empty: SearchSnapshot = { requestId, query: '', groups: [] };
      this.onUpdate(empty);
      return empty;
    }

    const controller = new AbortController();
    this.controller = controller;

    const groups: SearchGroup[] = tasks.map((task) => ({
      id: task.id,
      label: task.label,
      origin: task.origin,
      pluginId: task.pluginId,
      providerName: task.providerName,
      status: 'loading',
      tmdbItems: [],
      csItems: [],
    }));

    const emit = () => {
      if (requestId !== this.currentId) return;
      this.onUpdate({
        requestId,
        query: trimmed,
        groups: groups.map((g) => ({ ...g })),
      });
    };

    emit();

    await Promise.all(
      tasks.map(async (task, index) => {
        try {
          const result = await task.run(trimmed, controller.signal);
          if (requestId !== this.currentId || controller.signal.aborted) return;
          const tmdbItems = result.tmdbItems ?? [];
          const csItems = result.csItems ?? [];
          const count = tmdbItems.length + csItems.length;
          groups[index] = {
            ...groups[index]!,
            status: count > 0 ? 'found' : 'empty',
            tmdbItems,
            csItems,
          };
          emit();
        } catch (err) {
          if (requestId !== this.currentId || controller.signal.aborted) return;
          groups[index] = {
            ...groups[index]!,
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          };
          emit();
        }
      }),
    );

    return {
      requestId,
      query: trimmed,
      groups: groups.map((g) => ({ ...g })),
    };
  }
}
