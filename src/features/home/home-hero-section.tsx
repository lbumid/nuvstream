import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSection } from '@/shared/services/metadata/hooks';
import { Button, Notice } from '@/shared/ui/controls';
import { HeroCarousel, useHeroHeight } from '@/shared/ui/hero-carousel';
import { HeroSkeleton } from '@/shared/ui/skeleton/page-skeletons';

export function HomeHeroSection({ scrollY }: { scrollY?: SharedValue<number> }) {
  const trending = useSection('trending', 'movie');
  const height = useHeroHeight();
  const insets = useSafeAreaInsets();

  if (trending.isPending) return <HeroSkeleton height={height} />;
  if (trending.isError) {
    return (
      <View className="gap-3 px-4 pb-6" style={{ paddingTop: insets.top + 24 }}>
        <Notice text={trending.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void trending.refetch()} />
      </View>
    );
  }
  return <HeroCarousel items={trending.data} mediaType="movie" scrollY={scrollY} />;
}
