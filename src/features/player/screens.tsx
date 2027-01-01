import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PlayerInfo } from '@/shared/services/player/playback-session';

import { XIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';
import { IconButton } from './parts';

/** The title as its logo, or in words when there is none or it cannot be loaded. */
function useLogo(info: PlayerInfo) {
  const [failed, setFailed] = useState<string | null>(null);
  const logo = info.logoUrl && failed !== info.logoUrl ? info.logoUrl : null;
  return { logo, onError: () => setFailed(info.logoUrl ?? null) };
}

/**
 * NuvioMobile's opening screen, shown until the first frame: the backdrop under a darkening
 * gradient with the title's logo breathing over it. A torrent's progress fills the logo.
 */
export function OpeningScreen(props: {
  info: PlayerInfo;
  status: string;
  /** 0 to 1, for torrents. */
  progress: number | null;
  onClose(): void;
}) {
  const insets = useSafeAreaInsets();
  const appear = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const { logo, onError } = useLogo(props.info);
  const [logoWidth, setLogoWidth] = useState(0);
  const image = props.info.backdropUrl ?? props.info.posterUrl;

  useEffect(() => {
    const fade = Animated.timing(appear, { toValue: 1, duration: 700, delay: 400, easing: Easing.linear, useNativeDriver: true });
    const half = (toValue: number) => Animated.timing(scale, { toValue, duration: 2000, easing: Easing.linear, useNativeDriver: true });
    const breathe = Animated.loop(Animated.sequence([half(1.04), half(1)]));
    fade.start();
    breathe.start();
    return () => {
      fade.stop();
      breathe.stop();
    };
  }, [appear, scale]);

  const filling = props.progress !== null;
  const fraction = Math.min(1, Math.max(0, props.progress ?? 0));
  const animated = { opacity: appear, transform: [{ scale }] };

  return (
    <View style={StyleSheet.absoluteFill} className="items-center justify-center bg-black">
      {image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <View
        style={[
          StyleSheet.absoluteFill,
          { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.6) 35%, rgba(0,0,0,0.8) 70%, rgba(0,0,0,0.9) 100%)' },
        ]}
      />

      {logo ? (
        <Animated.View style={[{ width: 320, height: 150 }, filling ? null : animated]} onLayout={(e) => setLogoWidth(e.nativeEvent.layout.width)}>
          <Image source={{ uri: logo }} onError={onError} style={{ width: '100%', height: '100%', opacity: filling ? 0.25 : 1 }} resizeMode="contain" />
          {filling ? (
            <View className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: logoWidth * fraction }}>
              <Image source={{ uri: logo }} style={{ width: logoWidth, height: '100%' }} resizeMode="contain" />
            </View>
          ) : null}
        </Animated.View>
      ) : (
        <Animated.Text style={animated} className="px-12 text-center font-t3-bold text-4xl text-white" numberOfLines={2}>
          {props.info.title}
        </Animated.Text>
      )}

      {/* Held below the middle, so the logo does not move when the status changes. */}
      <View pointerEvents="none" className="absolute inset-x-12 bottom-10 items-center gap-3">
        {logo ? null : <ActivityIndicator color="#ffffff" />}
        {props.info.episodeLine ? <Text className="font-t3-medium text-base text-white">{props.info.episodeLine}</Text> : null}
        <Text className="text-center font-t3-medium text-sm text-white/70" numberOfLines={2}>
          {props.status}
        </Text>
        {filling && !logo ? (
          <View className="h-1 w-60 overflow-hidden rounded-full bg-white/20">
            <View className="h-full bg-white/85" style={{ width: `${fraction * 100}%` }} />
          </View>
        ) : null}
      </View>

      <View className="absolute rounded-full bg-black/30" style={{ right: 24 + insets.right, top: 16 + insets.top }}>
        <IconButton icon={XIcon} label="Close player" onPress={props.onClose} />
      </View>
    </View>
  );
}

/** Shown after a while on pause: what you are watching, over the frame. */
export function PauseScreen({ info, provider, onPress }: { info: PlayerInfo; provider: string; onPress(): void }) {
  const { logo, onError } = useLogo(info);
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [appear]);
  // "S1 E2 • Name" is shown on two lines.
  const [code, episodeTitle] = info.episodeLine?.split(' • ') ?? [];

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: appear }]}>
      <Pressable
        style={[
          StyleSheet.absoluteFill,
          { experimental_backgroundImage: 'linear-gradient(to right, rgba(0,0,0,0.85), rgba(0,0,0,0.45), rgba(0,0,0,0))' },
        ]}
        className="justify-end px-14 pb-14"
        onPress={onPress}
        accessibilityLabel="Show controls"
      >
        <View style={{ maxWidth: '62%' }}>
          <Text className="font-t3-regular text-base" style={{ color: '#b8b8b8' }}>
            You&apos;re watching
          </Text>
          {logo ? (
            <Image source={{ uri: logo }} onError={onError} className="mt-3 h-20 w-72" resizeMode="contain" accessibilityLabel={info.title} />
          ) : (
            <Text className="mt-2 font-t3-bold text-4xl text-white" numberOfLines={2}>
              {info.title}
            </Text>
          )}
          <Text className="mt-2 font-t3-regular text-base" style={{ color: '#cccccc' }}>
            {code ?? [info.year, provider].filter(Boolean).join(' • ')}
          </Text>
          {episodeTitle ? (
            <Text className="mt-2 font-t3-medium text-lg text-white" numberOfLines={2}>
              {episodeTitle}
            </Text>
          ) : null}
          {info.description ? (
            <Text className="mt-3 font-t3-regular text-sm leading-5" style={{ color: '#d6d6d6' }} numberOfLines={3}>
              {info.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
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
