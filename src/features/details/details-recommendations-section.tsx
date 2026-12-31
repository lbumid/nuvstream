import { router } from 'expo-router';
import { View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { dedupeMedia, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterCard } from '@/shared/ui/poster-card';
import { menuTitle } from '@/shared/ui/title-menu';
import { PosterRow } from '@/shared/ui/poster-row';

export function DetailsRecommendationsSection({ items, type }: { items: CatalogItem[]; type: MediaType }) {
  return (
    <View className="px-4">
      <PosterRow>
        {dedupeMedia(items).map((item) => (
          <PosterCard
            key={item.id}
            menu={menuTitle(item, item.media_type === 'tv' ? 'tv' : item.media_type === 'movie' ? 'movie' : type)}
            title={titleOf(item)}
            posterUrl={tmdbImageUrl(item.poster_path)}
            subtitle={yearOf(item)}
            rating={item.vote_average}
            onPress={() => router.push(routes.details(item.media_type === 'tv' ? 'tv' : item.media_type === 'movie' ? 'movie' : type, item.id))}
          />
        ))}
      </PosterRow>
    </View>
  );
}
