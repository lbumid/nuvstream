import { BottomSheet, BottomSheetView } from '@expo/ui/community/bottom-sheet';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { youtubeWatchUrl } from '@/shared/services/youtube/resolver.service';
import { TrailerPlayer } from '@/shared/services/youtube/trailer-player';
import type { TrailerPlayback } from '@/shared/services/youtube/use-trailer-playback';
import { useColors } from '@/shared/theme/index';
import { CheckIcon, ChevronDownIcon, PlayIcon, XIcon } from '@/shared/ui/icons';
import { Skeleton } from '@/shared/ui/skeleton/skeleton';
import { Pressable } from '@/shared/ui/pressable';

export type TrailerItem = {
  id: string;
  key: string;
  name: string;
  type?: string;
  publishedAt?: string;
};

const TYPE_ORDER = ['Trailer', 'Teaser', 'Behind the Scenes', 'Clip', 'Featurette', 'Bloopers', 'Opening Credits'];

function orderVideoTypes(types: string[]): string[] {
  return [...types].sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a);
    const ib = TYPE_ORDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });
}

function yearFromIso(value?: string): string | null {
  const year = value?.slice(0, 4);
  return year && /^\d{4}$/.test(year) ? year : null;
}

/** Trailers section with variant dropdown (Trailer, Behind the Scenes, Clip, Featurette, etc.) and 16:9 cards. */
export function DetailsTrailerSection({
  trailers,
  onSelect,
}: {
  trailers: TrailerItem[];
  onSelect: (trailer: TrailerItem) => void;
}) {
  const colors = useColors();
  const [pickerOpen, setPickerOpen] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, TrailerItem[]>();
    for (const item of trailers) {
      const label = item.type?.trim() || 'Trailer';
      const list = map.get(label) ?? [];
      list.push(item);
      map.set(label, list);
    }
    return orderVideoTypes([...map.keys()]).map((type) => ({ type, items: map.get(type)! }));
  }, [trailers]);

  const [pickedType, setPickedType] = useState<string | null>(null);
  const activeGroup = groups.find((g) => g.type === pickedType) ?? groups[0];
  if (!activeGroup) return null;

  return (
    <View className="mt-7">
      <View className="mb-3 flex-row items-center justify-between px-4">
        <View className="flex-row items-center">
          <View className="mr-2.5 h-5 w-1 rounded-full bg-primary" />
          <Text className="font-t3-bold text-lg text-foreground">Trailers</Text>
        </View>
        {groups.length > 1 ? (
          <Pressable
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Filter videos, currently ${activeGroup.type}`}
            className="flex-row items-center gap-1 rounded-full border border-border bg-grouped-card px-3 py-1 active:opacity-75"
          >
            <Text className="font-t3-medium text-xs text-foreground">{activeGroup.type}</Text>
            <ChevronDownIcon size={14} color={colors.muted} />
          </Pressable>
        ) : (
          <Text className="font-t3-medium text-xs text-foreground-muted">{activeGroup.type}</Text>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
      >
        {activeGroup.items.map((t) => {
          const year = yearFromIso(t.publishedAt);
          return (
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
              {year ? (
                <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-xs text-foreground-muted">
                  {year}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {pickerOpen ? (
        <VideoTypeSheet
          selected={activeGroup.type}
          options={groups.map((g) => ({ value: g.type, count: g.items.length }))}
          onSelect={(type) => {
            setPickedType(type);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
    </View>
  );
}

/** Bottom sheet to choose which kind of video the trailers row shows. */
function VideoTypeSheet({
  selected,
  options,
  onSelect,
  onClose,
}: {
  selected: string;
  options: { value: string; count: number }[];
  onSelect: (type: string) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const renderBackdrop = useCallback(
    () => (
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close video types"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}
      />
    ),
    [onClose],
  );
  return (
    <BottomSheet
      enableDynamicSizing
      enablePanDownToClose
      onClose={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetView style={{ padding: 16, paddingBottom: 36, gap: 4 }}>
        <Text className="mb-2 font-t3-bold text-lg text-foreground">Video type</Text>
        {options.map((option) => {
          const active = option.value === selected;
          return (
            <Pressable
              key={option.value}
              onPress={() => onSelect(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              className="flex-row items-center justify-between rounded-xl px-3 py-3 active:bg-grouped-card"
            >
              <Text className={`font-t3-medium text-base ${active ? 'text-primary-text' : 'text-foreground'}`}>
                {`${option.value} (${option.count})`}
              </Text>
              {active ? <CheckIcon size={18} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </BottomSheetView>
    </BottomSheet>
  );
}

/** Modal bottom sheet trailer player opened from the Trailer button or trailer cards. */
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
  const renderBackdrop = useCallback(
    () => (
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close trailer"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}
      />
    ),
    [onClose],
  );
  return (
    <BottomSheet
      enableDynamicSizing
      enablePanDownToClose
      onClose={onClose}
      backdropComponent={renderBackdrop}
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
              key={`${trailer.id}:${playback.stream.url}`}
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
