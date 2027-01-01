import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, View } from 'react-native';

import { findSources, listEpisodes } from '@/shared/services/player/episodes';
import { type EpisodeItem, episodeLine, type SeriesContext } from '@/shared/services/player/series';
import type { StreamSource } from '@/shared/services/sources/types';

import { ArrowLeftIcon, XIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';
import { IconButton } from './parts';

/** Seasons and episodes of the show, then the sources of the one picked. */
export function EpisodesPanel(props: {
  series: SeriesContext;
  onPlay(item: EpisodeItem, sources: StreamSource[], index: number): void;
  onClose(): void;
}) {
  const { series } = props;
  const [season, setSeason] = useState(series.kind === 'tmdb' ? series.season : 1);
  const [episodes, setEpisodes] = useState<EpisodeItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<EpisodeItem | null>(null);
  const [sources, setSources] = useState<StreamSource[]>([]);
  const [searching, setSearching] = useState(false);
  const search = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    setEpisodes(null);
    setError(null);
    listEpisodes(series, season)
      .then((list) => active && setEpisodes(list))
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      active = false;
    };
  }, [series, season]);

  useEffect(() => () => search.current?.abort(), []);

  const pick = async (item: EpisodeItem) => {
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    setPicked(item);
    setSources([]);
    setSearching(true);
    try {
      await findSources(item.ref, controller.signal, (source) => setSources((found) => [...found, source]));
    } catch {
      // The empty list says that nothing was found.
    }
    if (!controller.signal.aborted) setSearching(false);
  };

  const shown = [...sources].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));

  return (
    <View className="absolute inset-0 flex-row">
      <Pressable className="flex-1" onPress={props.onClose} accessibilityLabel="Close panel" />
      <View className="w-3/5 bg-black/90 p-4">
        <View className="flex-row items-center">
          {picked ? (
            <IconButton
              icon={ArrowLeftIcon}
              label="Back to episodes"
              onPress={() => {
                search.current?.abort();
                setPicked(null);
              }}
            />
          ) : null}
          <Text className="flex-1 font-t3-bold text-lg text-white" numberOfLines={1}>
            {picked ? episodeLine(picked) : 'Episodes'}
          </Text>
          <IconButton icon={XIcon} label="Close" onPress={props.onClose} />
        </View>

        {!picked && series.kind === 'tmdb' && series.seasons.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
            {series.seasons.map((s) => (
              <Pressable
                key={s.number}
                onPress={() => setSeason(s.number)}
                accessibilityRole="tab"
                accessibilityState={{ selected: s.number === season }}
                className={`rounded-full px-3 py-1.5 ${s.number === season ? 'bg-primary' : 'bg-white/10'}`}
              >
                <Text className={`font-t3-medium text-xs ${s.number === season ? 'text-primary-foreground' : 'text-white'}`}>{s.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <ScrollView contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
          {picked ? (
            <>
              <View className="flex-row items-center gap-2">
                {searching ? <ActivityIndicator size="small" color="#ffffff" /> : null}
                <Text className="font-t3-regular text-xs text-white/70">
                  {searching ? `${sources.length} sources, still searching` : sources.length ? `${sources.length} sources` : 'No sources found.'}
                </Text>
              </View>
              {shown.map((source, index) => (
                <Pressable
                  key={`${source.id}-${index}`}
                  onPress={() => {
                    search.current?.abort();
                    props.onPlay(picked, shown, index);
                  }}
                  accessibilityRole="button"
                  className="rounded-xl bg-white/10 px-3 py-2.5 active:bg-white/25"
                >
                  <Text className="font-t3-medium text-sm text-white">
                    {[source.title || source.provider, source.quality ? `${source.quality}p` : null].filter(Boolean).join(' · ')}
                  </Text>
                  <Text className="font-t3-regular text-xs text-white/60">{source.provider}</Text>
                </Pressable>
              ))}
            </>
          ) : error ? (
            <Text className="text-sm text-white/70">{error}</Text>
          ) : !episodes ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            episodes.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => void pick(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: item.current }}
                className={`flex-row gap-3 rounded-xl p-2 ${item.current ? 'bg-white/25' : 'bg-white/10'}`}
              >
                {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={{ width: 96, height: 54, borderRadius: 6 }} /> : null}
                <View className="flex-1">
                  <Text className="font-t3-medium text-sm text-white" numberOfLines={1}>
                    {`E${item.episode} · ${item.label}`}
                  </Text>
                  <Text className="font-t3-regular text-xs text-white/60" numberOfLines={2}>
                    {item.current ? `Now playing. ${item.description}` : item.description}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
    </View>
  );
}
