import { useEvent } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { Text, View } from 'react-native';

import { type Cue, subtitleTextAt } from '@/shared/services/player/subtitles';

/** Draws external subtitles, because expo-video can only show ones inside the video. */
export function SubtitleOverlay({ player, cues, raised }: { player: VideoPlayer; cues: Cue[]; raised?: boolean }) {
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const text = subtitleTextAt(cues, currentTime);
  if (!text) return null;
  return (
    <View pointerEvents="none" className={`absolute inset-x-4 items-center ${raised ? 'bottom-36' : 'bottom-5'}`}>
      <Text className="rounded bg-black/70 px-2 py-1 text-center text-lg text-white">{text}</Text>
    </View>
  );
}
