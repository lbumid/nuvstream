import BottomSheet, { BottomSheetView } from '@expo/ui/community/bottom-sheet';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { youtubeWatchUrl } from '@/shared/services/youtube/resolver.service';
import { TrailerPlayer } from '@/shared/services/youtube/trailer-player';
import type { TrailerPlayback } from '@/shared/services/youtube/use-trailer-playback';
import { useColors } from '@/shared/theme/index';
import { PlayIcon, XIcon } from '@/shared/ui/icons';
import { Skeleton } from '@/shared/ui/skeleton/skeleton';

export type TrailerItem = { id: string; key: string; name: string; type?: string };

/** Nuvio-style horizontal row of 16:9 trailer thumbnail cards; tapping one opens the popup player. */
export function DetailsTrailerSection({
  trailers,
  onSelect,
}: {
  trailers: TrailerItem[];
  onSelect: (trailer: TrailerItem) => void;
}) {
  if (trailers.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
    >
      {trailers.map((t) => (
        <Pressable
          key={t.id}
          onPress={() => onSelect(t)}
          accessibilityRole="button"
          accessibilityLabel={`Play ${t.name}`}
          style={{ width: 210 }}
          className="active:opacity-80"
        >
          <View className="aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-[14px] border border-border bg-grouped-card">
            <Image
              source={`https://img.youtube.com/vi/${t.key}/hqdefault.jpg`}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
              transition={200}
            />
            <View className="absolute inset-0 items-center justify-center bg-black/25">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-black/65">
                <PlayIcon size={18} color="#ffffff" fill="#ffffff" />
              </View>
            </View>
          </View>
          <Text numberOfLines={2} className="mt-2 font-t3-medium text-[13px] text-foreground">
            {t.name}
          </Text>
          {t.type ? (
            <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-xs text-foreground-muted">
              {t.type}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Nuvio-style modal bottom sheet trailer player opened from the Trailer button or trailer cards. */
export function TrailerPopupSheet({
  trailer,
  contentTitle,
  playback,
  onClose,
}: {
  trailer: TrailerItem;
  contentTitle: string;
  playback: TrailerPlayback;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <BottomSheet
      enableDynamicSizing
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetView style={{ padding: 16, paddingBottom: 36, gap: 14 }}>
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="font-t3-bold text-lg text-foreground" numberOfLines={1}>
              {trailer.type || 'Trailer'}
            </Text>
            <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={1}>
              {[trailer.name, contentTitle].filter(Boolean).join(' • ')}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close trailer"
            hitSlop={8}
            className="h-9 w-9 items-center justify-center rounded-full active:bg-grouped-card"
          >
            <XIcon size={20} color={colors.foreground} />
          </Pressable>
        </View>

        <View className="aspect-[16/9] w-full overflow-hidden rounded-2xl bg-black">
          {playback.status === 'ready' && playback.stream ? (
            <TrailerPlayer
              stream={playback.stream}
              muted={false}
              autoPlay
              controls="compact"
              contentFit="cover"
              onPlayerError={playback.notifyPlayerError}
            />
          ) : playback.status === 'failed' ? (
            <View className="flex-1 items-center justify-center gap-3 px-4">
              <Text className="text-center font-t3-regular text-sm text-white">{"Couldn't load this trailer."}</Text>
              <View className="flex-row gap-2">
                <Pressable
                  onPress={() => void WebBrowser.openBrowserAsync(youtubeWatchUrl(trailer.key))}
                  className="rounded-full bg-primary px-4 py-2 active:opacity-80"
                >
                  <Text className="font-t3-bold text-sm text-primary-foreground">Play on YouTube</Text>
                </Pressable>
                <Pressable onPress={playback.retry} className="rounded-full bg-white/15 px-4 py-2 active:opacity-80">
                  <Text className="font-t3-bold text-sm text-white">Retry</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Skeleton width="100%" height="100%" className="rounded-none" />
          )}
        </View>
      </BottomSheetView>
    </BottomSheet>
  );
}
