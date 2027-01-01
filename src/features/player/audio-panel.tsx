import { Text } from 'react-native';

import { MAX_AUDIO_DELAY_MS, MAX_GAIN_DB, NIGHT_MODES, type PlayerPreferences } from '@/shared/services/player/preferences';

import { type Choice, ChoiceRow, PanelChip, PanelFrame, PanelRow, PanelStepper } from './parts';

const DELAY_STEP = 25;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The audio tracks, and how they sound. */
export function AudioPanel(props: {
  choices: Choice[];
  preferences: PlayerPreferences;
  onChange(change: Partial<PlayerPreferences>): void;
  /** Milliseconds the sound is late on the device it plays on now. */
  delay: number;
  onDelay(milliseconds: number): void;
  onClose(): void;
}) {
  const { preferences: p, onChange, delay } = props;
  const setDelay = (value: number) => props.onDelay(clamp(value, -MAX_AUDIO_DELAY_MS, MAX_AUDIO_DELAY_MS));
  return (
    <PanelFrame title="Audio" onClose={props.onClose}>
      <PanelStepper
        label="Boost"
        value={p.gainDb ? `+${p.gainDb} dB` : 'Off'}
        onLess={() => onChange({ gainDb: clamp(p.gainDb - 1, 0, MAX_GAIN_DB) })}
        onMore={() => onChange({ gainDb: clamp(p.gainDb + 1, 0, MAX_GAIN_DB) })}
      />
      <PanelRow label="Night mode (lifts quiet speech)">
        {NIGHT_MODES.map(([mode, label]) => (
          <PanelChip key={mode} label={label} selected={p.nightMode === mode} onPress={() => onChange({ nightMode: mode })} />
        ))}
      </PanelRow>
      <PanelStepper
        label="Delay (kept for this speaker or headphones)"
        value={`${delay > 0 ? '+' : ''}${delay} ms`}
        onLess={() => setDelay(delay - DELAY_STEP)}
        onMore={() => setDelay(delay + DELAY_STEP)}
      />
      <Text className="font-t3-medium text-xs text-white/70">Track</Text>
      {props.choices.map((choice) => (
        <ChoiceRow key={choice.key} choice={choice} />
      ))}
      {props.choices.length === 0 ? <Text className="text-sm text-white/70">This video has one audio track.</Text> : null}
    </PanelFrame>
  );
}
