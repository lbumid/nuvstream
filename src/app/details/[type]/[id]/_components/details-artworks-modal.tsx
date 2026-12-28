import { LegendList } from '@legendapp/list/react-native';
import { Image } from 'expo-image';
import { Pressable, Text, View } from 'react-native';

import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { FullScreenModal } from '@/shared/ui/full-screen-modal';

export type ArtworkTab = 'backdrops' | 'posters';

type Props = {
  visible: boolean;
  tab: ArtworkTab;
  onTabChange: (tab: ArtworkTab) => void;
  onClose: () => void;
  backdrops: { file_path: string }[];
  posters: { file_path: string }[];
};

export function DetailsArtworksModal({ visible, tab, onTabChange, onClose, backdrops, posters }: Props) {
  const wide = tab === 'backdrops';
  const tabs = [
    ['backdrops', `Backdrops (${backdrops.length})`],
    ['posters', `Posters (${posters.length})`],
  ] as const;

  return (
    <FullScreenModal visible={visible} title={`Artworks (${backdrops.length + posters.length})`} onClose={onClose}>
      <View className="flex-row gap-2 border-b border-border px-4 py-3">
        {tabs.map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => onTabChange(key)}
            accessibilityState={{ selected: tab === key }}
            className={`flex-1 items-center rounded-xl border py-2 ${tab === key ? 'border-primary bg-update' : 'border-border bg-grouped-card'}`}
          >
            <Text className={`font-t3-bold text-xs ${tab === key ? 'text-primary-text' : 'text-foreground-muted'}`}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <LegendList
        key={tab}
        recycleItems={false}
        data={wide ? backdrops : posters}
        keyExtractor={(item: { file_path: string }) => item.file_path}
        estimatedItemSize={wide ? 220 : 440}
        contentContainerStyle={{ padding: 16 }}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }: { item: { file_path: string } }) => (
          <View className="pb-4">
            <View
              className={`overflow-hidden rounded-2xl bg-grouped-card ${wide ? 'aspect-[16/9] w-full' : 'aspect-[2/3] w-[280px] self-center'}`}
            >
              <Image source={tmdbImageUrl(item.file_path, wide ? 'w1280' : 'w780')} style={{ width: '100%', height: '100%' }} contentFit="cover" />
            </View>
          </View>
        )}
      />
    </FullScreenModal>
  );
}
