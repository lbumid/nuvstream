import { router } from 'expo-router';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import {
  advanceToNextSource,
  buildExpoVideoSource,
  formatTime,
  type PlaybackSession,
} from '@/features/player/playbackSession';
import { SubtitleOverlay } from '@/features/player/SubtitleOverlay';
import { loadSubtitleText } from '@/features/player/loadSubtitle';
import { saveResumePosition } from '@/features/player/resumeStore';
import { takePendingPlaybackSession } from '@/features/player/sessionBridge';
import { type Cue, parseSubtitles } from '@/features/player/subtitles';
import { getPluginManager } from '@/features/plugins/platform';
import type { SubtitleTrack } from '@/features/sources/types';
import { P2P_CONSENT } from '@/features/torrent/settings';
import { torrentStatus } from '@/features/torrent/status';
import { useTorrent } from '@/features/torrent/useTorrent';

export default function PlayerScreen() {
  const [session, setSession] = useState<PlaybackSession | null>(() => takePendingPlaybackSession());
  const [errorText, setErrorText] = useState<string | null>(null);

  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);
  const [subtitleTrack, setSubtitleTrack] = useState<SubtitleTrack | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);

  const activeSource = session?.sources[session.activeIndex] ?? null;

  const torrent = useTorrent(activeSource);
  // A torrent is played from the engine's local address, once that exists.
  const playable = !activeSource
    ? null
    : !torrent.isTorrent
      ? activeSource
      : torrent.url
        ? { ...activeSource, url: torrent.url, type: 'unknown' as const }
        : null;

  const player = useVideoPlayer(
    playable ? buildExpoVideoSource(playable) : null,
    (p) => {
      p.timeUpdateEventInterval = 0.25;
      if (session && session.positionSeconds > 0) {
        p.currentTime = session.positionSeconds;
      }
      p.play();
    },
  );

  const statusEvent = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    if (statusEvent.status === 'error') {
      setErrorText(statusEvent.error?.message ?? 'Playback failed for this source.');
    } else if (statusEvent.status === 'readyToPlay') {
      setErrorText(null);
    }
  }, [statusEvent]);

  useEffect(() => {
    setCues([]);
    if (!subtitleTrack) return;
    let active = true;
    loadSubtitleText(subtitleTrack)
      .then((text) => {
        if (!active) return;
        const parsed = parseSubtitles(text);
        if (parsed.length === 0) throw new Error('unsupported format');
        setCues(parsed);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSubtitleTrack(null);
        setErrorText(`Could not load subtitles: ${err instanceof Error ? err.message : String(err)}`);
      });
    return () => {
      active = false;
    };
  }, [subtitleTrack]);

  const persistPosition = useCallback(async () => {
    if (!session) return;
    try {
      const manager = await getPluginManager();
      // Before the video loads the position is 0, which must not replace the saved one.
      if (player.currentTime > 0) saveResumePosition(manager.store, session.resumeKey, player.currentTime);
    } catch {
      // Best-effort resume save.
    }
  }, [session, player]);

  useEffect(() => {
    const id = setInterval(() => {
      void persistPosition();
    }, 10_000);
    return () => {
      clearInterval(id);
      void persistPosition();
    };
  }, [persistPosition]);

  const handleNextSource = () => {
    if (!session) return;
    const currentPos = player.currentTime > 0 ? player.currentTime : session.positionSeconds;
    const next = advanceToNextSource(session, currentPos, Boolean(errorText ?? torrent.error));
    if (!next) {
      setErrorText('No remaining fallback sources.');
      return;
    }
    setErrorText(null);
    // The new source makes useVideoPlayer build a player that starts at the saved position.
    setSession(next);
    const language = subtitleTrack?.language;
    setSubtitleTrack(next.sources[next.activeIndex]?.subtitles.find((t) => t.language === language) ?? null);
  };

  if (!session || !activeSource) {
    return (
      <View className="flex-1 items-center justify-center bg-black p-6">
        <Text className="text-base text-white">No active playback source.</Text>
        <Pressable
          onPress={() => router.back()}
          className="mt-4 rounded-lg bg-white/15 px-5 py-2.5"
        >
          <Text className="text-sm font-semibold text-white">Go back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <View className="flex-row items-center justify-between px-4 pb-2 pt-10">
        <Pressable
          onPress={() => {
            void persistPosition();
            router.back();
          }}
          accessibilityRole="button"
          accessibilityLabel="Close player"
          className="rounded-lg bg-white/15 px-3 py-1.5"
        >
          <Text className="text-sm font-semibold text-white">Close</Text>
        </Pressable>
        <View className="flex-1 px-3">
          <Text className="text-sm font-semibold text-white" numberOfLines={1}>
            {session.title}
          </Text>
          <Text className="text-xs text-slate-300" numberOfLines={1}>
            {`${activeSource.provider}${activeSource.quality ? ` · ${activeSource.quality}p` : ''} · ${activeSource.type.toUpperCase()} (${session.activeIndex + 1}/${session.sources.length})`}
          </Text>
        </View>
        {activeSource.subtitles.length > 0 ? (
          <Pressable
            onPress={() => setSubtitleMenuOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel="Choose subtitles"
            accessibilityState={{ expanded: subtitleMenuOpen }}
            className="mr-2 rounded-lg bg-white/15 px-3 py-1.5"
          >
            <Text className="text-xs font-semibold text-white">Subtitles</Text>
          </Pressable>
        ) : null}
        {session.sources.length > 1 ? (
          <Pressable
            onPress={handleNextSource}
            accessibilityRole="button"
            accessibilityLabel="Switch to next source"
            className="rounded-lg bg-white/15 px-3 py-1.5"
          >
            <Text className="text-xs font-semibold text-white">Next source</Text>
          </Pressable>
        ) : null}
      </View>

      {subtitleMenuOpen ? (
        <ScrollView className="max-h-48 grow-0 px-4 pb-2">
          {[null, ...activeSource.subtitles].map((track, i) => {
            const selected = track?.url === subtitleTrack?.url;
            return (
              <Pressable
                key={`${i}:${track?.url ?? 'off'}`}
                onPress={() => {
                  setSubtitleTrack(track);
                  setSubtitleMenuOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                className={`mt-1 rounded-lg px-3 py-2.5 ${selected ? 'bg-white/30' : 'bg-white/10'}`}
              >
                <Text className="text-sm text-white">{track?.language ?? 'Off'}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <View className="flex-1">
        <VideoView
          player={player}
          style={{ flex: 1 }}
          nativeControls
          contentFit="contain"
          allowsPictureInPicture
        />
        {cues.length > 0 ? <SubtitleOverlay player={player} cues={cues} /> : null}
        {torrent.isTorrent && !torrent.needsConsent && !torrent.error ? (
          statusEvent.status !== 'readyToPlay' ? (
            <View pointerEvents="none" className="absolute inset-0 items-center justify-center gap-3 px-6">
              <ActivityIndicator size="large" color="#ffffff" />
              <Text className="text-center text-sm text-white">
                {torrentStatus(torrent.stats, {
                  hideStats: torrent.hideStats,
                  // Once something has played, a wait is rebuffering.
                  bufferedSeconds: player.currentTime > 0 ? player.bufferedPosition - player.currentTime : undefined,
                })}
              </Text>
              {!torrent.hideStats && torrent.stats?.phase === 'streaming' ? (
                <View className="h-1 w-56 overflow-hidden rounded-full bg-white/20">
                  <View
                    className="h-full bg-white"
                    style={{ width: `${Math.min(100, torrent.stats.bufferProgress * 100)}%` }}
                  />
                </View>
              ) : null}
            </View>
          ) : null
        ) : null}
        {torrent.needsConsent ? (
          <View className="absolute inset-0 justify-center gap-4 bg-black px-8">
            <Text className="text-lg font-semibold text-white">P2P Streaming</Text>
            <Text className="text-sm leading-5 text-slate-300">{P2P_CONSENT}</Text>
            <View className="flex-row justify-end gap-3">
              <Pressable accessibilityRole="button" onPress={() => router.back()} className="rounded-lg bg-white/15 px-4 py-2.5">
                <Text className="text-sm font-semibold text-white">Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void torrent.enable()} className="rounded-lg bg-white px-4 py-2.5">
                <Text className="text-sm font-semibold text-slate-900">Enable P2P</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      {(torrent.error ?? errorText) ? (
        <View className="flex-row items-center justify-between bg-red-900/90 px-4 py-3">
          <Text className="flex-1 pr-3 text-xs text-red-100" numberOfLines={2}>
            {`${torrent.error ?? errorText} (at ${formatTime(player.currentTime)})`}
          </Text>
          {session.sources.length > 1 ? (
            <Pressable onPress={handleNextSource} className="rounded bg-white px-3 py-1.5">
              <Text className="text-xs font-semibold text-slate-900">Try next</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
