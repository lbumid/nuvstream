import { useEvent } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { Text, View } from 'react-native';

import type { PlayerPreferences } from '@/shared/services/player/preferences';
import { type Cue, subtitleTextAt } from '@/shared/services/player/subtitles';

type Props = {
  player: VideoPlayer;
  cues: Cue[];
  raised?: boolean;
  style: PlayerPreferences;
  /** Seconds the subtitles are shown late. */
  delay: number;
};

/** Draws external subtitles, because expo-video can only show ones inside the video. */
export function SubtitleOverlay({ player, cues, raised, style, delay }: Props) {
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const text = subtitleTextAt(cues, currentTime - delay);
  if (!text) return null;
  return (
    <View pointerEvents="none" className="absolute inset-x-4 items-center" style={{ bottom: (raised ? 144 : 20) + style.subtitleLift }}>
      <Text
        className={`rounded px-2 py-1 text-center ${style.subtitleBackground ? 'bg-black/70' : ''}`}
        style={{
          color: style.subtitleColor,
          fontSize: style.subtitleSize,
          fontWeight: style.subtitleBold ? '700' : '400',
          textShadowColor: '#000000',
          textShadowRadius: style.subtitleBackground ? 0 : 6,
        }}
      >
        {text}
      </Text>
    </View>
  );
}
