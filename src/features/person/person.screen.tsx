import { router } from 'expo-router';
import { Text, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CollapsibleHeader, HEADER_CONTENT_HEIGHT } from '@/shared/ui/collapsible-header';
import { UserXIcon } from '@/shared/ui/icons';
import { routes } from '@/shared/navigation/routes';
import { usePersonProfile } from '@/shared/services/metadata/hooks';
import { filmography } from '@/shared/services/metadata/metadata.utils';
import { Button } from '@/shared/ui/controls';
import { PersonSkeleton } from '@/shared/ui/skeleton/page-skeletons';
import { useColors } from '@/shared/theme/index';

import { PersonHero } from './person-hero';
import { PersonShelves } from './person-shelves';

export function PersonScreen({ personId }: { personId: number }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const { person, credits, externalIds, isLoading, isError } = usePersonProfile(personId);

  if (isError) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-screen px-6">
        <UserXIcon size={48} color={colors.foreground} />
        <Text className="font-t3-bold text-xl text-foreground">Artist Not Found</Text>
        <Text className="text-center font-t3-regular text-sm text-foreground-muted">
          The requested artist profile could not be loaded.
        </Text>
        <Button label="Return to Home" onPress={() => router.replace(routes.home())} />
      </View>
    );
  }
  if (isLoading || !person) return <PersonSkeleton />;

  const titles = filmography(credits, 'all', 'popularity').length;

  return (
    <View className="flex-1 bg-screen">
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 + insets.bottom }}
        scrollEventThrottle={16}
        onScroll={onScroll}
      >
        <PersonHero
          person={person}
          externalIds={externalIds}
          creditsCount={titles}
          topPadding={insets.top + HEADER_CONTENT_HEIGHT + 8}
        />
        <PersonShelves credits={credits} />
        <View className="mt-7">
          <Button label="See all titles and photos" variant="secondary" onPress={() => router.push(routes.personAll(personId))} />
        </View>
      </Animated.ScrollView>
      <CollapsibleHeader title={person.name} scrollY={scrollY} collapseStart={32} collapseEnd={120} />
    </View>
  );
}
