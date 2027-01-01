import { Text } from 'react-native';

import type { PlayerPreferences } from '@/shared/services/player/preferences';
import { Pressable } from '@/shared/ui/pressable';

import { PanelChip, PanelFrame, PanelRow, PanelStepper } from './parts';

const COLORS = ['#ffffff', '#ffeb3b', '#4ade80', '#60a5fa', '#f87171'];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Looks and timing of subtitles, whether they come with the source or inside the video. */
export function SubtitleStylePanel(props: {
  preferences: PlayerPreferences;
  onChange(change: Partial<PlayerPreferences>): void;
  /** Seconds the subtitles are shown late (or early, when negative). */
  delay: number;
  onDelay(seconds: number): void;
  /** Works out the delay from the subtitles inside the video. Null when there is nothing to line up. */
  onSync: (() => void) | null;
  /** The subtitle showing brings its own look, so only its size and timing can be changed. */
  styled: boolean;
  onClose(): void;
}) {
  const { preferences: p, onChange, delay } = props;
  return (
    <PanelFrame title="Subtitle style" onClose={props.onClose}>
      <PanelStepper
        label="Delay"
        value={`${delay > 0 ? '+' : ''}${delay.toFixed(2)}s`}
        onLess={() => props.onDelay(delay - 0.25)}
        onMore={() => props.onDelay(delay + 0.25)}
      />
      {props.onSync ? (
        <PanelRow>
          <PanelChip label="Sync automatically" onPress={props.onSync} />
        </PanelRow>
      ) : null}
      <PanelStepper
        label="Size"
        value={String(p.subtitleSize)}
        onLess={() => onChange({ subtitleSize: clamp(p.subtitleSize - 2, 12, 36) })}
        onMore={() => onChange({ subtitleSize: clamp(p.subtitleSize + 2, 12, 36) })}
      />
      {props.styled ? (
        <Text className="font-t3-regular text-xs text-white/70">This subtitle has its own fonts, colors and positions.</Text>
      ) : (
        <>
          <PanelStepper
            label="Height"
            value={String(p.subtitleLift)}
            onLess={() => onChange({ subtitleLift: clamp(p.subtitleLift - 12, 0, 180) })}
            onMore={() => onChange({ subtitleLift: clamp(p.subtitleLift + 12, 0, 180) })}
          />
          <PanelRow label="Color">
            {COLORS.map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`Subtitle color ${color}`}
                accessibilityState={{ selected: p.subtitleColor === color }}
                onPress={() => onChange({ subtitleColor: color })}
                className={`h-9 w-9 rounded-full ${p.subtitleColor === color ? 'border-4 border-white/60' : ''}`}
                style={{ backgroundColor: color }}
              />
            ))}
          </PanelRow>
          <PanelRow label="Style">
            <PanelChip label="Background" selected={p.subtitleBackground} onPress={() => onChange({ subtitleBackground: !p.subtitleBackground })} />
            <PanelChip label="Bold" selected={p.subtitleBold} onPress={() => onChange({ subtitleBold: !p.subtitleBold })} />
            <PanelChip label="Hide [sounds] and names" selected={p.hideSdh} onPress={() => onChange({ hideSdh: !p.hideSdh })} />
          </PanelRow>
        </>
      )}
      <PanelRow>
        <PanelChip
          label="Reset"
          onPress={() => {
            props.onDelay(0);
            onChange({ subtitleSize: 18, subtitleColor: '#ffffff', subtitleBackground: true, subtitleBold: false, subtitleLift: 0 });
          }}
        />
      </PanelRow>
    </PanelFrame>
  );
}
