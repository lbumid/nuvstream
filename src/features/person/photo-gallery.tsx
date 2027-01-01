import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import type { CatalogPersonImage } from '@/shared/services/metadata/catalog.types';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterRow } from '@/shared/ui/poster-row';
import { SectionHeader } from '@/shared/ui/section-header';
import { Pressable } from '@/shared/ui/pressable';

import { ImageViewer } from './image-viewer';

export function PhotoGallery({ images }: { images: CatalogPersonImage[] }) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (images.length <= 1) return null;

  return (
    <View className="mt-2">
      <SectionHeader title="Photos" />
      <PosterRow>
        {images.slice(0, 20).map((image, index) => (
          <Pressable
            key={image.file_path}
            onPress={() => setViewing(index)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo ${index + 1}`}
            className="aspect-[2/3] w-28 overflow-hidden rounded-xl bg-grouped-card active:opacity-80"
          >
            <Image source={tmdbImageUrl(image.file_path, 'w342')} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
          </Pressable>
        ))}
      </PosterRow>
      <ImageViewer
        uris={images.map((image) => tmdbImageUrl(image.file_path, 'original')!)}
        index={viewing}
        onClose={() => setViewing(null)}
      />
    </View>
  );
}
