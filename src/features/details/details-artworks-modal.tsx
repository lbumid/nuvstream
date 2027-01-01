import { BottomSheet, BottomSheetView } from '@expo/ui/community/bottom-sheet';
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { useColors } from '@/shared/theme/index';
import { SegmentedControl } from '@/shared/ui/controls';
import { haptic } from '@/shared/ui/haptics';
import { CheckIcon, DownloadIcon, XIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';

export type ArtworkTab = 'backdrops' | 'posters';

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
const GAP = 10;
const PADDING = 16;

/** Saves one artwork at full size into the app's artworks folder. */
async function saveArtwork(tab: ArtworkTab, art: Artwork): Promise<void> {
  const url = tmdbImageUrl(art.file_path, 'original');
  if (!url) return;
  artDir.create({ intermediates: true, idempotent: true });
  const target = new File(artDir, `${tab}-${art.file_path.replace(/^\//, '')}`);
  await File.downloadFileAsync(url, target, { idempotent: true });
}

/** Full-screen carousel of the artworks, starting on the one that was long-pressed. */
function ArtworkViewer({ items, start, onClose }: { items: Artwork[]; start: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 bg-black">
        <FlatList
          data={items}
          horizontal
          pagingEnabled
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({
            length: width,
            offset: width * i,
            index: i,
          })}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.file_path}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height }} className="items-center justify-center">
              <Image
                source={tmdbImageUrl(item.file_path, 'w780')}
                style={{ width: '100%', height: '100%' }}
                contentFit="contain"
                transition={150}
              />
            </View>
          )}
        />
        <View className="absolute left-0 right-0 flex-row items-center justify-between px-4" style={{ top: insets.top + 8 }}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close viewer"
            className="h-10 w-10 items-center justify-center rounded-full bg-black/60 active:opacity-80"
          >
            <XIcon size={20} color="#ffffff" />
          </Pressable>
          <Text className="font-t3-bold text-sm text-white">{`${index + 1} / ${items.length}`}</Text>
          <View className="h-10 w-10" />
        </View>
      </View>
    </Modal>
  );
}

/** Artwork gallery in a bottom sheet that opens half way. Swipe the carousel, tap to select, long-press to view full size. */
export function DetailsArtworksModal(props: Props) {
  if (!props.visible) return null;
  return <ArtworksSheet {...props} />;
}

function ArtworksSheet({ tab, onTabChange, onClose, backdrops, posters }: Props) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [viewerStart, setViewerStart] = useState<number | null>(null);

  const wide = tab === 'backdrops';
  const items = wide ? backdrops : posters;
  // Tile sizes for the carousel: backdrops are landscape (16:9), posters portrait (2:3).
  const tileWidth = Math.round(wide ? width * 0.8 : width * 0.4);
  const tileHeight = Math.round(wide ? (tileWidth * 9) / 16 : (tileWidth * 3) / 2);
  const sections: [ArtworkTab, string][] = [
    ['backdrops', `Backdrops (${backdrops.length})`],
    ['posters', `Posters (${posters.length})`],
  ];
  const allSelected = items.length > 0 && selected.size === items.length;

  const renderBackdrop = useCallback(
    () => (
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close gallery"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.6)',
        }}
      />
    ),
    [onClose],
  );

  const switchTab = (next: ArtworkTab) => {
    if (next === tab) return;
    setSelected(new Set());
    onTabChange(next);
  };

  const toggleSelect = (path: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const download = async () => {
    const targets = items.filter((a) => selected.has(a.file_path));
    if (targets.length === 0 || saving) return;
    setSaving(true);
    let failed = 0;
    for (const art of targets) {
      try {
        await saveArtwork(tab, art);
      } catch {
        failed += 1;
      }
    }
    setSaving(false);
    toast(
      failed ? `Saved ${targets.length - failed}, ${failed} failed` : `Saved ${targets.length} image${targets.length === 1 ? '' : 's'}`,
    );
    setSelected(new Set());
  };

  return (
    <BottomSheet
      snapPoints={['60%', '92%']}
      enableDynamicSizing={false}
      enablePanDownToClose
      onClose={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetView
        style={{
          flex: 1,
          paddingHorizontal: PADDING,
          paddingTop: 8,
          paddingBottom: 24,
          gap: 14,
        }}
      >
        <SegmentedControl options={sections} value={tab} onChange={switchTab} />

        <View className="flex-row items-center justify-between gap-3">
          <Text className="font-t3-medium text-sm text-foreground-muted">
            {selected.size > 0 ? `${selected.size} of ${items.length} selected` : `${items.length} images`}
          </Text>
          <View className="flex-row items-center gap-3">
            {items.length > 0 ? (
              <Pressable
                onPress={() => setSelected(allSelected ? new Set() : new Set(items.map((a) => a.file_path)))}
                accessibilityRole="button"
                accessibilityLabel={allSelected ? 'Clear selection' : 'Select all images'}
                hitSlop={8}
              >
                <Text className="font-t3-medium text-sm text-primary-text">{allSelected ? 'Clear' : 'Select all'}</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => void download()}
              disabled={selected.size === 0 || saving}
              accessibilityRole="button"
              accessibilityLabel={`Download ${selected.size}`}
              accessibilityState={{ disabled: selected.size === 0 || saving }}
              className={`h-9 flex-row items-center justify-center gap-1.5 rounded-full px-4 active:opacity-80 ${
                selected.size === 0 || saving ? 'bg-grouped-card opacity-60' : 'bg-foreground'
              }`}
            >
              <DownloadIcon size={15} color={selected.size === 0 || saving ? colors.muted : colors.screen} />
              <Text className={`font-t3-bold text-xs ${selected.size === 0 || saving ? 'text-foreground-muted' : 'text-screen'}`}>
                {saving ? 'Saving…' : selected.size > 0 ? `Download ${selected.size}` : 'Download'}
              </Text>
            </Pressable>
          </View>
        </View>

        {items.length === 0 ? (
          <Text className="py-6 text-center font-t3-regular text-sm text-foreground-muted">No images yet.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={tileWidth + GAP} decelerationRate="fast" contentContainerStyle={{ gap: GAP }}>
              {items.map((art, i) => {
                const isSelected = selected.has(art.file_path);
                return (
                  <Pressable
                    key={art.file_path}
                    onPress={() => toggleSelect(art.file_path)}
                    onLongPress={() => {
                      haptic();
                      setViewerStart(i);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={isSelected ? 'Selected image' : 'Image'}
                    accessibilityState={{ checked: isSelected }}
                    style={{ width: tileWidth, height: tileHeight }}
                    className={`overflow-hidden rounded-xl border-2 bg-grouped-card ${isSelected ? 'border-primary' : 'border-transparent'}`}
                  >
                    <Image
                      source={tmdbImageUrl(art.file_path, wide ? 'w780' : 'w342')}
                      style={{
                        width: '100%',
                        height: '100%',
                        opacity: isSelected ? 0.6 : 1,
                      }}
                      contentFit="cover"
                      transition={150}
                    />
                    {isSelected ? (
                      <View className="absolute right-2 top-2 h-6 w-6 items-center justify-center rounded-full bg-primary">
                        <CheckIcon size={14} color="#ffffff" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
          </ScrollView>
        )}

        {viewerStart !== null ? <ArtworkViewer items={items} start={viewerStart} onClose={() => setViewerStart(null)} /> : null}
      </BottomSheetView>
    </BottomSheet>
  );
}
