// The whole import, in order: repositories, then titles, which need TMDB.
import type { PluginDrizzleDb, PluginStore } from '../plugins/database.ts';
import { importLists, importProgress, importRepositories, type RepositoryTarget } from './apply.ts';
import { matchTitles, type TmdbLookup } from './match.ts';
import type { Backup } from './parse.ts';

export type Chosen = { repositories: boolean; lists: boolean; progress: boolean };

export type ImportResult = { lines: string[]; problems: { title: string; names: string[] }[] };

export type ImportTarget = {
  manager: RepositoryTarget;
  store: PluginStore;
  db: PluginDrizzleDb;
  /** Null without a TMDB key: then only repositories are imported. */
  tmdb: TmdbLookup | null;
};

export async function runImport(
  backup: Backup,
  chosen: Chosen,
  { manager, store, db, tmdb }: ImportTarget,
  say: (text: string) => void = () => {},
): Promise<ImportResult> {
  const result: ImportResult = { lines: [], problems: [] };

  if (chosen.repositories && backup.repositories.length) {
    say('Adding repositories…');
    const repos = await importRepositories(backup.repositories, manager);
    result.lines.push(`Repositories: ${repos.added} added, ${repos.already} already there.`);
    if (repos.failed.length) result.problems.push({ title: 'Repositories that could not be added', names: repos.failed });
  }

  const watched = new Set(backup.progress.map((p) => p.titleId));
  const titles = backup.titles.filter((t) => (chosen.lists && (t.favorite || t.list)) || (chosen.progress && watched.has(t.id)));
  if (!tmdb || !titles.length) return result;

  const found = await matchTitles(titles, tmdb, (done) => say(`Finding titles on TMDB: ${done} of ${titles.length}`));
  if (found.keyRejected) {
    result.problems.push({ title: 'TMDB rejected the API key, so no titles were imported', names: [] });
    return result;
  }
  if (chosen.lists) {
    const lists = importLists(db, backup.titles, found.matched);
    result.lines.push(`Favorites and bookmarks: ${lists.added} added, ${lists.already} already there.`);
  }
  if (chosen.progress) {
    const progress = importProgress(db, store, backup.progress, found.matched);
    result.lines.push(`Watch progress: ${progress.added} added, ${progress.kept} already there or newer here.`);
  }
  if (found.unmatched.length) result.problems.push({ title: 'Could not match', names: found.unmatched });
  if (found.unchecked.length) {
    result.problems.push({ title: 'TMDB could not be reached for these. Import again to retry', names: found.unchecked });
  }
  return result;
}
