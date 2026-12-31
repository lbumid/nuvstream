import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogCastMember } from '@/shared/services/metadata/catalog.types';
import { initials } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterRow } from '@/shared/ui/poster-row';

export type FeaturedCrewPerson = {
  id: number;
  name: string;
  role: string;
  profile_path?: string | null;
};

function castSizing(width: number) {
  if (width >= 1200) return { avatar: 100, itemWidth: 112, gap: 20 };
  if (width >= 840) return { avatar: 90, itemWidth: 102, gap: 18 };
  if (width >= 600) return { avatar: 85, itemWidth: 98, gap: 16 };
  return { avatar: 80, itemWidth: 92, gap: 16 };
}

/** Horizontal cast avatars (plus featured Director/Writer first); tapping opens the person's details & work. */
export function DetailsCastSection({
  cast,
  featuredCrew = [],
}: {
  cast: CatalogCastMember[];
  featuredCrew?: FeaturedCrewPerson[];
}) {
  const { width } = useWindowDimensions();
  const sizing = castSizing(width);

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
        {people.map((person) => {
          const photo = tmdbImageUrl(person.profilePath, 'w185');
          return (
            <Pressable
              key={person.key}
              onPress={() => router.push(routes.person(person.id))}
              accessibilityRole="button"
              accessibilityLabel={`${person.name}, ${person.role}`}
              style={{ width: sizing.itemWidth, marginRight: sizing.gap - 12 }}
              className="items-center active:opacity-80"
            >
              <View
                style={{ width: sizing.avatar, height: sizing.avatar }}
                className="items-center justify-center overflow-hidden rounded-full border border-border bg-grouped-card"
              >
                {photo ? (
                  <Image source={photo} transition={200} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                ) : (
                  <Text className="font-t3-bold text-lg text-foreground-muted">{initials(person.name)}</Text>
                )}
              </View>
              <Text numberOfLines={1} className="mt-2 w-full text-center font-t3-medium text-[13px] text-foreground">
                {person.name}
              </Text>
              <Text numberOfLines={1} className="mt-0.5 w-full text-center font-t3-regular text-xs text-foreground-muted">
                {person.role}
              </Text>
            </Pressable>
          );
        })}
      </PosterRow>
    </View>
  );
}
