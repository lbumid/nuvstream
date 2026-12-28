import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { PlayerInfo } from '@/features/player/playbackSession';

import { XIcon } from '../icons';
import { IconButton } from './parts';

function Backdrop({ info }: { info: PlayerInfo }) {
  const image = info.backdropUrl ?? info.posterUrl;
  return (
    <>
      {image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.65)' }]} />
    </>
  );
}

/** Shown until the first frame: the artwork, a pulsing title and what is happening. */
export function OpeningScreen(props: {
  info: PlayerInfo;
  status: string;
  /** 0 to 1, for torrents. */
  progress: number | null;
  onClose(): void;
}) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.45, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={StyleSheet.absoluteFill} className="items-center justify-center gap-5 bg-black px-12">
      <Backdrop info={props.info} />
      <Animated.Text style={{ opacity: pulse }} className="text-center font-t3-bold text-3xl text-white">
        {props.info.title}
      </Animated.Text>
      <ActivityIndicator color="#ffffff" />
      <Text className="text-center font-t3-medium text-sm text-white">{props.status}</Text>
      {props.progress === null ? null : (
        <View className="h-1 w-56 overflow-hidden rounded-full bg-white/25">
          <View className="h-full bg-white" style={{ width: `${Math.min(100, props.progress * 100)}%` }} />
        </View>
      )}
      <View className="absolute right-6 top-4">
        <IconButton icon={XIcon} label="Close player" onPress={props.onClose} />
      </View>
    </View>
  );
}

/** Shown after a while on pause, once the controls are hidden. */
export function PauseScreen({ info, provider, onPress }: { info: PlayerInfo; provider: string; onPress(): void }) {
  return (
    <Pressable style={StyleSheet.absoluteFill} className="justify-center px-16" onPress={onPress} accessibilityLabel="Show controls">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.75)' }]} />
      <View className="max-w-xl gap-2">
        <Text className="font-t3-regular text-sm text-white/70">You&apos;re watching</Text>
        <Text className="font-t3-bold text-3xl text-white" numberOfLines={2}>
          {info.title}
        </Text>
        <Text className="font-t3-medium text-base text-white/80">{info.episodeLine ?? provider}</Text>
        {info.description ? (
          <Text className="font-t3-regular text-sm leading-5 text-white/70" numberOfLines={4}>
            {info.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function ErrorScreen(props: {
  message: string;
  onBack(): void;
  onNext: (() => void) | null;
  onReport?: (() => void) | null;
}) {
  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} className="rounded-full bg-white/15 px-6 py-3">
      <Text className="font-t3-medium text-sm text-white">{label}</Text>
    </Pressable>
  );
  return (
    <View style={StyleSheet.absoluteFill} className="items-center justify-center gap-4 bg-black px-12">
      <Text className="font-t3-bold text-xl text-white">Playback error</Text>
      <Text className="text-center font-t3-regular text-sm text-white/70" numberOfLines={4}>
        {props.message}
      </Text>
      <View className="flex-row flex-wrap justify-center gap-3">
        {props.onNext ? button('Try next source', props.onNext) : null}
        {props.onReport ? button('Send to AI Agent', props.onReport) : null}
        {button('Go back', props.onBack)}
      </View>
    </View>
  );
}
