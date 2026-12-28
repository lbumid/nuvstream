import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  Alert,
} from 'react-native';

import { DownloadButton } from '@/components/DownloadButton';
import { Screen } from '@/components/Screen';
import { SourceSheet } from '@/components/SourceSheet';
import { toast } from '@/components/toast';
import { Button, Chip, Notice } from '@/components/ui';
import { useColors } from '@/theme';
import { findDownload } from '@/features/downloads/library';
import { getDownloadManager, requestDownloadNotifications } from '@/features/downloads/platform';
import type { DownloadMeta } from '@/features/downloads/types';
import { useDownloads } from '@/features/downloads/useDownloads';
import { playDownload } from '@/features/downloads/playDownload';
import { findDownloadSource } from '@/features/downloads/seasonDownload';
import { createPlaybackSession } from '@/features/player/playbackSession';
import { getResumePosition } from '@/features/player/resumeStore';
import type { SeriesContext } from '@/features/player/series';
import { setPendingPlaybackSession } from '@/features/player/sessionBridge';
import { getPluginManager } from '@/features/plugins/platform';
import { cloudstreamLoad, createSourceResolverRuntime } from '@/features/sources/platform';
import { getTmdbApiKey } from '@/features/sources/pluginSettings';
import { resolveSources } from '@/features/sources/sourceResolver';
import type {
  CloudstreamEpisode,
  MediaRef,
  ProviderState,
  StreamSource,
} from '@/features/sources/types';
import { TmdbClient } from '@/features/tmdb/tmdbClient';
import type { TmdbDetails, TmdbEpisode, TmdbMediaType } from '@/features/tmdb/types';

export default function DetailsScreen() {
  const colors = useColors();
  const downloads = useDownloads();
  const metaRef = useRef<DownloadMeta | null>(null);
  const params = useLocalSearchParams<{
    kind?: string;
    id?: string;
    type?: string;
    pluginId?: string;
    url?: string;
    title?: string;
  }>();

  const kind = params.kind === 'cloudstream' ? 'cloudstream' : 'tmdb';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tmdbDetails, setTmdbDetails] = useState<TmdbDetails | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [tmdbEpisodes, setTmdbEpisodes] = useState<TmdbEpisode[]>([]);

  const [csMeta, setCsMeta] = useState<{
    pluginId: string;
    provider: string;
    name: string;
    posterUrl: string | null;
    plot: string | null;
    year: number | null;
    dataUrl: string | null;
    episodes: CloudstreamEpisode[];
  } | null>(null);

  const [providers, setProviders] = useState<ProviderState[]>([]);
  const [sources, setSources] = useState<StreamSource[]>([]);
  const [resolving, setResolving] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [activeResumeKey, setActiveResumeKey] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const activeRef = useRef<MediaRef | null>(null);

  const runResolve = useCallback(async (ref: MediaRef, resumeKey: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    activeRef.current = ref;
    setActiveResumeKey(resumeKey);
    setProviders([]);
    setSources([]);
    setResolving(true);

    try {
      const manager = await getPluginManager();
      const runtime = await createSourceResolverRuntime();
      const plugins = manager.listInstalledPlugins();
      const apiKey = getTmdbApiKey(manager.store);
      await resolveSources(ref, {
        plugins,
        runtime,
        signal: controller.signal,
        knownSecrets: apiKey ? [apiKey] : [],
        onEvent(event) {
          if (event.kind === 'provider') {
            setProviders((prev) => {
              const idx = prev.findIndex((p) => p.pluginId === event.state.pluginId);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = event.state;
                return next;
              }
              return [...prev, event.state];
            });
          } else {
            setSources((prev) => [...prev, event.source]);
          }
        },
      });
    } finally {
      if (abortRef.current === controller) setResolving(false);
    }
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openSources = (
    heading: string,
    ref: MediaRef,
    resumeKey: string,
    episode?: { season?: number | null; episode?: number | null; episodeName?: string | null },
  ) => {
    metaRef.current = {
      key: tmdbDetails ? `tmdb:${tmdbDetails.mediaType}:${tmdbDetails.id}` : `cs:${csMeta?.pluginId}:${params.url}`,
      kind: episode ? 'series' : 'movie',
      showTitle: title,
      posterUrl,
      backdropUrl: tmdbDetails?.backdropUrl,
      logoUrl: tmdbDetails?.logoUrl,
      resumeKey,
      ...episode,
    };
    setSheet(heading);
    void runResolve(ref, resumeKey);
  };

  const closeSources = () => {
    abortRef.current?.abort();
    setResolving(false);
    setSheet(null);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const manager = await getPluginManager();
        if (kind === 'cloudstream') {
          const plugin = manager.listInstalledPlugins().find((p) => p.id === params.pluginId);
          if (!plugin) throw new Error('CloudStream extension is not installed.');
          const detail = await cloudstreamLoad(plugin, params.url ?? '');
          if (!active) return;
          setCsMeta({
            pluginId: plugin.id,
            provider: detail.provider,
            name: detail.name,
            posterUrl: detail.posterUrl,
            plot: detail.plot,
            year: detail.year,
            dataUrl: detail.dataUrl,
            episodes: detail.episodes,
          });
        } else {
          const apiKey = getTmdbApiKey(manager.store);
          if (!apiKey) throw new Error('Add a TMDB API key in Settings first.');
          const id = Number(params.id);
          const mediaType: TmdbMediaType = params.type === 'tv' ? 'tv' : 'movie';
          const client = new TmdbClient({ apiKey });
          const details = await client.getDetails(id, mediaType);
          if (!active) return;
          setTmdbDetails(details);
          if (mediaType === 'tv') {
            const firstSeason =
              details.seasons.find((s) => s.seasonNumber > 0)?.seasonNumber ??
              details.seasons[0]?.seasonNumber ??
              1;
            setSelectedSeason(firstSeason);
            const eps = await client.getSeason(id, firstSeason);
            if (!active) return;
            setTmdbEpisodes(eps);
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [kind, params.id, params.type, params.pluginId, params.url]);

  const selectTmdbSeason = async (seasonNumber: number) => {
    if (!tmdbDetails) return;
    setSelectedSeason(seasonNumber);
    try {
      const manager = await getPluginManager();
      const apiKey = getTmdbApiKey(manager.store);
      if (!apiKey) return;
      const client = new TmdbClient({ apiKey });
      setTmdbEpisodes(await client.getSeason(tmdbDetails.id, seasonNumber));
    } catch {
      setTmdbEpisodes([]);
    }
  };

  /** What the player needs to offer other episodes of the same show. */
  const seriesContext = (): SeriesContext | undefined => {
    const current = activeRef.current;
    if (metaRef.current?.kind !== 'series' || !current) return undefined;
    if (current.kind === 'cloudstream') {
      return csMeta ? { kind: 'cloudstream', pluginId: current.pluginId, provider: current.provider, episodes: csMeta.episodes, data: current.data } : undefined;
    }
    if (!tmdbDetails || !current.season || !current.episode) return undefined;
    return {
      kind: 'tmdb',
      show: { id: tmdbDetails.id, title: tmdbDetails.title, year: tmdbDetails.year, alternativeTitles: tmdbDetails.alternativeTitles },
      seasons: tmdbDetails.seasons.map((s) => ({ number: s.seasonNumber, name: s.name })),
      season: current.season,
      episode: current.episode,
    };
  };

  const playSource = async (list: StreamSource[], index: number) => {
    const manager = await getPluginManager();
    const key = activeResumeKey || 'default';
    closeSources();
    setPendingPlaybackSession(
      createPlaybackSession(title, key, list, index, getResumePosition(manager.store, key), {
        title,
        ref: activeRef.current ?? undefined,
        posterUrl,
        backdropUrl: tmdbDetails?.backdropUrl,
        logoUrl: tmdbDetails?.logoUrl,
        year,
        imdbId: tmdbDetails?.imdbId,
        series: seriesContext(),
        episodeLine:
          metaRef.current?.kind === 'series'
            ? [`S${metaRef.current.season ?? 1} E${metaRef.current.episode ?? 1}`, metaRef.current.episodeName]
                .filter(Boolean)
                .join(' • ')
            : null,
        description:
          tmdbEpisodes.find(
            (ep) => ep.seasonNumber === metaRef.current?.season && ep.episodeNumber === metaRef.current?.episode,
          )?.overview || plot,
      }),
    );
    router.push('/player');
  };

  const download = async (source: StreamSource) => {
    const dm = await getDownloadManager();
    await requestDownloadNotifications();
    await dm.enqueue(sheet ?? title, source, activeRef.current, metaRef.current);
  };

  const [batch, setBatch] = useState<string | null>(null);
  const batchRef = useRef<AbortController | null>(null);
  useEffect(() => () => batchRef.current?.abort(), []);

  const title = tmdbDetails?.title ?? csMeta?.name ?? params.title ?? 'Details';
  const posterUrl = tmdbDetails?.posterUrl ?? csMeta?.posterUrl ?? null;
  const plot = tmdbDetails?.overview ?? csMeta?.plot ?? '';
  const year = tmdbDetails?.year ?? csMeta?.year ?? null;
  const tmdbRef = tmdbDetails
    ? {
        kind: 'tmdb' as const,
        id: tmdbDetails.id,
        title: tmdbDetails.title,
        year: tmdbDetails.year,
        alternativeTitles: tmdbDetails.alternativeTitles,
      }
    : null;
  const csRef = (data: string): MediaRef => ({
    kind: 'cloudstream',
    pluginId: csMeta!.pluginId,
    provider: csMeta!.provider,
    data,
  });

  type Episode = { ref: MediaRef; label: string; meta: Pick<DownloadMeta, 'resumeKey' | 'season' | 'episode' | 'episodeName'> };

  const listedEpisodes = (): Episode[] => {
    if (tmdbRef && tmdbDetails?.mediaType === 'tv') {
      const today = new Date().toISOString().slice(0, 10);
      return tmdbEpisodes
        .filter((ep) => !ep.airDate || ep.airDate <= today)
        .map((ep) => ({
          ref: { ...tmdbRef, type: 'tv', season: ep.seasonNumber, episode: ep.episodeNumber },
          label: `${title} S${ep.seasonNumber}E${ep.episodeNumber}`,
          meta: {
            resumeKey: `tmdb:tv:${tmdbRef.id}:s${ep.seasonNumber}e${ep.episodeNumber}`,
            season: ep.seasonNumber,
            episode: ep.episodeNumber,
            episodeName: ep.name,
          },
        }));
    }
    return (csMeta?.episodes ?? []).map((ep, idx) => ({
      ref: csRef(ep.data),
      label: `${title} ${ep.season ? `S${ep.season}` : ''}E${ep.episode ?? idx + 1}`,
      meta: {
        resumeKey: `cs:${csMeta!.pluginId}:${ep.data}`,
        season: ep.season,
        episode: ep.episode ?? idx + 1,
        episodeName: ep.name,
      },
    }));
  };

  /** Queues every listed episode that is not downloaded yet, choosing a source for each. */
  const downloadEpisodes = async (episodes: Episode[]) => {
    const controller = new AbortController();
    batchRef.current = controller;
    const { signal } = controller;
    let queued = 0;
    toast(`Finding sources for ${episodes.length} episodes`);
    const missed: number[] = [];
    try {
      const manager = await getPluginManager();
      const runtime = await createSourceResolverRuntime();
      const plugins = manager.listInstalledPlugins();
      const apiKey = getTmdbApiKey(manager.store);
      const dm = await getDownloadManager();
      await requestDownloadNotifications();
      const key = tmdbDetails ? `tmdb:${tmdbDetails.mediaType}:${tmdbDetails.id}` : `cs:${csMeta?.pluginId}:${params.url}`;
      // Staying with one provider keeps quality and language the same across episodes.
      let provider = dm.list().find((r) => r.meta?.key === key)?.provider ?? null;
      for (const [index, item] of episodes.entries()) {
        if (signal.aborted) break;
        setBatch(`Finding sources ${index + 1} of ${episodes.length}…`);
        try {
          const source = await findDownloadSource(
            (onSource, stop) =>
              resolveSources(item.ref, {
                plugins,
                runtime,
                signal: stop,
                knownSecrets: apiKey ? [apiKey] : [],
                onEvent: (event) => event.kind === 'source' && onSource(event.source),
              }),
            { provider, signal },
          );
          if (signal.aborted) break;
          if (!source) throw new Error('No source');
          await dm.enqueue(item.label, source, item.ref, {
            key,
            kind: 'series',
            showTitle: title,
            posterUrl,
            ...item.meta,
          });
          provider = source.provider;
          if (++queued === 1) toast('Download started');
        } catch {
          missed.push(item.meta.episode ?? index + 1);
        }
      }
    } finally {
      batchRef.current = null;
      setBatch(null);
    }
    if (!signal.aborted && missed.length > 0) {
      Alert.alert('Download season', `Queued ${queued}. Nothing downloadable for episode ${missed.join(', ')}.`);
    }
  };

  const confirmBatch = () => {
    const episodes = listedEpisodes().filter((e) => !findDownload(downloads, e.ref));
    if (episodes.length === 0) return Alert.alert('Download season', 'These episodes are already in your downloads.');
    Alert.alert(
      'Download season',
      `Queue ${episodes.length} episodes? A source is chosen for each, up to 1080p. This can use several GB.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download', onPress: () => void downloadEpisodes(episodes) },
      ],
    );
  };

  const batchButton = batch ? (
    <View className="flex-row items-center gap-2">
      <ActivityIndicator color={colors.primary} />
      <Text className="flex-1 font-t3-regular text-sm text-foreground-muted">{batch}</Text>
      <Button label="Stop" variant="plain" onPress={() => batchRef.current?.abort()} />
    </View>
  ) : (
    <Button label={csMeta ? 'Download all episodes' : 'Download season'} variant="secondary" onPress={confirmBatch} />
  );

  return (
    <Screen title={title}>

      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} className="py-20" />
      ) : error ? (
        <View className="p-4">
          <Notice text={error} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}>
          {tmdbDetails?.backdropUrl ? (
            <Image
              source={{ uri: tmdbDetails.backdropUrl }}
              style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12 }}
            />
          ) : null}
          <View className="flex-row gap-4">
            {posterUrl ? (
              <Image source={{ uri: posterUrl }} style={{ width: 100, height: 150, borderRadius: 8 }} />
            ) : null}
            <View className="flex-1 gap-1">
              <Text className="text-xl font-t3-bold text-foreground">{title}</Text>
              <Text className="font-t3-regular text-sm text-foreground-muted">
                {[
                  year,
                  tmdbDetails?.rating ? `★ ${tmdbDetails.rating.toFixed(1)}` : null,
                  tmdbDetails?.runtimeMinutes ? `${tmdbDetails.runtimeMinutes} min` : null,
                  tmdbDetails ? null : csMeta?.provider,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Text className="font-t3-regular text-xs text-foreground-muted">{tmdbDetails?.genres.join(', ')}</Text>
            </View>
          </View>
          {plot ? <Text className="font-t3-regular text-sm leading-5 text-foreground-muted">{plot}</Text> : null}

          {tmdbRef && tmdbDetails?.mediaType === 'movie' ? (
            <DownloadButton
              record={findDownload(downloads, { ...tmdbRef, type: 'movie' })}
              onPlay={playDownload}
              wide
            />
          ) : null}

          {tmdbDetails?.mediaType === 'movie' && tmdbRef ? (
            <Button
              label="Play / Download"
              onPress={() => openSources(title, { ...tmdbRef, type: 'movie' }, `tmdb:movie:${tmdbRef.id}`)}
            />
          ) : null}
          {csMeta?.dataUrl && csMeta.episodes.length === 0 ? (
            <Button
              label="Play / Download"
              onPress={() => openSources(title, csRef(csMeta.dataUrl!), `cs:${csMeta.pluginId}:${csMeta.dataUrl}`)}
            />
          ) : null}

          {tmdbDetails?.mediaType === 'tv' && tmdbRef ? (
            <View className="gap-2">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {tmdbDetails.seasons.map((s) => (
                  <Chip
                    key={s.seasonNumber}
                    label={s.name}
                    selected={selectedSeason === s.seasonNumber}
                    onPress={() => void selectTmdbSeason(s.seasonNumber)}
                  />
                ))}
              </ScrollView>
              {batchButton}
              {tmdbEpisodes.map((ep) => {
                const ref: MediaRef = { ...tmdbRef, type: 'tv', season: ep.seasonNumber, episode: ep.episodeNumber };
                const open = () =>
                  openSources(
                    `${title} S${ep.seasonNumber}E${ep.episodeNumber}`,
                    ref,
                    `tmdb:tv:${tmdbRef.id}:s${ep.seasonNumber}e${ep.episodeNumber}`,
                    { season: ep.seasonNumber, episode: ep.episodeNumber, episodeName: ep.name },
                  );
                return (
                  <View key={ep.episodeNumber} className="flex-row items-center gap-2 rounded-2xl border border-border p-3">
                    <Pressable accessibilityRole="button" onPress={open} className="flex-1 active:opacity-70">
                      <Text className="text-sm font-t3-bold text-foreground">{`E${ep.episodeNumber} · ${ep.name}`}</Text>
                      {ep.overview ? (
                        <Text className="font-t3-regular mt-1 text-xs text-foreground-muted" numberOfLines={2}>
                          {ep.overview}
                        </Text>
                      ) : null}
                    </Pressable>
                    <DownloadButton record={findDownload(downloads, ref)} onPlay={playDownload} onPick={open} />
                  </View>
                );
              })}
            </View>
          ) : null}

          {csMeta && csMeta.episodes.length > 0 ? (
            <View className="gap-2">
              {batchButton}
              {csMeta.episodes.map((ep, idx) => {
                const label = `${ep.season ? `S${ep.season}` : ''}${ep.episode ? `E${ep.episode}` : ''} ${ep.name ?? `Episode ${idx + 1}`}`.trim();
                const ref = csRef(ep.data);
                const open = () =>
                  openSources(`${title} ${label}`, ref, `cs:${csMeta.pluginId}:${ep.data}`, {
                    season: ep.season,
                    episode: ep.episode ?? idx + 1,
                    episodeName: ep.name,
                  });
                return (
                  <View key={`${idx}-${ep.data}`} className="flex-row items-center gap-2 rounded-2xl border border-border p-3">
                    <Pressable accessibilityRole="button" onPress={open} className="flex-1 active:opacity-70">
                      <Text className="text-sm font-t3-bold text-foreground">{label}</Text>
                    </Pressable>
                    <DownloadButton record={findDownload(downloads, ref)} onPlay={playDownload} onPick={open} />
                  </View>
                );
              })}
            </View>
          ) : null}
        </ScrollView>
      )}

      {sheet !== null ? (
        <SourceSheet
          heading={sheet}
          sources={sources}
          providers={providers}
          searching={resolving}
          onPlay={(list, index) => void playSource(list, index)}
          onDownload={download}
          onClose={closeSources}
        />
      ) : null}
    </Screen>
  );
}
