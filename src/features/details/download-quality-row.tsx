import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import { buildDownloadQualityOptions, type DownloadQualityOption } from '@/shared/services/downloads/quality-options';
import type { DownloadRecord } from '@/shared/services/downloads/types';
import type { SourceCacheSnapshot } from '@/shared/services/sources/source-cache';
import { useColors } from '@/shared/theme/index';
import { DownloadIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';
import { Pressable } from '@/shared/ui/pressable';

import { DownloadButton } from './download-button';
import type { PlayTarget } from './use-source-picker';

type Props = {
  target: PlayTarget;
  /** Label shown beside the icon when not downloaded yet (e.g. "Download" or "Download S1 E1"). */
  label?: string;
  record: DownloadRecord | null;
  onPlayDownload: (record: DownloadRecord) => Promise<void>;
  sourcesState: SourceCacheSnapshot | null;
  onRetry: () => void;
};

/**
 * Shown directly after the Play row on details pages.
 * Offers one-tap download pills grouped by quality from prefetched/cached providers,
 * or tracks the existing download once one is queued.
 */
export function DownloadQualityRow({
  target,
  label = 'Download',
  record,
  onPlayDownload,
  sourcesState,
  onRetry,
}: Props) {
  const colors = useColors();
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const addingRef = useRef(false);

  if (record) {
    return (
      <View className="mt-3 w-full max-w-[420px] self-center px-4">
        <DownloadButton wide record={record} onPlay={onPlayDownload} />
      </View>
    );
  }

  const fetching = !sourcesState || sourcesState.status === 'idle' || sourcesState.status === 'fetching';
  const options = sourcesState ? buildDownloadQualityOptions(sourcesState.sources, sourcesState.latencies) : [];

  const startDownload = async (option: DownloadQualityOption) => {
    if (addingRef.current) return;
    addingRef.current = true;
    setAddingKey(option.key);
    try {
      const manager = await getDownloadManager();
      await requestDownloadNotifications();
      await manager.enqueue(target.heading, option.source, target.ref, target.meta);
      toast(`Download started (${option.label})`);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    } finally {
      addingRef.current = false;
      setAddingKey(null);
    }
  };

  if (options.length === 0) {
    return (
      <View className="mt-3 w-full max-w-[420px] self-center px-4">
        {fetching ? (
          <View className="flex-row items-center justify-center gap-2 rounded-full border border-border bg-secondary py-2.5 px-4">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text className="font-t3-medium text-sm text-foreground-muted">Finding download qualities…</Text>
          </View>
        ) : (
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry finding downloads"
            className="flex-row items-center justify-center gap-2 rounded-full border border-border bg-secondary py-2.5 px-4 active:opacity-70"
          >
            <DownloadIcon size={16} color={colors.muted} />
            <Text className="font-t3-medium text-sm text-foreground-muted">No downloads available · Tap to retry</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View className="mt-3 w-full max-w-[420px] gap-2 self-center px-4">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <DownloadIcon size={16} color={colors.foreground} />
          <Text className="font-t3-medium text-sm text-foreground">{label}</Text>
        </View>
        {fetching ? (
          <View className="flex-row items-center gap-1.5">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text className="font-t3-regular text-xs text-foreground-muted">Checking more…</Text>
          </View>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {options.map((option) => {
          const busy = addingKey === option.key;
          return (
            <Pressable
              key={option.key}
              disabled={addingKey !== null}
              onPress={() => void startDownload(option)}
              accessibilityRole="button"
              accessibilityLabel={`Download ${option.label}${option.detail ? `, ${option.detail}` : ''}`}
              className={`min-w-[74px] flex-row items-center justify-center gap-1.5 rounded-full border border-border bg-grouped-card px-4 py-2 active:opacity-75 ${
                addingKey !== null && !busy ? 'opacity-50' : ''
              }`}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <View className="items-center">
                  <Text className="font-t3-bold text-xs text-foreground">{option.label}</Text>
                  {option.detail ? (
                    <Text className="font-t3-regular text-[10px] text-foreground-muted">{option.detail}</Text>
                  ) : null}
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
