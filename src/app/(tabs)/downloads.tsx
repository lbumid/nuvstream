import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Image, Pressable, Text, View } from 'react-native';

import { CheckIcon, ChevronRightIcon } from '@/shared/ui/icons';
import { DownloadProgress, ProgressBar } from '@/shared/ui/download-progress';
import { Screen } from '@/shared/ui/screen';
import { toast } from '@/shared/ui/toast';
import { Button, EmptyState } from '@/shared/ui/controls';
import { downloadErrorText } from '@/shared/services/downloads/download-error';
import { formatBytes, groupDownloads, type LibraryGroup } from '@/shared/services/downloads/library';
import { getDownloadManager, getFreeSpace } from '@/shared/services/downloads/platform';
import { overallProgress } from '@/shared/services/downloads/progress';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { useColors } from '@/shared/theme/index';

function summary(group: LibraryGroup): string {
  // A single file's state is shown with its progress bar.
  if (group.items.length === 1) {
    if (group.completed) return `Downloaded · ${formatBytes(group.bytes)}`;
    const item = group.items[0]!;
    return item.status === 'canceled' ? 'Canceled' : item.provider;
  }
  const running = group.items.filter((i) => i.status === 'downloading').length;
  const waiting = group.items.find((i) => i.status !== 'completed' && i.status !== 'canceled')?.status;
  return [
    `${group.completed} of ${group.items.length} ${group.kind === 'series' ? 'episodes' : 'files'}`,
    running > 0 ? `Downloading ${running}` : waiting,
    formatBytes(group.bytes),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** One download shows its own progress; a season shows how much of it is done. */
function GroupProgress({ group }: { group: LibraryGroup }) {
  const open = group.items.filter((i) => i.status !== 'completed' && i.status !== 'canceled');
  if (open.length === 0) return null;
  if (group.items.length === 1) return <DownloadProgress record={open[0]!} />;
  return <ProgressBar value={overallProgress(group.items)} active={open.some((i) => i.status === 'downloading')} />;
}

export default function DownloadsTab() {
  return <DownloadsScreen back={false} />;
}

/** Also opened from Settings while its tab is hidden. */
export function DownloadsScreen({ back = true }: { back?: boolean }) {
  const colors = useColors();
  const records = useDownloads();
  const groups = groupDownloads(records);
  const used = groups.reduce((sum, g) => sum + g.bytes, 0);
  const [free, setFree] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getFreeSpace().then(setFree);
    }, []),
  );

  // As in CloudStream, holding a title starts selecting titles to delete.
  const [held, setHeld] = useState<string[]>([]);
  const marked = groups.filter((g) => held.includes(g.key));
  const toggle = (key: string) =>
    setHeld((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]));

  const remove = () => {
    const ids = marked.flatMap((g) => g.items.map((i) => i.id));
    Alert.alert('Delete downloads', `Delete ${ids.length} ${ids.length === 1 ? 'file' : 'files'} from this app?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void (async () => {
            const dm = await getDownloadManager();
            for (const id of ids) await dm.delete(id);
            setHeld([]);
          })().catch((err: unknown) => toast(err instanceof Error ? err.message : String(err))),
      },
    ]);
  };

  return (
    <Screen title="Downloads" back={back}>
    <FlatList
      className="flex-1"
      data={groups}
      keyExtractor={(group) => group.key}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      ListHeaderComponent={
        <View className="gap-2">
          <View className="flex-row justify-between rounded-[22px] bg-grouped-card p-4">
            <Text className="font-t3-medium text-sm text-foreground">{`Downloads ${formatBytes(used)}`}</Text>
            <Text className="font-t3-regular text-sm text-foreground-muted">
              {free === null ? '' : `${formatBytes(free)} free`}
            </Text>
          </View>
          {marked.length > 0 ? (
            <View className="flex-row flex-wrap gap-2">
              <Button label={`Delete ${marked.length}`} onPress={remove} />
              <Button label="Select all" variant="secondary" onPress={() => setHeld(groups.map((g) => g.key))} />
              <Button label="Done" variant="plain" onPress={() => setHeld([])} />
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <EmptyState title="No downloads yet" detail="Open a movie or episode and tap its download button." />
      }
      renderItem={({ item }) => {
        const selected = held.includes(item.key);
        return (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() =>
            marked.length > 0 ? toggle(item.key) : router.push({ pathname: '/library', params: { key: item.key } })
          }
          onLongPress={() => toggle(item.key)}
          className={`flex-row items-center gap-3 rounded-2xl border p-3 active:bg-grouped-card ${selected ? 'border-primary bg-grouped-card' : 'border-border'}`}
        >
          <View className="overflow-hidden rounded-lg bg-grouped-card" style={{ width: 56, height: 84 }}>
            {item.posterUrl ? <Image source={{ uri: item.posterUrl }} style={{ width: 56, height: 84 }} /> : null}
          </View>
          <View className="flex-1 gap-1">
            <Text className="font-t3-bold text-base text-foreground" numberOfLines={2}>
              {item.title}
            </Text>
            <Text className="font-t3-regular text-xs text-foreground-muted">{summary(item)}</Text>
            <GroupProgress group={item} />
            {item.items.length === 1 && item.items[0]!.status === 'failed' && item.items[0]!.error ? (
              <Text className="font-t3-regular text-xs text-danger-foreground">
                {downloadErrorText(item.items[0]!.error)}
              </Text>
            ) : null}
          </View>
          {selected ? <CheckIcon size={20} color={colors.primary} /> : <ChevronRightIcon size={20} color={colors.muted} />}
        </Pressable>
        );
      }}
    />
    </Screen>
  );
}
