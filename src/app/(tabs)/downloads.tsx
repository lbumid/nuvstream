import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';

import { ChevronRightIcon } from '@/components/icons';
import { DownloadProgress, ProgressBar } from '@/components/DownloadProgress';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/ui';
import { formatBytes, groupDownloads, type LibraryGroup } from '@/features/downloads/library';
import { getFreeSpace } from '@/features/downloads/platform';
import { overallProgress } from '@/features/downloads/progress';
import { useDownloads } from '@/features/downloads/useDownloads';
import { useColors } from '@/theme';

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

  return (
    <Screen title="Downloads" back={back}>
    <FlatList
      className="flex-1"
      data={groups}
      keyExtractor={(group) => group.key}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      ListHeaderComponent={
        <View className="flex-row justify-between rounded-[22px] bg-grouped-card p-4">
          <Text className="font-t3-medium text-sm text-foreground">{`Downloads ${formatBytes(used)}`}</Text>
          <Text className="font-t3-regular text-sm text-foreground-muted">
            {free === null ? '' : `${formatBytes(free)} free`}
          </Text>
        </View>
      }
      ListEmptyComponent={
        <EmptyState title="No downloads yet" detail="Open a movie or episode and tap its download button." />
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/library', params: { key: item.key } })}
          className="flex-row items-center gap-3 rounded-2xl border border-border p-3 active:bg-grouped-card"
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
          </View>
          <ChevronRightIcon size={20} color={colors.muted} />
        </Pressable>
      )}
    />
    </Screen>
  );
}
