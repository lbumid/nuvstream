import { router } from 'expo-router';
import { View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogCastMember } from '@/shared/services/metadata/catalog.types';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterCard } from '@/shared/ui/poster-card';
import { PosterRow } from '@/shared/ui/poster-row';

export type FeaturedCrewPerson = {
  id: number;
  name: string;
  role: string;
  profile_path?: string | null;
};

/** Smaller than the 114 of the title posters, so people read as secondary. */
const CARD_WIDTH = 90;

/** Horizontal cast posters (plus featured Director/Writer first); tapping opens the person's details & work. */
export function DetailsCastSection({
  cast,
  featuredCrew = [],
}: {
  cast: CatalogCastMember[];
  featuredCrew?: FeaturedCrewPerson[];
}) {
  const people = [
    ...featuredCrew.map((member) => ({
      key: `crew-${member.role}-${member.id}`,
      id: member.id,
      name: member.name,
      role: member.role,
      profilePath: member.profile_path ?? null,
    })),
    ...cast.slice(0, 16).map((member) => ({
      key: `cast-${member.id}`,
      id: member.id,
      name: member.name,
      role: member.character || 'Cast',
      profilePath: member.profile_path,
    })),
  ];

  if (people.length === 0) return null;

  return (
    <View className="px-4">
      <PosterRow>
        {people.map((person) => (
          <PosterCard
            key={person.key}
            width={CARD_WIDTH}
            title={person.name}
            subtitle={person.role}
            posterUrl={tmdbImageUrl(person.profilePath, 'w185')}
            onPress={() => router.push(routes.person(person.id))}
          />
        ))}
      </PosterRow>
    </View>
  );
}
