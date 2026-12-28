import BottomSheet, { BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import type { ProviderState, StreamSource } from '@/shared/services/sources/types';
import { recordErrorReport, sendBatchToAiAgent } from '@/shared/services/errorReports/platform';

import { toast } from '@/shared/ui/toast';
import { Button, Chip } from '@/shared/ui/controls';
import { useColors } from '@/shared/theme/index';
import type { useSourcePicker } from './use-source-picker';

/** The streams found for a movie or episode, filling in as providers answer. */
export function SourceSheet({ picker }: { picker: ReturnType<typeof useSourcePicker> }) {
  const { sources, providers, searching } = picker;
  const heading = picker.target?.heading;
  const onPlay = (list: StreamSource[], index: number) => void picker.play(list, index);
  const onDownload = picker.download;
  const onClose = picker.close;
  const colors = useColors();
  const [provider, setProvider] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);

  // The player gets all of them, so it can change provider by itself.
  const all = [...sources].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
  const shown = all.filter((s) => provider === null || s.pluginId === provider);
  const found = providers.filter((p) => p.count > 0);
  const failed = providers.filter((p) => p.status === 'failed' || p.status === 'timeout');
  const waiting = providers.filter((p) => p.status === 'searching' || p.status === 'waiting').length;

  // As in CloudStream: say the download started and close the list.
  const download = async (source: StreamSource) => {
    if (addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    try {
      await onDownload(source);
      toast('Download started');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  return (
    <BottomSheet snapPoints={['60%', '92%']} enableDynamicSizing={false} enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 10 }}>
        <Text className="text-lg font-t3-bold text-foreground">{heading}</Text>
        <View className="flex-row items-center gap-2">
          {searching ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          <Text className="font-t3-regular text-sm text-foreground-muted">
            {searching
              ? `${sources.length} sources · ${waiting} providers still searching`
              : `${sources.length} sources from ${found.length} of ${providers.length} providers`}
          </Text>
        </View>

        {found.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label="All" selected={provider === null} onPress={() => setProvider(null)} />
            {found.map((p) => (
              <Chip
                key={p.pluginId}
                label={`${p.provider} (${p.count})`}
                selected={provider === p.pluginId}
                onPress={() => setProvider(p.pluginId)}
              />
            ))}
          </ScrollView>
        ) : null}

        {shown.map((source) => (
          <View key={`${source.pluginId}:${source.id}`} className="gap-2 rounded-2xl border border-border p-3">
            <Text className="text-sm font-t3-bold text-foreground">
              {[source.provider, source.quality ? `${source.quality}p` : null, source.type === 'unknown' ? null : source.type.toUpperCase()]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {source.title ? (
              <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
                {source.title}
              </Text>
            ) : null}
            <View className="flex-row gap-2">
              <Button label="Play" onPress={() => onPlay(all, all.indexOf(source))} />
              {source.downloadable && !source.drm ? (
                <Button label="Download" variant="secondary" disabled={adding} onPress={() => void download(source)} />
              ) : null}
            </View>
          </View>
        ))}

        {!searching && sources.length === 0 ? (
          <Text className="font-t3-regular py-4 text-center text-foreground-muted">
            {providers.length === 0
              ? 'No extensions are enabled. Add one in the Extensions tab.'
              : 'No sources found. Try another provider.'}
          </Text>
        ) : null}

        {!searching && failed.length > 0 ? (
          <View className="gap-2 pt-2">
            {failed.map((p) => (
              <Text key={p.pluginId} className="font-t3-regular text-xs text-danger-foreground" numberOfLines={2}>
                {`${p.provider}: ${p.error ?? p.status}`}
              </Text>
            ))}
            <Button
              label="Send Provider Errors to AI Agent"
              variant="secondary"
              onPress={() => {
                const batch = failed.map((p) =>
                  recordErrorReport({
                    category: 'provider_error',
                    error: p.error ?? p.status,
                    context: {
                      screen: 'SourceSheet',
                      operation: 'resolveSources',
                      pluginId: p.pluginId,
                      pluginName: p.provider,
                      mediaTitle: heading,
                    },
                  }),
                );
                void sendBatchToAiAgent(batch, { title: `${heading} — Provider Errors` }).then((res) => {
                  if (res.ok && res.method === 'webhook') toast('Sent to AI agent');
                  else if (!res.ok && res.error !== 'Share dismissed') toast(res.error);
                });
              }}
            />
          </View>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
