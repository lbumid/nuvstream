import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { haptic } from '@/shared/ui/haptics';
import { ChevronLeftIcon, Share2Icon, StarIcon, VolumeIcon, VolumeOffIcon } from '@/shared/ui/icons';
import type { TrailerPlayback } from '@/shared/services/youtube/use-trailer-playback';
import { TrailerPlayer } from '@/shared/services/youtube/trailer-player';
import { heroHeightFor } from '@/shared/ui/hero-carousel';
import { STAR, useColors } from '@/shared/theme/index';
import { DETAILS_TITLE_HEIGHT } from '@/shared/ui/skeleton/page-skeletons';
import { Pressable } from '@/shared/ui/pressable';

export function useBackdropHeight() {
  return heroHeightFor(useWindowDimensions().height);
}

export type Rating = { source: 'IMDb' | 'TMDB' | 'Rotten Tomatoes' | 'Metacritic'; value: string };

type Props = {
  title: string;
  backdropUri: string | null;
  logo?: { uri: string; aspect: number } | null;
  meta: (string | number | null | undefined)[];
  ageRating?: string | null;
  ratings?: Rating[];
  trailer?: { playback: TrailerPlayback; muted: boolean; toggleMute: () => void };
  onShare?: () => void;
  onOpenGallery?: () => void;
  onOpenTrailer?: () => void;
  showHeaderButtons?: boolean;
};

function NavButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="h-10 w-10 items-center justify-center rounded-full bg-black/60 active:opacity-80"
    >
      {children}
    </Pressable>
  );
}

export function DetailsHeroSection(props: Props) {
  const { title, backdropUri, logo, meta, ageRating, ratings = [], trailer, onOpenGallery, onOpenTrailer, showHeaderButtons = true } = props;
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const height = useBackdropHeight();
  const logoWidth = Math.min(width - 64, 300);
  const screen = (alpha: string) => `${colors.screen}${alpha}`;
  const trailerReady = trailer?.playback.status === 'ready' && Boolean(trailer.playback.stream);
  const handleLongPress = trailerReady ? (onOpenTrailer ?? onOpenGallery) : onOpenGallery;

  return (
    <View>
      <View style={{ width, height }} className="overflow-hidden bg-grouped-card">
        {backdropUri ? (
          <Image source={backdropUri} style={{ width: '100%', height: '100%' }} contentFit="cover" priority="high" transition={300} />
        ) : null}
        {/* The trailer takes over the backdrop once it has loaded. */}
        {trailerReady && trailer?.playback.stream ? (
          <View className="absolute bottom-0 left-0 right-0 top-0 bg-black" pointerEvents="none">
            <TrailerPlayer
              key={trailer.playback.stream.url}
              stream={trailer.playback.stream}
              muted={trailer.muted}
              loop
              autoPlay
              contentFit="cover"
              onPlayerError={trailer.playback.notifyPlayerError}
            />
          </View>
        ) : null}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 96 }}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[screen('00'), screen('66'), screen('d9'), screen('ff')]}
          locations={[0, 0.35, 0.75, 1]}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 200 }}
        />
        {/* Tap toggles trailer mute; long press opens the trailer sheet while playing, or the image gallery otherwise. */}
        {trailer || handleLongPress ? (
          <Pressable
            onPress={trailer ? trailer.toggleMute : undefined}
            onLongPress={
              handleLongPress
                ? () => {
                    haptic();
                    handleLongPress();
                  }
                : undefined
            }
            delayLongPress={350}
            accessibilityRole="button"
            accessibilityLabel={trailer ? (trailer.muted ? 'Unmute trailer' : 'Mute trailer') : 'Image gallery'}
            accessibilityHint={
              trailerReady && onOpenTrailer
                ? 'Long press to open trailer'
                : onOpenGallery
                  ? 'Long press to open image gallery'
                  : undefined
            }
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {showHeaderButtons ? (
          <View className="absolute left-4 right-4 flex-row items-center justify-between" style={{ top: insets.top + 8 }}>
            <NavButton label="Back" onPress={() => router.back()}>
              <ChevronLeftIcon size={22} color="#ffffff" />
            </NavButton>
            <View className="flex-row items-center gap-2">
              {trailer ? (
                <NavButton label={trailer.muted ? 'Unmute trailer' : 'Mute trailer'} onPress={trailer.toggleMute}>
                  {trailer.muted ? <VolumeOffIcon size={19} color="#ffffff" /> : <VolumeIcon size={19} color="#ffffff" />}
                </NavButton>
              ) : null}
              {props.onShare ? (
                <NavButton label="Share" onPress={props.onShare}>
                  <Share2Icon size={18} color="#ffffff" />
                </NavButton>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      <View className="-mt-8 px-4">
        {logo ? (
          <View className="mb-2 items-center justify-end" style={{ height: DETAILS_TITLE_HEIGHT }}>
            <Image
              source={logo.uri}
              style={{ width: logoWidth, height: Math.min(logoWidth / logo.aspect, DETAILS_TITLE_HEIGHT) }}
              contentFit="contain"
              accessibilityLabel={title}
            />
          </View>
        ) : (
          <View className="mb-2 justify-end" style={{ height: DETAILS_TITLE_HEIGHT }}>
            <Text numberOfLines={2} className="text-center font-t3-bold text-[28px] text-foreground">
              {title}
            </Text>
          </View>
        )}
        <View className="mt-3 min-h-5 flex-row flex-wrap items-center justify-center gap-x-3 gap-y-2">
          {meta.filter(Boolean).map((value, i) => (
            <Text key={i} className="font-t3-medium text-[13px] text-foreground-muted">
              {value}
            </Text>
          ))}
          {ageRating ? (
            <View className="rounded border border-input-border px-1.5">
              <Text className="font-t3-bold text-[11px] uppercase text-foreground">{ageRating}</Text>
            </View>
          ) : null}
          {ratings.map((rating) => (
            <View key={rating.source} accessibilityLabel={`${rating.source} ${rating.value}`} className="flex-row items-center gap-1">
              {rating.source === 'IMDb' ? (
                <View className="rounded bg-[#f5c518] px-1">
                  <Text className="font-t3-bold text-[10px] text-black">IMDb</Text>
                </View>
              ) : rating.source === 'TMDB' ? (
                <StarIcon size={12} color={STAR} fill={STAR} />
              ) : (
                <Text className="text-[11px]">{rating.source === 'Rotten Tomatoes' ? '🍅' : 'Ⓜ️'}</Text>
              )}
              <Text className="font-t3-bold text-[13px] text-foreground">{rating.value}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
