import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { usePersonCredits } from '@/shared/services/metadata/hooks';
import { dedupeMedia, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterCard } from '@/shared/ui/poster-card';
import { menuTitle } from '@/shared/ui/title-menu';
import { PosterRow } from '@/shared/ui/poster-row';
import { Pressable } from '@/shared/ui/pressable';

/** Shows a director's or writer's other notable work directly on a title's details page. */
export function DetailsCreatorWorkSection({
  personId,
  name,
  role,
  excludeId,
}: {
  personId: number;
  name: string;
  role: string;
  excludeId: number;
}) {
  const { data = [] } = usePersonCredits(personId);
  const works = dedupeMedia(
    data.filter((item) => item.id !== excludeId && item.poster_path),
  )
    .sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0))
    .slice(0, 12);

  if (works.length === 0) return null;

  return (
    <View className="mt-7">
      <View className="mb-3 flex-row items-center justify-between px-4">
        <View className="flex-1 pr-3">
          <Text numberOfLines={1} className="font-t3-bold text-lg text-foreground">
            {`More from ${name}`}
          </Text>
          <Text className="font-t3-regular text-xs text-foreground-muted">{role}</Text>
        </View>
        <Pressable
          onPress={() => router.push(routes.person(personId))}
          accessibilityRole="button"
          accessibilityLabel={`View ${name} profile`}
          className="rounded-full bg-grouped-card px-3 py-1.5 active:opacity-75"
        >
          <Text className="font-t3-medium text-xs text-primary-text">See all</Text>
        </Pressable>
      </View>
      <View className="px-4">
        <PosterRow>
          {works.map((item) => (
            <PosterCard
              key={`${item.media_type ?? 'movie'}-${item.id}`}
              menu={menuTitle(item, item.media_type === 'tv' ? 'tv' : 'movie')}
              title={titleOf(item)}
              posterUrl={tmdbImageUrl(item.poster_path)}
              subtitle={yearOf(item)}
              rating={item.vote_average}
              onPress={() =>
                router.push(routes.details(item.media_type === 'tv' ? 'tv' : 'movie', item.id))
              }
            />
          ))}
        </PosterRow>
      </View>
    </View>
  );
}
