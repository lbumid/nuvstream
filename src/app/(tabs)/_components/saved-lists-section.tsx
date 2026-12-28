import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { routes } from '@/shared/navigation/routes';
import { useListsStore } from '@/shared/state/use-lists-store';
import { ContentRow } from '@/shared/ui/content-row';

/** Favorites and the lists made from a title's page. Empty lists are left out. */
export function SavedListsSection() {
  const { lists, load } = useListsStore();
  useFocusEffect(useCallback(() => void load(), [load]));
  return lists
    .filter((list) => list.items.length > 0)
    .map((list) => (
      <ContentRow
        key={list.id}
        title={list.name}
        mediaType="movie"
        seeAll={routes.list(list.id, list.name)}
        items={list.items.map((item) => ({
          id: item.titleId,
          media_type: item.mediaType,
          title: item.title,
          poster_path: item.posterPath,
          backdrop_path: null,
        }))}
      />
    ));
}
