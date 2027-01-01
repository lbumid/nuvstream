import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { useAppTheme, useColors } from '@/shared/theme/index';
import { type DialogOption, OptionPickerDialog } from '@/shared/ui/dialogs';
import { haptic } from '@/shared/ui/haptics';
import { CheckIcon, CircleCheckIcon, DownloadIcon, XIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';
import { Pressable } from '@/shared/ui/pressable';

export type ArtworkTab = 'backdrops' | 'posters';
type DownloadResolution = 'original' | 'w1280' | 'w780' | 'w500' | 'w342';

type Artwork = { file_path: string };

type Props = {
  visible: boolean;
  tab: ArtworkTab;
  onTabChange: (tab: ArtworkTab) => void;
  onClose: () => void;
  backdrops: Artwork[];
  posters: Artwork[];
};

const artDir = new Directory(Paths.document, 'artworks');
const THUMB_GAP = 8;

const BACKDROP_RESOLUTIONS: DialogOption<DownloadResolution>[] = [
  { value: 'original', label: 'Original (highest)' },
  { value: 'w1280', label: 'High (1280w)' },
  { value: 'w780', label: 'Medium (780w)' },
  { value: 'w500', label: 'Compact (500w)' },
];

const POSTER_RESOLUTIONS: DialogOption<DownloadResolution>[] = [
  { value: 'original', label: 'Original (highest)' },
  { value: 'w780', label: 'High (780w)' },
  { value: 'w500', label: 'Medium (500w)' },
  { value: 'w342', label: 'Compact (342w)' },
];

const RESOLUTION_SHORT: Record<DownloadResolution, string> = {
  original: 'Original',
  w1280: '1280w',
  w780: '780w',
  w500: '500w',
  w342: '342w',
};

/** Saves one artwork at the chosen TMDB resolution into the app's artworks folder. */
async function saveArtwork(tab: ArtworkTab, art: Artwork, resolution: DownloadResolution): Promise<void> {
  if (!art.file_path) return;
  const url = `https://image.tmdb.org/t/p/${resolution}${art.file_path}`;
  artDir.create({ intermediates: true, idempotent: true });
  const target = new File(artDir, `${tab}-${resolution}-${art.file_path.replace(/^\//, '')}`);
  await File.downloadFileAsync(url, target, { idempotent: true });
}

/** Full-screen artwork carousel modal with top Backdrops/Posters tabs, long-press multi-select, resolution picker, and bottom quick-access thumbnail strip. */
export function DetailsArtworksModal(props: Props) {
  if (!props.visible) return null;
  return <ArtworksViewerModal {...props} />;
}

function ArtworksViewerModal({ tab, onTabChange, onClose, backdrops, posters }: Props) {
  const colors = useColors();
  const { appearance, accent } = useAppTheme();
  const isWhiteOnLight = appearance === 'light' && accent.toUpperCase() === '#FFFFFF';
  const activeAccent = isWhiteOnLight ? '#FFFFFF' : colors.primary;
  const activeText = isWhiteOnLight ? '#071014' : colors.primaryForeground;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [resolution, setResolution] = useState<DownloadResolution>('original');
  const [pickingResolution, setPickingResolution] = useState(false);
  const [saving, setSaving] = useState(false);

  const mainListRef = useRef<FlatList<Artwork>>(null);
  const thumbListRef = useRef<FlatList<Artwork>>(null);

  const wide = tab === 'backdrops';
  const items = wide ? backdrops : posters;
  const resolutionOptions = wide ? BACKDROP_RESOLUTIONS : POSTER_RESOLUTIONS;
  const effectiveResolution = resolutionOptions.some((o) => o.value === resolution) ? resolution : 'original';
  const thumbWidth = wide ? 88 : 50;
  const thumbHeight = wide ? 50 : 74;
  const safeIndex = items.length > 0 ? Math.min(index, items.length - 1) : 0;
  const current = items[safeIndex] ?? null;
  const allSelected = items.length > 0 && selected.size === items.length;
  const downloadCount = selected.size > 0 ? selected.size : current ? 1 : 0;

  const tabs: { key: ArtworkTab; label: string }[] = [
    { key: 'backdrops', label: `Backdrops (${backdrops.length})` },
    { key: 'posters', label: `Posters (${posters.length})` },
  ];

  // Keep the active thumbnail centered in the bottom strip as the user swipes the main carousel.
  useEffect(() => {
    if (items.length === 0) return;
    try {
      thumbListRef.current?.scrollToIndex({ index: safeIndex, animated: true, viewPosition: 0.5 });
    } catch {
      // Initial layout may not have measured yet.
    }
  }, [safeIndex, items.length, tab]);

  const switchTab = (next: ArtworkTab) => {
    if (next === tab) return;
    setIndex(0);
    setSelected(new Set());
    onTabChange(next);
  };

  const toggleSelect = (path: string) => {
    haptic();
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (items.length === 0) return;
    setSelected(allSelected ? new Set() : new Set(items.map((a) => a.file_path)));
  };

  const jumpTo = (nextIndex: number) => {
    if (nextIndex === safeIndex) return;
    setIndex(nextIndex);
    mainListRef.current?.scrollToIndex({ index: nextIndex, animated: true });
  };

  const download = async () => {
    const targets = selected.size > 0 ? items.filter((a) => selected.has(a.file_path)) : current ? [current] : [];
    if (targets.length === 0 || saving) return;
    setSaving(true);
    let failed = 0;
    for (const art of targets) {
      try {
        await saveArtwork(tab, art, effectiveResolution);
      } catch {
        failed += 1;
      }
    }
    setSaving(false);
    const label = RESOLUTION_SHORT[effectiveResolution];
    toast(
      failed
        ? `Saved ${targets.length - failed}, ${failed} failed`
        : targets.length === 1
          ? `Image saved (${label})`
          : `Saved ${targets.length} images (${label})`,
    );
    if (selected.size > 0) setSelected(new Set());
  };

  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View className="flex-1 bg-black">
        {items.length === 0 ? (
          <View className="flex-1 items-center justify-center px-6">
            <Text className="text-center font-t3-regular text-sm text-white/70">No images yet.</Text>
          </View>
        ) : (
          <FlatList
            key={`main-${tab}`}
            ref={mainListRef}
            data={items}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item) => item.file_path}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => {
              const next = Math.round(e.nativeEvent.contentOffset.x / width);
              setIndex(Math.max(0, Math.min(next, items.length - 1)));
            }}
            onScrollToIndexFailed={({ index: target }) => {
              mainListRef.current?.scrollToOffset({ offset: width * target, animated: false });
            }}
            renderItem={({ item }) => {
              const isMarked = selected.has(item.file_path);
              return (
                <Pressable
                  onLongPress={() => toggleSelect(item.file_path)}
                  delayLongPress={300}
                  accessibilityHint="Long press to mark or unmark this image"
                  style={{ width, height }}
                  className="items-center justify-center"
                >
                  <Image
                    source={tmdbImageUrl(item.file_path, wide ? 'w1280' : 'w780')}
                    style={{ width: '100%', height: '100%', opacity: isMarked ? 0.8 : 1 }}
                    contentFit="contain"
                    transition={150}
                  />
                  {isMarked ? (
                    <View
                      className="absolute right-5 h-8 w-8 items-center justify-center rounded-full"
                      style={{ top: insets.top + 108, backgroundColor: activeAccent }}
                    >
                      <CheckIcon size={18} color={activeText} strokeWidth={2.5} />
                    </View>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}

        {/* Top controls: close, counter, download (selected or current), and Backdrops / Posters tabs. */}
        <View
          pointerEvents="box-none"
          className="absolute left-0 right-0 gap-3 px-4"
          style={{ top: insets.top + 8 }}
        >
          <View className="flex-row items-center justify-between gap-2">
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close gallery"
              className="h-10 w-10 items-center justify-center rounded-full bg-black/60 active:opacity-80"
            >
              <XIcon size={20} color="#ffffff" />
            </Pressable>
            <Text className="font-t3-bold text-sm text-white">
              {selected.size > 0
                ? `${selected.size} selected`
                : items.length > 0
                  ? `${safeIndex + 1} / ${items.length}`
                  : '0 / 0'}
            </Text>
            <Pressable
              onPress={() => void download()}
              disabled={downloadCount === 0 || saving}
              accessibilityRole="button"
              accessibilityLabel={
                selected.size > 0 ? `Download ${selected.size} selected images` : 'Download current image'
              }
              accessibilityState={{ disabled: downloadCount === 0 || saving }}
              className={`h-10 min-w-10 flex-row items-center justify-center gap-1.5 rounded-full px-3 active:opacity-80 ${
                downloadCount === 0 || saving ? 'opacity-40' : ''
              }`}
              style={{ backgroundColor: selected.size > 0 ? activeAccent : 'rgba(0,0,0,0.6)' }}
            >
              <DownloadIcon size={17} color={selected.size > 0 ? activeText : '#ffffff'} />
              {selected.size > 0 ? (
                <Text className="font-t3-bold text-xs" style={{ color: activeText }}>
                  {saving ? '…' : selected.size}
                </Text>
              ) : null}
            </Pressable>
          </View>

          <View className="flex-row items-center self-center rounded-full bg-black/65 p-1">
            {tabs.map((entry) => {
              const active = entry.key === tab;
              return (
                <Pressable
                  key={entry.key}
                  onPress={() => switchTab(entry.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  className="rounded-full px-4 py-1.5"
                  style={active ? { backgroundColor: activeAccent } : undefined}
                >
                  <Text
                    className={`font-t3-bold text-xs ${active ? '' : 'text-white/80'}`}
                    style={active ? { color: activeText } : undefined}
                  >
                    {entry.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Bottom quick-access controls: Mark all, resolution picker, and horizontal thumbnail strip. */}
        {items.length > 0 ? (
          <View
            className="absolute bottom-0 left-0 right-0 gap-2.5 bg-black/70 pt-2.5"
            style={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}
          >
            <View className="flex-row items-center justify-between px-4">
              <Pressable
                onPress={toggleSelectAll}
                accessibilityRole="checkbox"
                accessibilityLabel={allSelected ? 'Clear all marked images' : 'Mark all images'}
                accessibilityState={{ checked: allSelected }}
                className="flex-row items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 active:opacity-80"
              >
                <CircleCheckIcon size={15} color={allSelected ? activeAccent : '#ffffff'} />
                <Text className="font-t3-medium text-xs text-white">
                  {allSelected ? 'Clear all' : 'Mark all'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setPickingResolution(true)}
                accessibilityRole="button"
                accessibilityLabel={`Download resolution: ${RESOLUTION_SHORT[effectiveResolution]}`}
                className="flex-row items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 active:opacity-80"
              >
                <Text className="font-t3-medium text-xs text-white/70">Size:</Text>
                <Text className="font-t3-bold text-xs" style={{ color: activeAccent }}>
                  {RESOLUTION_SHORT[effectiveResolution]}
                </Text>
              </Pressable>
            </View>

            <FlatList
              key={`thumbs-${tab}`}
              ref={thumbListRef}
              data={items}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => item.file_path}
              contentContainerStyle={{ paddingHorizontal: 16, gap: THUMB_GAP }}
              getItemLayout={(_, i) => ({
                length: thumbWidth + THUMB_GAP,
                offset: (thumbWidth + THUMB_GAP) * i,
                index: i,
              })}
              onScrollToIndexFailed={({ index: target }) => {
                thumbListRef.current?.scrollToOffset({
                  offset: Math.max(0, (thumbWidth + THUMB_GAP) * target - width / 2 + thumbWidth / 2),
                  animated: false,
                });
              }}
              renderItem={({ item, index: i }) => {
                const active = i === safeIndex;
                const isMarked = selected.has(item.file_path);
                return (
                  <Pressable
                    onPress={() => jumpTo(i)}
                    onLongPress={() => toggleSelect(item.file_path)}
                    delayLongPress={300}
                    accessibilityRole="button"
                    accessibilityLabel={`Image ${i + 1}${isMarked ? ', marked' : ''}`}
                    accessibilityState={{ selected: active, checked: isMarked }}
                    style={{
                      width: thumbWidth,
                      height: thumbHeight,
                      borderRadius: 8,
                      overflow: 'hidden',
                      borderWidth: 2,
                      borderColor: active || isMarked ? activeAccent : 'transparent',
                      opacity: active || isMarked ? 1 : 0.5,
                    }}
                  >
                    <Image
                      source={tmdbImageUrl(item.file_path, wide ? 'w300' : 'w185')}
                      style={{ width: '100%', height: '100%', opacity: isMarked ? 0.72 : 1 }}
                      contentFit="cover"
                      transition={120}
                    />
                    {isMarked ? (
                      <View
                        className="absolute right-1 top-1 h-4 w-4 items-center justify-center rounded-full"
                        style={{ backgroundColor: activeAccent }}
                      >
                        <CheckIcon size={10} color={activeText} strokeWidth={3} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        ) : null}

        <OptionPickerDialog
          visible={pickingResolution}
          title="Download resolution"
          options={resolutionOptions}
          selected={effectiveResolution}
          onSelect={setResolution}
          onClose={() => setPickingResolution(false)}
        />
      </View>
    </Modal>
  );
}
