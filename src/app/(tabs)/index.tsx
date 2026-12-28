import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UpdateCard } from '@/shared/ui/app-update';
import { ProfileHeaderButton } from '@/shared/ui/profile-button';

import { ContinueWatchingSection } from './_components/continue-watching-section';
import { HomeHeroSection } from './_components/home-hero-section';
import { HomeRowSection } from './_components/home-row-section';
import { SavedListsSection } from './_components/saved-lists-section';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <HomeHeroSection />
        <View className="absolute right-4" style={{ top: insets.top + 8 }}>
          <ProfileHeaderButton />
        </View>
        <View className="px-4 pt-3">
          <UpdateCard />
        </View>
        <ContinueWatchingSection />
        <SavedListsSection />
        <HomeRowSection title="Trending" section="trending" mediaType="movie" />
        <HomeRowSection title="Popular - Movies" section="popular" mediaType="movie" />
        <HomeRowSection title="Popular - Series" section="popular" mediaType="tv" />
        <HomeRowSection title="Top Rated" section="topRated" mediaType="movie" />
      </ScrollView>
    </View>
  );
}
