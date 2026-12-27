import { useEvent } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { Text, View } from 'react-native';

import { type Cue, subtitleTextAt } from './subtitles';

/** Draws external subtitles, because expo-video can only show ones inside the video. */
export function SubtitleOverlay({ player, cues }: { player: VideoPlayer; cues: Cue[] }) {
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const text = subtitleTextAt(cues, currentTime);
  if (!text) return null;
  return (
    <View pointerEvents="none" className="absolute inset-x-4 bottom-16 items-center">
      <Text className="rounded bg-black/70 px-2 py-1 text-center text-lg text-white">{text}</Text>
    </View>
  );
}
