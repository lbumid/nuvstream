import { Button, Host } from '@expo/ui';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { getDownloadManager, subscribeDownloads } from '@/features/downloads/platform';
import type { DownloadRecord } from '@/features/downloads/types';
import { createPlaybackSession } from '@/features/player/playbackSession';
import { getResumePosition } from '@/features/player/resumeStore';
import { setPendingPlaybackSession } from '@/features/player/sessionBridge';
import { getPluginManager } from '@/features/plugins/platform';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function DownloadsScreen() {
  const [items, setItems] = useState<DownloadRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const dm = await getDownloadManager();
    setItems(dm.list());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => subscribeDownloads(setItems), []);

  const act = async (fn: () => Promise<void>) => {
    setNotice(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const playOffline = async (item: DownloadRecord) => {
    const dm = await getDownloadManager();
    const src = dm.toOfflineStreamSource(item.id);
    if (!src) {
      setNotice('Offline file is missing.');
      return;
    }
    const pm = await getPluginManager();
    const resumeKey = `offline:${item.id}`;
    const pos = getResumePosition(pm.store, resumeKey);
    setPendingPlaybackSession(createPlaybackSession(item.title, resumeKey, [src], 0, pos));
    router.push('/player');
  };

  return (
    <ScrollView className="flex-1 bg-white" contentContainerStyle={{ padding: 16, gap: 12 }}>
      {notice ? (
        <View className="rounded-lg border border-red-200 bg-red-50 p-3">
          <Text className="text-sm text-red-800">{notice}</Text>
        </View>
      ) : null}

      {items.length === 0 ? (
        <View className="items-center py-16">
          <Text className="text-sm font-medium text-slate-700">No downloads yet</Text>
          <Text className="mt-1 text-center text-xs text-slate-500">
            Open any title and tap Download next to a supported source.
          </Text>
        </View>
      ) : (
        items.map((item) => {
          const pct =
            item.totalBytes && item.totalBytes > 0
              ? Math.min(100, Math.round((item.bytesDownloaded / item.totalBytes) * 100))
              : null;
          return (
            <View key={item.id} className="rounded-xl border border-slate-200 p-4">
              <Text className="text-base font-semibold text-slate-900" numberOfLines={1}>
                {item.title}
              </Text>
              <Text className="mt-0.5 text-xs text-slate-600">
                {`${item.provider} · ${item.status.toUpperCase()}${pct !== null ? ` · ${pct}%` : ''} · ${formatBytes(item.bytesDownloaded)}${item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ''}`}
              </Text>
              {item.error ? (
                <Text className="mt-1 text-xs text-red-700">{item.error}</Text>
              ) : null}
              {pct !== null && item.status === 'downloading' ? (
                <View className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <View className="h-full bg-slate-900" style={{ width: `${pct}%` }} />
                </View>
              ) : null}
              <View className="mt-3 flex-row flex-wrap gap-2">
                {item.status === 'completed' ? (
                  <Host matchContents>
                    <Button label="Play offline" onPress={() => void playOffline(item)} />
                  </Host>
                ) : null}
                {item.status === 'downloading' ? (
                  <Host matchContents>
                    <Button
                      label="Pause"
                      variant="outlined"
                      onPress={() => void act(async () => (await getDownloadManager()).pause(item.id))}
                    />
                  </Host>
                ) : null}
                {item.status === 'paused' ? (
                  <Host matchContents>
                    <Button
                      label="Resume"
                      onPress={() => void act(async () => (await getDownloadManager()).resume(item.id))}
                    />
                  </Host>
                ) : null}
                {item.status === 'failed' || item.status === 'canceled' ? (
                  <Host matchContents>
                    <Button
                      label="Retry"
                      variant="outlined"
                      onPress={() => void act(async () => (await getDownloadManager()).retry(item.id))}
                    />
                  </Host>
                ) : null}
                {item.status === 'downloading' || item.status === 'queued' || item.status === 'paused' ? (
                  <Host matchContents>
                    <Button
                      label="Cancel"
                      variant="text"
                      onPress={() => void act(async () => (await getDownloadManager()).cancel(item.id))}
                    />
                  </Host>
                ) : null}
                <Host matchContents>
                  <Button
                    label="Delete"
                    variant="text"
                    onPress={() => void act(async () => (await getDownloadManager()).delete(item.id))}
                  />
                </Host>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
