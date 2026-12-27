import BottomSheet, { BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import type { ProviderState, StreamSource } from '@/features/sources/types';

import { Button, Chip, Notice } from './ui';
import { useColors } from '@/theme';

type Props = {
  heading: string;
  sources: StreamSource[];
  providers: ProviderState[];
  searching: boolean;
  onPlay: (sources: StreamSource[], index: number) => void;
  onDownload: (source: StreamSource) => Promise<void>;
  onClose: () => void;
};

/** The streams found for a movie or episode, filling in as providers answer. */
export function SourceSheet({ heading, sources, providers, searching, onPlay, onDownload, onClose }: Props) {
  const colors = useColors();
  const [provider, setProvider] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);

  const shown = sources
    .filter((s) => provider === null || s.pluginId === provider)
    .sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
  const found = providers.filter((p) => p.count > 0);
  const failed = providers.filter((p) => p.status === 'failed' || p.status === 'timeout');
  const waiting = providers.filter((p) => p.status === 'searching' || p.status === 'waiting').length;

  const download = async (source: StreamSource) => {
    try {
      await onDownload(source);
      setNotice({ text: 'Added to Downloads.', tone: 'info' });
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), tone: 'error' });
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
        {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}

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

        {shown.map((source, index) => (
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
              <Button label="Play" onPress={() => onPlay(shown, index)} />
              {source.downloadable && !source.drm ? (
                <Button label="Download" variant="secondary" onPress={() => void download(source)} />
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
          <View className="gap-1 pt-2">
            {failed.map((p) => (
              <Text key={p.pluginId} className="font-t3-regular text-xs text-danger-foreground" numberOfLines={2}>
                {`${p.provider}: ${p.error ?? p.status}`}
              </Text>
            ))}
          </View>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
