import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/shared/ui/back-button';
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
    <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-3 px-4 py-2">
        <BackButton />
        <Text numberOfLines={1} className="flex-1 font-t3-bold text-xl text-foreground">
          {person.name}
        </Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 }}>
        <PersonHero person={person} externalIds={externalIds} creditsCount={titles} />
        <PersonShelves credits={credits} />
        <View className="mt-7">
          <Button label="See all titles and photos" variant="secondary" onPress={() => router.push(routes.personAll(personId))} />
        </View>
      </ScrollView>
    </View>
  );
}
