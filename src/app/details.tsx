import { Button, Host } from '@expo/ui';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { getDownloadManager } from '@/features/downloads/platform';
import { createPlaybackSession } from '@/features/player/playbackSession';
import { getResumePosition } from '@/features/player/resumeStore';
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

type OriginFilter = 'all' | 'nuvio' | 'cloudstream';

export default function DetailsScreen() {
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
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [activeResumeKey, setActiveResumeKey] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);

  const runResolve = useCallback(async (ref: MediaRef, resumeKey: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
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
          if (detail.dataUrl) {
            void runResolve(
              { kind: 'cloudstream', pluginId: plugin.id, provider: detail.provider, data: detail.dataUrl },
              `cs:${plugin.id}:${detail.dataUrl}`,
            );
          }
        } else {
          const apiKey = getTmdbApiKey(manager.store);
          if (!apiKey) throw new Error('Add a TMDB API key in Settings first.');
          const id = Number(params.id);
          const mediaType: TmdbMediaType = params.type === 'tv' ? 'tv' : 'movie';
          const client = new TmdbClient({ apiKey });
          const details = await client.getDetails(id, mediaType);
          if (!active) return;
          setTmdbDetails(details);
          if (mediaType === 'movie') {
            void runResolve({ kind: 'tmdb', id, type: 'movie' }, `tmdb:movie:${id}`);
          } else {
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
  }, [kind, params.id, params.type, params.pluginId, params.url, runResolve]);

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

  const filteredSources = useMemo(
    () => (originFilter === 'all' ? sources : sources.filter((s) => s.origin === originFilter)),
    [sources, originFilter],
  );

  const playSource = async (index: number) => {
    const manager = await getPluginManager();
    const key = activeResumeKey || 'default';
    const initialPos = getResumePosition(manager.store, key);
    const title = tmdbDetails?.title ?? csMeta?.name ?? params.title ?? 'Playback';
    setPendingPlaybackSession(
      createPlaybackSession(title, key, filteredSources, index, initialPos),
    );
    router.push('/player');
  };

  const queueDownload = async (source: StreamSource) => {
    try {
      const dm = await getDownloadManager();
      const title = tmdbDetails?.title ?? csMeta?.name ?? params.title ?? 'Download';
      await dm.enqueue(title, source);
      router.push('/(tabs)/downloads');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const title = tmdbDetails?.title ?? csMeta?.name ?? params.title ?? 'Details';
  const posterUrl = tmdbDetails?.posterUrl ?? csMeta?.posterUrl ?? null;
  const plot = tmdbDetails?.overview ?? csMeta?.plot ?? '';
  const year = tmdbDetails?.year ?? csMeta?.year ?? null;

  return (
    <ScrollView className="flex-1 bg-white" contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ headerTitle: title }} />

      {loading ? (
        <View className="items-center py-20">
          <ActivityIndicator size="large" color="#0f172a" />
          <Text className="mt-3 text-sm text-slate-600">Loading details…</Text>
        </View>
      ) : error ? (
        <View className="m-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <Text className="text-sm text-red-800">{error}</Text>
        </View>
      ) : (
        <>
          <View className="flex-row gap-4 border-b border-slate-200 p-4">
            <View className="h-44 w-28 overflow-hidden rounded-lg bg-slate-200">
              {posterUrl ? (
                <Image source={{ uri: posterUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : null}
            </View>
            <View className="flex-1">
              <Text className="text-xl font-bold text-slate-900">{title}</Text>
              <Text className="mt-1 text-xs text-slate-600">
                {[year, tmdbDetails?.mediaType ?? csMeta?.provider].filter(Boolean).join(' · ')}
              </Text>
              {plot ? (
                <Text className="mt-2 text-sm leading-5 text-slate-700" numberOfLines={6}>
                  {plot}
                </Text>
              ) : null}
            </View>
          </View>

          {tmdbDetails?.mediaType === 'tv' ? (
            <View className="border-b border-slate-200 py-3">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
              >
                {tmdbDetails.seasons.map((s) => (
                  <Host key={s.seasonNumber} matchContents>
                    <Button
                      label={s.name}
                      variant={selectedSeason === s.seasonNumber ? 'filled' : 'outlined'}
                      onPress={() => void selectTmdbSeason(s.seasonNumber)}
                    />
                  </Host>
                ))}
              </ScrollView>
              <View className="mt-3 gap-2 px-4">
                {tmdbEpisodes.map((ep) => (
                  <Pressable
                    key={ep.episodeNumber}
                    onPress={() =>
                      void runResolve(
                        {
                          kind: 'tmdb',
                          id: tmdbDetails.id,
                          type: 'tv',
                          season: ep.seasonNumber,
                          episode: ep.episodeNumber,
                        },
                        `tmdb:tv:${tmdbDetails.id}:s${ep.seasonNumber}e${ep.episodeNumber}`,
                      )
                    }
                    className="rounded-lg border border-slate-200 p-3 active:bg-slate-50"
                  >
                    <Text className="text-sm font-semibold text-slate-900">
                      {`E${ep.episodeNumber} · ${ep.name}`}
                    </Text>
                    {ep.overview ? (
                      <Text className="mt-1 text-xs text-slate-600" numberOfLines={2}>
                        {ep.overview}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {csMeta && csMeta.episodes.length > 0 ? (
            <View className="border-b border-slate-200 p-4">
              <Text className="mb-2 text-base font-bold text-slate-900">Episodes</Text>
              <View className="gap-2">
                {csMeta.episodes.map((ep, idx) => (
                  <Pressable
                    key={`${idx}-${ep.data}`}
                    onPress={() =>
                      void runResolve(
                        {
                          kind: 'cloudstream',
                          pluginId: csMeta.pluginId,
                          provider: csMeta.provider,
                          data: ep.data,
                        },
                        `cs:${csMeta.pluginId}:${ep.data}`,
                      )
                    }
                    className="rounded-lg border border-slate-200 p-3 active:bg-slate-50"
                  >
                    <Text className="text-sm font-semibold text-slate-900">
                      {`${ep.season ? `S${ep.season}` : ''}${ep.episode ? `E${ep.episode}` : ''} ${ep.name ?? `Episode ${idx + 1}`}`.trim()}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View className="p-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-bold text-slate-900">Sources</Text>
              {resolving ? <ActivityIndicator size="small" color="#0f172a" /> : null}
            </View>

            {providers.length > 0 ? (
              <View className="mt-2 flex-row flex-wrap gap-2">
                {providers.map((p) => (
                  <View
                    key={p.pluginId}
                    className={`rounded-full px-3 py-1 ${
                      p.status === 'found'
                        ? 'bg-emerald-100'
                        : p.status === 'failed' || p.status === 'timeout'
                          ? 'bg-red-100'
                          : 'bg-slate-100'
                    }`}
                  >
                    <Text className="text-xs font-medium text-slate-800">
                      {`${p.provider}: ${p.status}${p.count > 0 ? ` (${p.count})` : ''}`}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View className="mt-3 flex-row gap-2">
              {(['all', 'nuvio', 'cloudstream'] as const).map((f) => (
                <Host key={f} matchContents>
                  <Button
                    label={f === 'all' ? 'All' : f === 'nuvio' ? 'Nuvio' : 'CloudStream'}
                    variant={originFilter === f ? 'filled' : 'outlined'}
                    onPress={() => setOriginFilter(f)}
                  />
                </Host>
              ))}
            </View>

            {filteredSources.length === 0 ? (
              <Text className="mt-4 text-sm text-slate-600">
                {resolving
                  ? 'Searching providers…'
                  : providers.length === 0
                    ? 'Select an episode or enable a plugin to load sources.'
                    : 'No sources found for this filter.'}
              </Text>
            ) : (
              <View className="mt-3 gap-2">
                {filteredSources.map((src, idx) => (
                  <View
                    key={src.id}
                    className="flex-row items-center justify-between rounded-lg border border-slate-200 p-3"
                  >
                    <View className="flex-1 pr-3">
                      <Text className="text-sm font-semibold text-slate-900">
                        {`${src.provider}${src.quality ? ` · ${src.quality}p` : ''} · ${src.type.toUpperCase()}`}
                      </Text>
                      <Text className="mt-0.5 text-xs text-slate-600" numberOfLines={1}>
                        {`${src.origin}${src.title ? ` · ${src.title}` : ''}${src.drm ? ' · DRM' : ''}`}
                      </Text>
                    </View>
                    <View className="flex-row gap-2">
                      {src.downloadable && !src.drm ? (
                        <Host matchContents>
                          <Button
                            label="Save"
                            variant="outlined"
                            onPress={() => void queueDownload(src)}
                          />
                        </Host>
                      ) : null}
                      <Host matchContents>
                        <Button label="Play" onPress={() => void playSource(idx)} />
                      </Host>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}
