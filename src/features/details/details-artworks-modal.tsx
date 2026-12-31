import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { FlatList, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { useColors } from '@/shared/theme/index';
import { BackButton } from '@/shared/ui/back-button';
import { SegmentedControl } from '@/shared/ui/controls';
import { CheckIcon, DownloadIcon } from '@/shared/ui/icons';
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

/** Saves one artwork at full size into the app's artworks folder. */
async function saveArtwork(tab: ArtworkTab, art: Artwork): Promise<void> {
  const url = tmdbImageUrl(art.file_path, 'original');
  if (!url) return;
  artDir.create({ intermediates: true, idempotent: true });
  const target = new File(artDir, `${tab}-${art.file_path.replace(/^\//, '')}`);
  await File.downloadFileAsync(url, target, { idempotent: true });
}

/**
 * Full-screen artwork viewer. Swipe through the image, pick from the strip at the bottom,
 * and long-press to select. Selections open a bottom sheet that snaps to 60% or full height.
 */
export function DetailsArtworksModal({ visible, tab, onTabChange, onClose, backdrops, posters }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useWindowDimensions();
  const MID = Math.round(windowHeight * 0.6);
  const MAX = windowHeight - insets.top;
  const [index, setIndex] = useState(0);
  const [sheetH, setSheetH] = useState(MID);
  const startH = useRef(MID);
  const [pagerHeight, setPagerHeight] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const listRef = useRef<FlatList<Artwork>>(null);

  const wide = tab === 'backdrops';
  const items = wide ? backdrops : posters;
  const shown = Math.min(index, Math.max(items.length - 1, 0));
  const sections: [ArtworkTab, string][] = [
    ['backdrops', `Backdrops (${backdrops.length})`],
    ['posters', `Posters (${posters.length})`],
  ];
  const sheetOpen = selected.size > 0;

  const switchTab = (next: ArtworkTab) => {
    if (next === tab) return;
    setIndex(0);
    setSelected(new Set());
    onTabChange(next);
  };

  const showIndex = (i: number) => {
    setIndex(i);
    listRef.current?.scrollToIndex({ index: i, animated: true });
  };

  const toggleSelect = (path: string) => {
    if (selected.size === 0) setSheetH(MID);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  // Drag the handle to resize; release near the bottom to close, otherwise snap to 60% or full height.
  const grab = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startH.current = sheetH;
      },
      onPanResponderMove: (_, g) => setSheetH(Math.min(MAX, Math.max(0, startH.current - g.dy))),
      onPanResponderRelease: (_, g) => {
        const h = Math.min(MAX, Math.max(0, startH.current - g.dy));
        if (h < MID * 0.6) {
          clearSelection();
          return;
        }
        setSheetH(h > (MID + MAX) / 2 ? MAX : MID);
      },
    }),
  ).current;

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
    toast(failed ? `Saved ${targets.length - failed}, ${failed} failed` : `Saved ${targets.length} image${targets.length === 1 ? '' : 's'}`);
    clearSelection();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 bg-black">
        <View className="z-10 gap-3 bg-black/80 px-4 pb-3" style={{ paddingTop: insets.top + 8 }}>
          <View className="flex-row items-center justify-between">
            <BackButton onPress={onClose} />
            <Text className="font-t3-bold text-sm text-white">
              {items.length > 0 ? `${shown + 1} / ${items.length}` : 'No images'}
            </Text>
            <View className="h-10 w-10" />
          </View>
          <SegmentedControl options={sections} value={tab} onChange={switchTab} />
        </View>

        <View className="flex-1" onLayout={(e) => setPagerHeight(e.nativeEvent.layout.height)}>
          {pagerHeight > 0 && items.length > 0 ? (
            <FlatList
              key={tab}
              ref={listRef}
              data={items}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => item.file_path}
              getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
              onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
              renderItem={({ item }) => {
                const isSelected = selected.has(item.file_path);
                return (
                  <Pressable
                    onPress={() => sheetOpen && toggleSelect(item.file_path)}
                    onLongPress={() => toggleSelect(item.file_path)}
                    accessibilityRole="image"
                    accessibilityState={{ checked: isSelected }}
                    style={{ width, height: pagerHeight }}
                    className="items-center justify-center"
                  >
                    <Image
                      source={tmdbImageUrl(item.file_path, wide ? 'original' : 'w780')}
                      style={{ width: '100%', height: '100%', opacity: isSelected ? 0.6 : 1 }}
                      contentFit={wide ? 'cover' : 'contain'}
                      transition={150}
                    />
                    {isSelected ? (
                      <View className="absolute right-5 top-5 h-8 w-8 items-center justify-center rounded-full bg-primary">
                        <CheckIcon size={18} color="#ffffff" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center' }}
          className="bg-black/80"
          style={{ paddingBottom: insets.bottom }}
        >
          {items.map((art, i) => {
            const isSelected = selected.has(art.file_path);
            return (
              <Pressable
                key={art.file_path}
                onPress={() => showIndex(i)}
                onLongPress={() => toggleSelect(art.file_path)}
                accessibilityRole="button"
                accessibilityLabel={`Show image ${i + 1}`}
                accessibilityState={{ selected: i === shown, checked: isSelected }}
                className={`overflow-hidden rounded-md border-2 bg-grouped-card ${
                  isSelected ? 'border-primary' : i === shown ? 'border-white' : 'border-transparent'
                }`}
                style={wide ? { width: 84, height: 48 } : { width: 40, height: 60 }}
              >
                <Image
                  source={tmdbImageUrl(art.file_path, 'w185')}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                  transition={100}
                />
              </Pressable>
            );
          })}
        </ScrollView>

        {sheetOpen ? (
          <View
            className="absolute bottom-0 left-0 right-0 rounded-t-3xl border-t border-border bg-card"
            style={{ height: sheetH, paddingBottom: insets.bottom }}
          >
            <View {...grab.panHandlers} accessibilityLabel="Drag to resize" className="items-center py-3">
              <View className="h-1.5 w-12 rounded-full bg-border" />
            </View>
            <View className="flex-1 gap-4 px-4 pb-4">
              <View className="flex-row items-center justify-between">
                <Text className="font-t3-bold text-base text-foreground">
                  {selected.size} of {items.length} selected
                </Text>
                <Pressable
                  onPress={() => setSelected(new Set(items.map((art) => art.file_path)))}
                  accessibilityRole="button"
                  accessibilityLabel="Select all images"
                  hitSlop={8}
                >
                  <Text className="font-t3-medium text-sm text-primary-text">Select all</Text>
                </Pressable>
              </View>
              <ScrollView className="flex-1" contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {items
                  .filter((art) => selected.has(art.file_path))
                  .map((art) => (
                    <Pressable
                      key={art.file_path}
                      onPress={() => toggleSelect(art.file_path)}
                      accessibilityRole="button"
                      accessibilityLabel="Remove from selection"
                    >
                      <Image
                        source={tmdbImageUrl(art.file_path, 'w185')}
                        style={wide ? { width: 110, height: 62, borderRadius: 8 } : { width: 66, height: 99, borderRadius: 8 }}
                        contentFit="cover"
                        transition={100}
                      />
                    </Pressable>
                  ))}
              </ScrollView>
              <Pressable
                onPress={() => void download()}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={`Download ${selected.size}`}
                accessibilityState={{ disabled: saving }}
                className={`h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-80 ${saving ? 'bg-grouped-card opacity-60' : 'bg-foreground'}`}
              >
                <DownloadIcon size={18} color={saving ? colors.muted : colors.screen} />
                <Text className={`font-t3-bold text-sm ${saving ? 'text-foreground-muted' : 'text-screen'}`}>
                  {saving ? 'Saving…' : `Download ${selected.size}`}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
