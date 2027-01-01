import { View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useNavBarInset, useNavBarScroll } from '@/shared/ui/nav-bar-state';
import { ProfileHeaderButton } from '@/shared/ui/profile-button';

import { AddonRails } from '@/features/home/addon-rails';
import { ContinueWatchingSection } from '@/features/home/continue-watching-section';
import { ExitConfirm } from '@/features/home/exit-confirm';
import { HomeHeroSection } from '@/features/home/home-hero-section';
import { HomeRowSection } from '@/features/home/home-row-section';
import { SavedListsSection } from '@/features/home/saved-lists-section';
import { type HomeSectionId, useLayoutStore } from '@/shared/state/use-layout-store';

const SECTIONS: Record<HomeSectionId, () => React.ReactElement> = {
  continueWatching: () => <ContinueWatchingSection />,
  collections: () => <SavedListsSection />,
  trending: () => <HomeRowSection title="Trending" section="trending" mediaType="movie" />,
  popularMovies: () => <HomeRowSection title="Popular - Movies" section="popular" mediaType="movie" />,
  popularSeries: () => <HomeRowSection title="Popular - Series" section="popular" mediaType="tv" />,
  topRated: () => <HomeRowSection title="Top Rated" section="topRated" mediaType="movie" />,
};

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { hero, sectionOrder, hiddenSections } = useLayoutStore();
  const scrollY = useSharedValue(0);
  const navInset = useNavBarInset();
  const navScroll = useNavBarScroll();
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
      scheduleOnRN(navScroll, event);
    },
  });
  return (
    <View className="flex-1 bg-screen">
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        // Without the hero, the rows start below the profile button.
        contentContainerStyle={{ paddingTop: hero ? 0 : insets.top + 56, paddingBottom: 32 + navInset }}
        showsVerticalScrollIndicator={false}
      >
        {hero ? <HomeHeroSection scrollY={scrollY} /> : null}
        <View className="absolute right-4" style={{ top: insets.top + 8, zIndex: 10 }}>
          <ProfileHeaderButton />
        </View>
        {sectionOrder
          .filter((id) => !hiddenSections.includes(id))
          .map((id) => {
            const Section = SECTIONS[id];
            return <Section key={id} />;
          })}
        <AddonRails />
      </Animated.ScrollView>
      <ExitConfirm />
    </View>
  );
}
