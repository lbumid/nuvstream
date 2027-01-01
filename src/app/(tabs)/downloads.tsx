import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Image, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/shared/ui/alert-dialog';
import { haptic } from '@/shared/ui/haptics';
import { CheckIcon, ChevronRightIcon } from '@/shared/ui/icons';
import { DownloadProgress, ProgressBar } from '@/shared/ui/download-progress';
import { useNavBarInset, useNavBarScroll } from '@/shared/ui/nav-bar-state';
import { Screen } from '@/shared/ui/screen';
import { toast } from '@/shared/ui/toast';
import { Button, EmptyState } from '@/shared/ui/controls';
import { downloadErrorText } from '@/shared/services/downloads/download-error';
import { formatBytes, groupDownloads, type LibraryGroup } from '@/shared/services/downloads/library';
import { getDownloadManager, getStorageStats } from '@/shared/services/downloads/platform';
import { overallProgress } from '@/shared/services/downloads/progress';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

const APP_STORAGE_COLOR = '#00b894';
const FREE_STORAGE_COLOR = '#71717a';

function StorageStatsCard({ appBytes, storage }: { appBytes: number; storage: { total: number; free: number } | null }) {
  const colors = useColors();
  if (!storage) {
    return (
      <View className="gap-2.5 rounded-[22px] bg-grouped-card p-4">
        <Text className="font-t3-medium text-sm text-foreground">Internal Storage</Text>
        <Text className="font-t3-regular text-xs text-foreground-muted">{`App • ${formatBytes(appBytes)}`}</Text>
      </View>
    );
  }

  const clampedApp = Math.min(appBytes, Math.max(0, storage.total - storage.free));
  const otherUsed = Math.max(0, storage.total - storage.free - clampedApp);
  const legend = [
    { label: 'Used', color: colors.foreground, value: otherUsed },
    { label: 'App', color: APP_STORAGE_COLOR, value: clampedApp },
    { label: 'Free', color: FREE_STORAGE_COLOR, value: storage.free },
  ];

  return (
    <View
      className="gap-3 rounded-[22px] border border-border bg-grouped-card p-4"
      accessibilityLabel={`Internal storage: Used ${formatBytes(otherUsed)}, App ${formatBytes(clampedApp)}, Free ${formatBytes(storage.free)}`}
    >
      <Text className="font-t3-medium text-base text-foreground">Internal Storage</Text>
      <View className="h-3.5 w-full flex-row overflow-hidden rounded-[6px] bg-border">
        {otherUsed > 0 ? <View style={{ flex: otherUsed, backgroundColor: colors.foreground }} /> : null}
        {clampedApp > 0 ? (
          <View style={{ flex: clampedApp, minWidth: 4, backgroundColor: APP_STORAGE_COLOR }} />
        ) : null}
        {storage.free > 0 ? <View style={{ flex: storage.free, backgroundColor: FREE_STORAGE_COLOR }} /> : null}
      </View>
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5">
        {legend.map((entry) => (
          <View key={entry.label} className="flex-row items-center gap-1.5">
            <View className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: entry.color }} />
            <Text className="font-t3-regular text-xs text-foreground-muted">
              {`${entry.label} • ${formatBytes(entry.value)}`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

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
export function DownloadsScreen({ back = true, embedded = false }: { back?: boolean; embedded?: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navInset = useNavBarInset();
  const navScroll = useNavBarScroll();
  const records = useDownloads();
  const groups = groupDownloads(records);
  const used = groups.reduce((sum, g) => sum + g.bytes, 0);
  const [storage, setStorage] = useState<{ total: number; free: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getStorageStats().then(setStorage);
    }, []),
  );

  // As in CloudStream, holding a title starts selecting titles to delete.
  const [held, setHeld] = useState<string[]>([]);
  const marked = groups.filter((g) => held.includes(g.key));
  const toggle = (key: string) =>
    setHeld((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]));

  const remove = () => {
    const ids = marked.flatMap((g) => g.items.map((i) => i.id));
    showAlert('Delete downloads', `Delete ${ids.length} ${ids.length === 1 ? 'file' : 'files'} from this app?`, [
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
    <Screen title="Downloads" back={back} embedded={embedded}>
    <FlatList
      className="flex-1"
      onScroll={navScroll}
      data={groups}
      keyExtractor={(group) => group.key}
      // The tab bar already covers the system bar on the tab itself.
      contentContainerStyle={{ padding: 16, paddingBottom: 16 + (back ? insets.bottom : navInset), gap: 10 }}
      ListHeaderComponent={
        <View className="gap-2">
          <StorageStatsCard appBytes={used} storage={storage} />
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
          onLongPress={() => {
                  haptic();
                  toggle(item.key);
                }}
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
