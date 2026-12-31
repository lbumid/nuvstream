import { router } from 'expo-router';
import { View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogPersonCredit } from '@/shared/services/metadata/catalog.types';
import { personShelves, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterCard } from '@/shared/ui/poster-card';
import { menuTitle } from '@/shared/ui/title-menu';
import { PosterRow } from '@/shared/ui/poster-row';
import { SectionHeader } from '@/shared/ui/section-header';

/** A person's work as three short rows. */
export function PersonShelves({ credits }: { credits: CatalogPersonCredit[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const { popular, latest, upcoming } = personShelves(credits, today);
  const shelves = [
    ['Popular', popular],
    ['Latest', latest],
    ['Upcoming', upcoming],
  ] as const;

  return shelves.map(([title, works]) =>
    works.length === 0 ? null : (
      <View key={title} className="mt-7">
        <SectionHeader title={title} />
        <PosterRow>
          {works.map((work) => (
            <PosterCard
              key={`${work.media_type}-${work.id}`}
              menu={menuTitle(work, work.media_type === 'tv' ? 'tv' : 'movie')}
              title={titleOf(work)}
              posterUrl={tmdbImageUrl(work.poster_path)}
              subtitle={yearOf(work)}
              rating={work.vote_average}
              onPress={() => router.push(routes.details(work.media_type === 'tv' ? 'tv' : 'movie', work.id))}
            />
          ))}
        </PosterRow>
      </View>
    ),
  );
}
