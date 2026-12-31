import { View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileHeaderButton } from '@/shared/ui/profile-button';

import { ContinueWatchingSection } from '@/features/home/continue-watching-section';
import { HomeHeroSection } from '@/features/home/home-hero-section';
import { HomeRowSection } from '@/features/home/home-row-section';
import { SavedListsSection } from '@/features/home/saved-lists-section';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  return (
    <View className="flex-1 bg-screen">
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        <HomeHeroSection scrollY={scrollY} />
        <View className="absolute right-4" style={{ top: insets.top + 8, zIndex: 10 }}>
          <ProfileHeaderButton />
        </View>
        <ContinueWatchingSection />
        <SavedListsSection />
        <HomeRowSection title="Trending" section="trending" mediaType="movie" />
        <HomeRowSection title="Popular - Movies" section="popular" mediaType="movie" />
        <HomeRowSection title="Popular - Series" section="popular" mediaType="tv" />
        <HomeRowSection title="Top Rated" section="topRated" mediaType="movie" />
      </Animated.ScrollView>
    </View>
  );
}
