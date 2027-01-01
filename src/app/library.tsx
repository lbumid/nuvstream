import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/shared/ui/alert-dialog';
import { haptic } from '@/shared/ui/haptics';
import { CircleCheckIcon } from '@/shared/ui/icons';
import { DownloadProgress } from '@/shared/ui/download-progress';
import { Screen } from '@/shared/ui/screen';
import { Button, EmptyState, Notice } from '@/shared/ui/controls';
import { downloadErrorText } from '@/shared/services/downloads/download-error';
import { formatBytes, groupDownloads } from '@/shared/services/downloads/library';
import { getDownloadManager, saveToPhone } from '@/shared/services/downloads/platform';
import { playDownload } from '@/shared/services/downloads/play-download';
import type { DownloadRecord } from '@/shared/services/downloads/types';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

/** The files of one movie or series. Tap to play, pause or resume; long-press to select several. */
export default function LibraryScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { key } = useLocalSearchParams<{ key: string }>();
  const group = groupDownloads(useDownloads()).find((g) => g.key === key);
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const act = async (fn: () => Promise<unknown>) => {
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), tone: 'error' });
    }
  };

  const remove = (ids: string[]) =>
    showAlert('Delete downloads', `Delete ${ids.length} ${ids.length === 1 ? 'file' : 'files'} from this app?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void act(async () => {
            const dm = await getDownloadManager();
            for (const id of ids) await dm.delete(id);
            setSelected([]);
          }),
      },
    ]);

  const save = (record: DownloadRecord) =>
    act(async () => {
      setSaving(record.id);
      try {
        setNotice({ text: `Saved to ${await saveToPhone(record)}`, tone: 'info' });
      } finally {
        setSaving(null);
      }
    });

  const toggle = (id: string) =>
    setSelected((old) => (old.includes(id) ? old.filter((i) => i !== id) : [...old, id]));

  /** As in CloudStream, tapping a download does the obvious thing for its state. */
  const tap = (item: DownloadRecord) =>
    act(async () => {
      if (item.status === 'completed') return playDownload(item);
      const dm = await getDownloadManager();
      return item.status === 'downloading' || item.status === 'queued' ? dm.pause(item.id) : dm.resume(item.id);
    });

  if (!group) {
    return (
      <Screen title="Downloads">
        <EmptyState title="Nothing here" detail="These downloads have been deleted." />
      </Screen>
    );
  }

  let season: number | null | undefined;
  return (
    <Screen title={group.title}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 + insets.bottom }}>
        <Text className="font-t3-regular text-sm text-foreground-muted">
          {`${group.items.length} ${group.items.length === 1 ? 'file' : 'files'} · ${formatBytes(group.bytes)} · Long-press to select`}
        </Text>
        {selected.length > 0 ? (
          <View className="flex-row flex-wrap gap-2">
            <Button label={`Delete ${selected.length}`} onPress={() => remove(selected)} />
            <Button label="Select all" variant="secondary" onPress={() => setSelected(group.items.map((i) => i.id))} />
            <Button label="Done" variant="plain" onPress={() => setSelected([])} />
          </View>
        ) : null}
        {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}

        {group.items.map((item) => {
          const header =
            group.kind === 'series' && item.meta?.season !== season ? (season = item.meta?.season) : undefined;
          const marked = selected.includes(item.id);
          const name =
            group.kind === 'series' && item.meta
              ? [`E${item.meta.episode}`, item.meta.episodeName].filter(Boolean).join(' · ')
              : item.title;
          return (
            <View key={item.id} className="gap-2">
              {header ? <Text className="pt-2 font-t3-bold text-base text-foreground">{`Season ${header}`}</Text> : null}
              <Pressable
                onPress={() => void (selected.length > 0 ? toggle(item.id) : tap(item))}
                onLongPress={() => {
                  haptic();
                  toggle(item.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: marked }}
                className={`gap-2 rounded-2xl border p-3 ${marked ? 'border-primary bg-grouped-card' : 'border-border'}`}
              >
                <View className="flex-row items-center gap-2">
                  <Text className="flex-1 font-t3-bold text-sm text-foreground" numberOfLines={2}>
                    {name}
                  </Text>
                  {marked ? <CircleCheckIcon size={20} color={colors.primary} /> : null}
                </View>
                <Text className="font-t3-regular text-xs text-foreground-muted">
                  {[
                    item.provider,
                    item.status === 'completed' ? formatBytes(item.bytesDownloaded) : item.status === 'canceled' ? 'Canceled' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {item.error ? <Text className="font-t3-regular text-xs text-danger-foreground">{downloadErrorText(item.error)}</Text> : null}
                {item.status !== 'completed' && item.status !== 'canceled' ? <DownloadProgress record={item} /> : null}
                {selected.length === 0 ? (
                  <View className="flex-row flex-wrap gap-2">
                    {item.status === 'completed' ? (
                      <>
                        <Button label="Play" onPress={() => void act(() => playDownload(item))} />
                        <Button
                          label={saving === item.id ? 'Saving…' : 'Save to phone'}
                          variant="secondary"
                          disabled={saving !== null}
                          onPress={() => void save(item)}
                        />
                      </>
                    ) : null}
                    {item.status === 'downloading' || item.status === 'queued' ? (
                      <Button label="Pause" variant="secondary" onPress={() => void act(async () => (await getDownloadManager()).pause(item.id))} />
                    ) : null}
                    {item.status === 'paused' || item.status === 'failed' || item.status === 'canceled' ? (
                      <Button
                        label={item.status === 'paused' ? 'Resume' : 'Retry'}
                        onPress={() => void act(async () => (await getDownloadManager()).resume(item.id))}
                      />
                    ) : null}
                    <Button label="Delete" variant="plain" onPress={() => remove([item.id])} />
                  </View>
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
