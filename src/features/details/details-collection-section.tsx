import { router } from 'expo-router';
import { View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogCollection } from '@/shared/services/metadata/catalog.types';
import { titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterCard } from '@/shared/ui/poster-card';
import { menuTitle } from '@/shared/ui/title-menu';
import { PosterRow } from '@/shared/ui/poster-row';
import { SectionHeader } from '@/shared/ui/section-header';

/** The other films of a franchise, in release order. */
export function DetailsCollectionSection({ collection, currentTitleId }: { collection: CatalogCollection; currentTitleId: number }) {
  const parts = [...collection.parts].sort((a, b) => (a.release_date || '9999').localeCompare(b.release_date || '9999'));
  if (parts.length === 0) return null;

  return (
    <View className="mt-7 px-4">
      <SectionHeader title={collection.name} />
      <PosterRow>
        {parts.map((part) => (
          <PosterCard
            key={part.id}
            menu={menuTitle(part, 'movie')}
            title={titleOf(part)}
            posterUrl={tmdbImageUrl(part.poster_path)}
            subtitle={yearOf(part) || '—'}
            selected={part.id === currentTitleId}
            onPress={() => {
              if (part.id !== currentTitleId) router.push(routes.details('movie', part.id));
            }}
          />
        ))}
      </PosterRow>
    </View>
  );
}
