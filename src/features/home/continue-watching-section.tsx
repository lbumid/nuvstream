import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { parseAddonMediaKey } from '@/shared/services/addons/catalog';
import { listContinueWatching, percentWatched, type WatchProgress } from '@/shared/services/library/watch-progress.repository';
import { getDatabase } from '@/shared/services/plugins/platform';
import { useLayoutStore } from '@/shared/state/use-layout-store';
import { PosterCard } from '@/shared/ui/poster-card';
import { PosterRow } from '@/shared/ui/poster-row';
import { SectionHeader } from '@/shared/ui/section-header';
import { useWatchedChanges } from '@/shared/state/use-watched';
import { Pressable } from '@/shared/ui/pressable';

/** The details page the entry came from, or null when there is none to return to. */
function pageOf(item: WatchProgress) {
  const tmdb = /^tmdb:(movie|tv):(\d+)$/.exec(item.mediaKey);
  if (tmdb) return routes.details(tmdb[1] === 'tv' ? 'tv' : 'movie', Number(tmdb[2]));
  const addon = parseAddonMediaKey(item.mediaKey);
  if (addon) return routes.addonTitle(addon.addonId, addon.type, addon.metaId, item.title);
  return item.pluginId && item.pageUrl ? routes.extensionDetails(item.pluginId, item.pageUrl, item.title, item.provider) : null;
}

export function ContinueWatchingSection() {
  const [items, setItems] = useState<WatchProgress[]>([]);

  // Marking a title watched from its poster does not move focus, so it is read again here.
  const changes = useWatchedChanges();

  useFocusEffect(
    useCallback(() => {
      void changes;
      let active = true;
      void getDatabase().then((db) => active && setItems(listContinueWatching(db)));
      return () => {
        active = false;
      };
    }, [changes]),
  );

  const style = useLayoutStore((s) => s.continueStyle);

  const shown = items.filter(pageOf);
  if (shown.length === 0) return null;

  return (
    <View className="mb-2 mt-3">
      <View className="px-4">
        <SectionHeader title="Continue Watching" className="mb-3" />
      </View>
      <PosterRow padded>
        {shown.map((item) =>
          style === 'poster' ? (
            <PosterCard
              key={item.mediaKey}
              title={item.title}
              posterUrl={item.posterUrl}
              subtitle={item.episodeLine ?? 'Movie'}
              progress={percentWatched(item)}
              onPress={() => router.push(pageOf(item)!)}
            />
          ) : (
            <Pressable
              key={item.mediaKey}
              onPress={() => router.push(pageOf(item)!)}
              accessibilityRole="button"
              accessibilityLabel={`Continue ${item.title}`}
              className="w-[270px] flex-row rounded-[14px] border border-border bg-card p-2.5 active:opacity-85"
            >
              <View className="h-[78px] w-[60px] overflow-hidden rounded-lg bg-grouped-card">
                {item.posterUrl ? <Image source={item.posterUrl} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
              </View>
              <View className="flex-1 justify-center pl-3">
                <Text numberOfLines={1} className="mb-0.5 font-t3-bold text-[15px] text-foreground">
                  {item.title}
                </Text>
                <Text numberOfLines={1} className="font-t3-regular text-[13px] text-foreground-muted">
                  {item.episodeLine ?? 'Movie'}
                </Text>
                <View className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-grouped-card">
                  <View className="h-full bg-primary" style={{ width: `${percentWatched(item)}%` }} />
                </View>
                <Text className="mt-1 font-t3-regular text-[11px] text-foreground-muted">{percentWatched(item)}% watched</Text>
              </View>
            </Pressable>
          ),
        )}
      </PosterRow>
    </View>
  );
}
