import { BottomSheet, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import type { StreamSource } from '@/shared/services/sources/types';
import { recordErrorReport, sendBatchToAiAgent } from '@/shared/services/errorReports/platform';
import { useColors } from '@/shared/theme/index';
import { Button, Chip } from '@/shared/ui/controls';
import { PlayIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';
import { Pressable } from '@/shared/ui/pressable';

import type { useSourcePicker } from './use-source-picker';

const TYPE_LABEL: Record<StreamSource['type'], string | null> = {
  file: 'FILE',
  hls: 'HLS',
  dash: 'DASH',
  torrent: 'TORRENT',
  unknown: null,
};

/** 2160 reads as 4K, and other heights as the usual "1080p". */
const qualityLabel = (quality?: number) => (!quality ? null : quality >= 2160 ? '4K' : `${quality}p`);

function sizeLabel(bytes?: number) {
  if (!bytes) return null;
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

function Tag({ label, accent }: { label: string; accent?: boolean }) {
  return (
    <View className={`rounded-md px-2 py-0.5 ${accent ? 'bg-primary' : 'bg-input'}`}>
      <Text className={`font-t3-bold text-[10px] tracking-wide ${accent ? 'text-primary-foreground' : 'text-foreground-muted'}`}>
        {label}
      </Text>
    </View>
  );
}

/** The streams found for a movie or episode, filling in as providers answer. */
export function SourceSheet({ picker }: { picker: ReturnType<typeof useSourcePicker> }) {
  const { sources, providers, searching } = picker;
  const heading = picker.target?.heading;
  const onPlay = (list: StreamSource[], index: number) => void picker.play(list, index);
  const onDownload = picker.download;
  const onClose = picker.close;
  const colors = useColors();
  const [provider, setProvider] = useState<string | null>(null);
  const [chosen, setChosen] = useState<StreamSource | null>(null);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);

  // The player gets all of them, so it can change provider by itself.
  const all = [...sources].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
  const shown = all.filter((s) => provider === null || (s.providerId ?? s.pluginId) === provider);
  const found = providers.filter((p) => p.count > 0);
  const failed = providers.filter((p) => p.status === 'failed' || p.status === 'timeout');
  const waiting = providers.filter((p) => p.status === 'searching' || p.status === 'waiting').length;
  const canDownload = (source: StreamSource) => source.downloadable && !source.drm;

  // As in CloudStream: say the download started and close the list.
  const download = async (source: StreamSource) => {
    if (addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    try {
      await onDownload(source);
      toast('Download started');
      setChosen(null);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  const play = (source: StreamSource) => {
    setChosen(null);
    onPlay(all, all.indexOf(source));
  };

  return (
    <>
      <BottomSheet
        snapPoints={['60%', '92%']}
        enableDynamicSizing={false}
        enablePanDownToClose
        onClose={onClose}
        backgroundStyle={{ backgroundColor: colors.card }}
      >
        <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12 }}>
          <Text className="font-t3-bold text-lg text-foreground">{heading}</Text>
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
                  key={p.providerId}
                  label={`${p.provider} (${p.count})`}
                  selected={provider === p.providerId}
                  onPress={() => setProvider(p.providerId)}
                />
              ))}
            </ScrollView>
          ) : null}

          {shown.map((source) => {
            const quality = qualityLabel(source.quality);
            const size = sizeLabel(source.sizeBytes);
            const type = TYPE_LABEL[source.type];
            return (
              <Pressable
                key={`${source.pluginId}:${source.id}`}
                onPress={() => setChosen(source)}
                accessibilityRole="button"
                accessibilityLabel={`${source.provider} ${quality ?? ''}`}
                className="gap-2.5 rounded-2xl border border-border bg-grouped-card p-3.5 active:opacity-80"
              >
                <View className="flex-row flex-wrap items-center gap-2">
                  <View className="rounded-md bg-primary px-2 py-0.5">
                    <Text className="font-t3-bold text-[11px] text-primary-foreground">{source.provider}</Text>
                  </View>
                  {quality ? <Text className="font-t3-bold text-sm text-primary-text">{quality}</Text> : null}
                </View>
                {type || source.drm || size ? (
                  <View className="flex-row flex-wrap items-center gap-1.5">
                    {type ? <Tag label={type} /> : null}
                    {source.drm ? <Tag label="DRM" /> : null}
                    {size ? <Tag label={size} /> : null}
                  </View>
                ) : null}
                {source.title ? (
                  <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={1}>
                    {source.title}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}

          {!searching && sources.length === 0 ? (
            <Text className="font-t3-regular py-4 text-center text-foreground-muted">
              {providers.length === 0
                ? 'No extensions or add-ons are enabled. Add one in the Extensions tab.'
                : 'No sources found. Try another provider.'}
            </Text>
          ) : null}

          {!searching && failed.length > 0 ? (
            <View className="gap-2 pt-2">
              {failed.map((p) => (
                <Text key={p.providerId} className="font-t3-regular text-xs text-danger-foreground" numberOfLines={2}>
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

      {chosen ? (
        <BottomSheet
          snapPoints={['40%']}
          enableDynamicSizing={false}
          enablePanDownToClose
          onClose={() => setChosen(null)}
          backgroundStyle={{ backgroundColor: colors.card }}
        >
          <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 6 }}>
            <Text className="font-t3-bold text-lg text-foreground">
              {[chosen.provider, qualityLabel(chosen.quality)].filter(Boolean).join(' · ')}
            </Text>
            {chosen.title ? (
              <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
                {[chosen.title, sizeLabel(chosen.sizeBytes)].filter(Boolean).join(' · ')}
              </Text>
            ) : null}

            <Pressable
              onPress={() => play(chosen)}
              accessibilityRole="button"
              className="flex-row items-center justify-between py-4 active:opacity-70"
            >
              <View className="flex-row items-center gap-3">
                <PlayIcon size={18} color={colors.foreground} />
                <Text className="font-t3-bold text-base text-foreground">Play</Text>
              </View>
              <Text className="font-t3-regular text-sm text-foreground-muted">Built-in player</Text>
            </Pressable>

            {canDownload(chosen) ? (
              <Pressable
                onPress={() => void download(chosen)}
                disabled={adding}
                accessibilityRole="button"
                className="flex-row items-center justify-between py-4 active:opacity-70"
              >
                <Text className="font-t3-bold text-base text-foreground">Download</Text>
                <Text className="font-t3-regular text-sm text-foreground-muted">Saves for offline</Text>
              </Pressable>
            ) : null}
          </BottomSheetScrollView>
        </BottomSheet>
      ) : null}
    </>
  );
}
