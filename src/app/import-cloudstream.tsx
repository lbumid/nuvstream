import { File } from 'expo-file-system';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { type Chosen, type ImportResult, runImport } from '@/shared/services/cloudstream-import/run';
import { type Backup, BackupError, MAX_BACKUP_BYTES, parseBackup } from '@/shared/services/cloudstream-import/parse';
import { TmdbClient } from '@/shared/services/metadata/tmdb-client';
import { getDatabase, getPluginManager } from '@/shared/services/plugins/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { Button, Notice } from '@/shared/ui/controls';
import { ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';

const ALL: Chosen = { repositories: true, lists: true, progress: true };

type Loaded = { backup: Backup; apiKey: string | null };

async function chooseBackup(): Promise<Loaded | null> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return null;
  const file = picked.result;
  if (file.size > MAX_BACKUP_BYTES) throw new BackupError('This file is too large to be a CloudStream backup.');
  const backup = parseBackup(await file.text());
  return { backup, apiKey: getTmdbApiKey((await getPluginManager()).store) };
}

export default function ImportCloudstreamScreen() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [chosen, setChosen] = useState(ALL);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const attempt = async (label: string, action: () => Promise<void>, failure: string) => {
    setError(null);
    setBusy(label);
    try {
      await action();
    } catch (err) {
      // Only our own refusals are shown: other errors can quote the file or an address.
      setError(err instanceof BackupError ? err.message : failure);
    } finally {
      setBusy(null);
    }
  };

  const choose = () =>
    attempt(
      'Reading the file…',
      async () => {
        const next = await chooseBackup();
        if (!next) return;
        setLoaded(next);
        setChosen(ALL);
        setResult(null);
      },
      'The file could not be read.',
    );

  const start = () =>
    attempt(
      'Importing…',
      async () => {
        const { backup, apiKey } = loaded!;
        const manager = await getPluginManager();
        const target = {
          manager,
          store: manager.store,
          db: await getDatabase(),
          tmdb: apiKey ? new TmdbClient({ apiKey }) : null,
        };
        setResult(await runImport(backup, chosen, target, setBusy));
        setLoaded(null);
      },
      'The import stopped. Importing the same file again is safe.',
    );

  const backup = loaded?.backup;
  const library = backup?.titles.filter((t) => t.favorite || t.list).length ?? 0;
  const watched = new Set(backup?.progress.map((p) => p.titleId)).size;
  const noKey = !!loaded && !loaded.apiKey;
  const rows = backup
    ? [
        { key: 'repositories' as const, label: 'Repositories', count: backup.repositories.length, off: false },
        { key: 'lists' as const, label: 'Favorites and bookmarks', count: library, off: noKey },
        { key: 'progress' as const, label: 'Watch progress', count: watched, off: noKey },
      ]
    : [];
  const anything = rows.some((row) => chosen[row.key] && row.count && !row.off);

  return (
    <Screen title="Import from CloudStream">
      <SettingsPage>
        {error ? <Notice text={error} /> : null}
        {busy ? <Notice text={busy} tone="info" /> : null}
        {backup && !busy ? (
          <ListSection
            title="In this backup"
            footer={[
              backup.accounts > 1 ? 'Only the account with the most data is imported.' : '',
              backup.skipped ? `Entries that could not be read: ${backup.skipped}.` : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {rows.map((row) => (
              <ListToggleRow
                key={row.key}
                label={row.label}
                description={row.key === 'repositories' ? `${row.count}` : `${row.count} ${row.count === 1 ? 'title' : 'titles'}`}
                value={chosen[row.key] && !row.off && row.count > 0}
                disabled={row.off || !row.count}
                onValueChange={(value) => setChosen((now) => ({ ...now, [row.key]: value }))}
              />
            ))}
          </ListSection>
        ) : null}
        {noKey && !busy ? <Notice text="Without a TMDB API key only repositories can be imported. Add one in Settings." /> : null}

        {result ? (
          <View className="gap-3">
            <Notice tone="info" text={[...result.lines, 'Install extensions from Extensions > Browse.'].join('\n')} />
            {result.problems.map((problem) => (
              <ListSection key={problem.title} title={problem.title}>
                {problem.names.length ? (
                  <Text className="px-4 py-3 font-t3-regular text-sm text-foreground">{problem.names.join('\n')}</Text>
                ) : null}
              </ListSection>
            ))}
          </View>
        ) : null}

        {!busy ? (
          <View className="gap-3">
            {backup ? <Button label="Import" onPress={() => void start()} disabled={!anything} /> : null}
            <Button
              label={backup ? 'Choose another file' : 'Choose backup file'}
              variant={backup ? 'secondary' : 'primary'}
              onPress={() => void choose()}
            />
            {!backup && !result ? (
              <Text className="px-4 font-t3-regular text-sm text-foreground-muted">
                In CloudStream, use Settings &gt; Backup to make a CS3_Backup file. Nothing is changed until you press Import.
              </Text>
            ) : null}
          </View>
        ) : null}
      </SettingsPage>
    </Screen>
  );
}
