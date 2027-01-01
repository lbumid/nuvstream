// The pieces NuvioMobile lays over the video while it plays.
import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, PanResponder, Text, View } from 'react-native';

import type { ParentalWarning } from '@/shared/services/player/parental-guide';
import { useColors } from '@/shared/theme/index';

import { type Icon, PlayIcon, SkipForwardIcon, XIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

const ROW_HEIGHT = 18;

/** Content warnings: a line grows, the rows follow one by one, and it all leaves again. */
export function ParentalGuide({ warnings, onDone }: { warnings: ParentalWarning[]; onDone(): void }) {
  const line = useRef(new Animated.Value(0)).current;
  const rows = useRef(warnings.map(() => new Animated.Value(0))).current;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, useNativeDriver: true });
    const animation = Animated.sequence([
      to(line, 1, 400),
      Animated.stagger(80, rows.map((row) => to(row, 1, 200))),
      Animated.delay(5000),
      Animated.stagger(60, [...rows].reverse().map((row) => to(row, 0, 150))),
      to(line, 0, 300),
    ]);
    animation.start(({ finished }) => finished && done.current());
    return () => animation.stop();
  }, [line, rows]);

  return (
    <View pointerEvents="none" className="absolute left-8 top-6 flex-row gap-2.5">
      <Animated.View
        className="w-[3px] rounded-full bg-primary"
        style={{ height: warnings.length * ROW_HEIGHT, transform: [{ scaleY: line }], transformOrigin: 'top' }}
      />
      <View>
        {warnings.map((warning, i) => (
          <Animated.Text
            key={warning.label}
            style={{ opacity: rows[i] ?? 1, height: ROW_HEIGHT, textShadowColor: '#000000', textShadowRadius: 4 }}
            className="font-t3-medium text-xs text-white"
          >
            {warning.label}
            <Text className="text-white/60">{` · ${warning.severity}`}</Text>
          </Animated.Text>
        ))}
      </View>
    </View>
  );
}

/** Follows a rightward swipe and calls `onDismiss` when it goes far enough. */
function useSwipeAway(onDismiss: () => void) {
  const x = useRef(new Animated.Value(0)).current;
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const responder = useRef(
    PanResponder.create({
      // Taps stay with the buttons inside; only a clear sideways drag is taken over.
      onMoveShouldSetPanResponder: (_, { dx, dy }) => dx > 12 && dx > Math.abs(dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx }) => x.setValue(Math.max(0, dx)),
      onPanResponderRelease: (_, { dx }) => {
        if (dx >= 60) dismiss.current();
        else Animated.timing(x, { toValue: 0, duration: 160, useNativeDriver: true }).start();
      },
    }),
  ).current;
  return { style: { transform: [{ translateX: x }] }, handlers: responder.panHandlers };
}

const AUTO_HIDE_MS = 10_000;

/** "Skip Intro" and friends. It hides itself after ten seconds unless the controls are up. */
export function SkipButton(props: { label: string; bottom: number; left: number; countdown: boolean; onSkip(): void; onDismiss(): void }) {
  const colors = useColors();
  const progress = useRef(new Animated.Value(0)).current;
  const swipe = useSwipeAway(props.onDismiss);
  const dismiss = useRef(props.onDismiss);
  dismiss.current = props.onDismiss;

  useEffect(() => {
    progress.setValue(0);
    if (!props.countdown) return;
    const animation = Animated.timing(progress, { toValue: 1, duration: AUTO_HIDE_MS, easing: Easing.linear, useNativeDriver: true });
    animation.start(({ finished }) => finished && dismiss.current());
    return () => animation.stop();
  }, [props.countdown, props.label, progress]);

  return (
    <Animated.View
      {...swipe.handlers}
      style={[{ position: 'absolute', bottom: props.bottom, left: props.left }, swipe.style]}
    >
      <Pressable accessibilityRole="button" onPress={props.onSkip} className="overflow-hidden rounded-2xl bg-primary">
        <View className="flex-row items-center gap-2 px-4 py-3">
          <SkipForwardIcon size={20} color={colors.primaryForeground} />
          <Text className="font-t3-medium text-sm text-primary-foreground">{props.label}</Text>
        </View>
        <View className="h-[3px] bg-black/15">
          {props.countdown ? (
            <Animated.View className="h-full bg-black/50" style={{ transform: [{ scaleX: progress }], transformOrigin: 'left' }} />
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Pill(props: { icon: Icon; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} className="flex-row items-center gap-1 rounded-full border border-white/20 px-2.5 py-1.5">
      <props.icon size={13} color="#ffffff" />
      <Text className="font-t3-medium text-xs text-white">{props.label}</Text>
    </Pressable>
  );
}

/** The next episode, bottom right near the end. Swipe it away to the right. */
export function NextEpisodeCard(props: {
  title: string;
  imageUrl: string | null;
  /** "Finding a source…" or the countdown. */
  status: string | null;
  stillWatching: boolean;
  bottom: number;
  right: number;
  onPlay(): void;
  onDismiss(): void;
}) {
  const swipe = useSwipeAway(props.onDismiss);
  return (
    <Animated.View
      {...swipe.handlers}
      style={[{ position: 'absolute', bottom: props.bottom, right: props.right }, swipe.style]}
    >
      <Pressable
        onPress={props.onPlay}
        accessibilityLabel={`Play ${props.title}`}
        className="flex-row items-center gap-2 rounded-2xl border border-white/10 p-2"
        style={{ backgroundColor: 'rgba(25,25,25,0.92)', maxWidth: props.stillWatching ? 420 : 340 }}
      >
        <View className="h-11 w-20 overflow-hidden rounded-lg bg-white/10">
          {props.imageUrl ? <Image source={{ uri: props.imageUrl }} className="h-full w-full" /> : null}
        </View>
        <View className="shrink gap-0.5">
          <Text className="font-t3-medium text-[10px] text-white/80">{props.stillWatching ? 'Are you still watching?' : 'Next episode'}</Text>
          <Text className="font-t3-bold text-xs text-white" numberOfLines={1}>
            {props.title}
          </Text>
          {props.status ? (
            <Text className="font-t3-regular text-[10px] text-white/80" numberOfLines={1}>
              {props.status}
            </Text>
          ) : null}
        </View>
        <Pill icon={PlayIcon} label="Play" onPress={props.onPlay} />
        {props.stillWatching ? <Pill icon={XIcon} label="Exit" onPress={props.onDismiss} /> : null}
      </Pressable>
    </Animated.View>
  );
}

/** What a gesture or button just did, at the top of the screen. */
export function FeedbackPill({ icon: PillIcon, text, color }: { icon?: Icon; text: string; color?: string }) {
  return (
    <View className="flex-row items-center gap-2 rounded-full bg-black/75 py-2 pl-2 pr-4">
      {PillIcon ? (
        <View className="h-7 w-7 items-center justify-center rounded-full bg-white/15">
          <PillIcon size={16} color="#ffffff" />
        </View>
      ) : (
        <View className="h-7 w-2" />
      )}
      <Text className="font-t3-bold text-sm text-white" style={color ? { color } : undefined}>
        {text}
      </Text>
    </View>
  );
}
