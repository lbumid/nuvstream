import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/shared/ui/back-button';
import { CollapsibleHeader, HEADER_CONTENT_HEIGHT } from '@/shared/ui/collapsible-header';
import { usePersonProfile } from '@/shared/services/metadata/hooks';
import { type FilmDept, type FilmSort, filmography } from '@/shared/services/metadata/metadata.utils';
import { CatalogList } from '@/shared/ui/catalog-list';
import { Button, EmptyState } from '@/shared/ui/controls';
import type { ViewMode } from '@/shared/ui/filter-sort-bar';
import { PersonSkeleton } from '@/shared/ui/skeleton/page-skeletons';

import { FilmographyControls } from './filmography-controls';
import { PhotoGallery } from './photo-gallery';

/** Everything behind "See all": a person's photos and full filmography. */
export function PersonAllScreen({ personId }: { personId: number }) {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const { person, credits, images, isLoading, isError, retry } = usePersonProfile(personId);
  const [dept, setDept] = useState<FilmDept>('all');
  const [sort, setSort] = useState<FilmSort>('popularity');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // A background refetch can fail while the page already has the person, so keep showing it.
  if (isError && !person) {
    return (
      <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
        <View className="flex-row px-4 py-2">
          <BackButton />
        </View>
        <View className="flex-1 items-center justify-center pb-14">
          <EmptyState title="Could not load this artist" detail="Check your connection and try again." />
          <Button label="Try again" onPress={retry} />
        </View>
      </View>
    );
  }
  if (isLoading || !person) return <PersonSkeleton />;

  const items = filmography(credits, dept, sort);

  return (
    <View className="flex-1 bg-screen">
      <CatalogList
        items={items}
        mediaType="movie"
        viewMode={viewMode}
        bottomInset={insets.bottom}
        onScroll={(event) => {
          scrollY.value = event.nativeEvent.contentOffset.y;
        }}
        header={
          <View className="mb-3" style={{ paddingTop: insets.top + HEADER_CONTENT_HEIGHT }}>
            <PhotoGallery images={images} />
            <FilmographyControls
              credits={credits}
              dept={dept}
              sort={sort}
              onDeptChange={setDept}
              onSortChange={setSort}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
            />
            {items.length === 0 ? (
              <Text className="py-10 text-center font-t3-regular text-sm text-foreground-muted">No titles found in this category.</Text>
            ) : null}
          </View>
        }
      />
      <CollapsibleHeader title={person.name} scrollY={scrollY} collapseStart={16} collapseEnd={88} />
    </View>
  );
}
