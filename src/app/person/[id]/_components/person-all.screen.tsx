import { LegendList } from '@legendapp/list/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChevronLeftIcon } from '@/shared/ui/icons';
import { routes } from '@/shared/navigation/routes';
import type { CatalogPersonCredit } from '@/shared/services/metadata/catalog.types';
import { usePersonProfile } from '@/shared/services/metadata/hooks';
import { type FilmDept, type FilmSort, filmography, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { Button, EmptyState } from '@/shared/ui/controls';
import { PosterCard } from '@/shared/ui/poster-card';
import { menuTitle } from '@/shared/ui/title-menu';
import { PersonSkeleton } from '@/shared/ui/skeleton/page-skeletons';
import { useColors } from '@/shared/theme/index';

import { FilmographyControls } from './filmography-controls';
import { PhotoGallery } from './photo-gallery';

/** Everything behind "See all": a person's photos and full filmography. */
export function PersonAllScreen({ personId }: { personId: number }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { person, credits, images, isLoading, isError, retry } = usePersonProfile(personId);
  const [dept, setDept] = useState<FilmDept>('all');
  const [sort, setSort] = useState<FilmSort>('popularity');
  const posterWidth = Math.floor((width - 32 - 12) / 2);

  const back = (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Back"
      className="h-10 w-10 items-center justify-center rounded-full bg-grouped-card active:opacity-80"
    >
      <ChevronLeftIcon size={22} color={colors.foreground} />
    </Pressable>
  );

  // A background refetch can fail while the page already has the person, so keep showing it.
  if (isError && !person) {
    return (
      <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
        <View className="flex-row px-4 py-2">{back}</View>
        <View className="flex-1 items-center justify-center pb-14">
          <EmptyState title="Could not load this artist" detail="Check your connection and try again." />
          <Button label="Try again" onPress={retry} />
        </View>
      </View>
    );
  }
  if (isLoading || !person) return <PersonSkeleton />;

  return (
    <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-3 px-4 py-2">
        {back}
        <Text numberOfLines={1} className="flex-1 font-t3-bold text-xl text-foreground">
          {person.name}
        </Text>
      </View>
      <LegendList
        data={filmography(credits, dept, sort)}
        keyExtractor={(item: CatalogPersonCredit) => `${item.media_type}-${item.id}`}
        numColumns={2}
        recycleItems={false}
        estimatedItemSize={posterWidth * 1.5 + 70}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 }}
        ListHeaderComponent={
          <View className="mb-3">
            <PhotoGallery images={images} />
            <FilmographyControls credits={credits} dept={dept} sort={sort} onDeptChange={setDept} onSortChange={setSort} />
          </View>
        }
        ListEmptyComponent={
          <Text className="py-10 text-center font-t3-regular text-sm text-foreground-muted">
            No titles found in this category.
          </Text>
        }
        renderItem={({ item, index }: { item: CatalogPersonCredit; index: number }) => (
          <View className={`w-full pb-4 ${index % 2 ? 'items-end' : 'items-start'}`}>
            <PosterCard
              width={posterWidth}
              menu={menuTitle(item, item.media_type === 'tv' ? 'tv' : 'movie')}
              title={titleOf(item)}
              posterUrl={tmdbImageUrl(item.poster_path)}
              badge={item.media_type === 'tv' ? 'TV' : 'Movie'}
              detail={item.character || item.job}
              subtitle={yearOf(item)}
              rating={item.vote_average}
              onPress={() => router.push(routes.details(item.media_type === 'tv' ? 'tv' : 'movie', item.id))}
            />
          </View>
        )}
      />
    </View>
  );
}
