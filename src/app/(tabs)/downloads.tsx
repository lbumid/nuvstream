import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Image, Pressable, Text, View } from 'react-native';

import { toast } from '@/components/toast';
import { Button, EmptyState } from '@/components/ui';
import { formatBytes, groupDownloads, type LibraryGroup, percent } from '@/features/downloads/library';
import { getDownloadManager, getFreeSpace } from '@/features/downloads/platform';
import { useDownloads } from '@/features/downloads/useDownloads';
import { useColors } from '@/theme';

function summary(group: LibraryGroup): string {
  const running = group.items.find((i) => i.status === 'downloading');
  const count =
    group.kind === 'series' ? `${group.completed} of ${group.items.length} episodes` : (group.completed ? 'Downloaded' : null);
  const state = running
    ? `Downloading ${percent(running) ?? 0}%`
    : group.unfinished > 0
      ? (group.items.find((i) => i.status !== 'completed')?.status ?? null)
      : null;
  return [count, state, formatBytes(group.bytes)].filter(Boolean).join(' · ');
}

export default function DownloadsScreen() {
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
    <FlatList
      className="flex-1 bg-screen"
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
        const running = item.items.find((i) => i.status === 'downloading');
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
            {running ? (
              <View className="h-1.5 overflow-hidden rounded-full bg-grouped-card">
                <View className="h-full bg-primary" style={{ width: `${percent(running) ?? 0}%` }} />
              </View>
            ) : null}
          </View>
          <MaterialIcons
            name={selected ? 'check-circle' : 'chevron-right'}
            size={22}
            color={selected ? colors.primary : colors.muted}
          />
        </Pressable>
        );
      }}
    />
  );
}
