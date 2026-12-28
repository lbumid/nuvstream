import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';

import { EmptyState } from '@/shared/ui/controls';
import { formatBytes, groupDownloads, type LibraryGroup, percent } from '@/shared/services/downloads/library';
import { getFreeSpace } from '@/shared/services/downloads/platform';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { useColors } from '@/shared/ui/theme';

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

  return (
    <FlatList
      className="flex-1 bg-screen"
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
          </View>
          <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
        </Pressable>
      )}
    />
  );
}
