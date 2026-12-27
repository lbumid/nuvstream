import { router } from 'expo-router';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  advanceToNextSource,
  buildExpoVideoSource,
  formatTime,
  type PlaybackSession,
} from '@/features/player/playbackSession';
import { saveResumePosition } from '@/features/player/resumeStore';
import { takePendingPlaybackSession } from '@/features/player/sessionBridge';
import { getPluginManager } from '@/features/plugins/platform';

export default function PlayerScreen() {
  const [session, setSession] = useState<PlaybackSession | null>(() => takePendingPlaybackSession());
  const [errorText, setErrorText] = useState<string | null>(null);

  const activeSource = session?.sources[session.activeIndex] ?? null;

  const player = useVideoPlayer(
    activeSource ? buildExpoVideoSource(activeSource) : null,
    (p) => {
      p.timeUpdateEventInterval = 5;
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

  const persistPosition = useCallback(async () => {
    if (!session) return;
    try {
      const manager = await getPluginManager();
      saveResumePosition(manager.store, session.resumeKey, player.currentTime);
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
    const currentPos = Number.isFinite(player.currentTime) ? player.currentTime : session.positionSeconds;
    const next = advanceToNextSource(session, currentPos, Boolean(errorText));
    if (!next) {
      setErrorText('No remaining fallback sources.');
      return;
    }
    setErrorText(null);
    setSession(next);
    const nextSrc = next.sources[next.activeIndex];
    if (nextSrc) {
      void player.replaceAsync(buildExpoVideoSource(nextSrc)).then(() => {
        player.currentTime = next.positionSeconds;
        player.play();
      });
    }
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

      <View className="flex-1">
        <VideoView
          player={player}
          style={{ flex: 1 }}
          nativeControls
          contentFit="contain"
          allowsPictureInPicture
        />
      </View>

      {errorText ? (
        <View className="flex-row items-center justify-between bg-red-900/90 px-4 py-3">
          <Text className="flex-1 pr-3 text-xs text-red-100" numberOfLines={2}>
            {`${errorText} (at ${formatTime(player.currentTime)})`}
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
