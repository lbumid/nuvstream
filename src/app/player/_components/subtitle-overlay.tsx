import type { MpvPlayer } from '@engine';
import { useEvent } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { Text, View } from 'react-native';

import type { PlayerPreferences } from '@/shared/services/player/preferences';
import { type Cue, subtitleTextAt, withoutSdh } from '@/shared/services/player/subtitles';

type Look = { raised?: boolean; style: PlayerPreferences };

function SubtitleText({ text: raw, raised, style }: Look & { text: string }) {
  const text = style.hideSdh ? withoutSdh(raw) : raw;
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

/** Draws a subtitle file. `delay` is the seconds it is shown late. */
export function SubtitleOverlay({ player, cues, delay, ...look }: Look & { player: VideoPlayer; cues: Cue[]; delay: number }) {
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  return <SubtitleText text={subtitleTextAt(cues, currentTime - delay)} {...look} />;
}

/** Draws the subtitles inside the video. Both players report their text, already delayed. */
export function EmbeddedSubtitleOverlay({ player, ...look }: Look & { player: VideoPlayer }) {
  const { text } = useEvent(player as unknown as MpvPlayer, 'cuesChange', { text: '' });
  return <SubtitleText text={text} {...look} />;
}
