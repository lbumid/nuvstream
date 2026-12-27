import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { Alert, Pressable, Text } from 'react-native';

import { percent } from '@/features/downloads/library';
import type { DownloadRecord } from '@/features/downloads/types';
import { useColors } from '@/theme';

type Props = {
  record: DownloadRecord | null;
  onPlay: (record: DownloadRecord) => Promise<void>;
  /** Shown when there is no download yet. */
  onPick?: () => void;
  wide?: boolean;
};

/** The state of one movie's or episode's download, and the next thing to do with it. */
export function DownloadButton({ record, onPlay, onPick, wide }: Props) {
  const colors = useColors();
  if (!record && !onPick) return null;

  const done = record?.status === 'completed';
  const pct = record ? percent(record) : null;
  const icon = !record ? 'download' : done ? 'download-done' : record.status === 'failed' ? 'error-outline' : 'downloading';
  const label = !record
    ? 'Download'
    : done
      ? 'Play download'
      : record.status === 'downloading' && pct !== null
        ? `${pct}%`
        : record.status.charAt(0).toUpperCase() + record.status.slice(1);

  const press = () => {
    if (!record) return onPick?.();
    if (!done) return router.push({ pathname: '/library', params: { key: record.meta?.key ?? record.id } });
    void onPlay(record).catch((err) => Alert.alert('Cannot play', err instanceof Error ? err.message : String(err)));
  };

  return (
    <Pressable
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`items-center justify-center active:opacity-60 ${wide ? 'flex-row gap-2 rounded-full border border-border bg-secondary py-2.5' : 'min-w-12 py-1'}`}
    >
      <MaterialIcons name={icon} size={wide ? 18 : 24} color={done ? colors.primary : colors.muted} />
      {wide || record ? (
        <Text className={`font-t3-medium ${wide ? 'text-sm text-foreground' : 'text-xs text-foreground-muted'}`}>
          {!wide && done ? 'Play' : label}
        </Text>
      ) : null}
    </Pressable>
  );
}
