import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogCastMember } from '@/shared/services/metadata/catalog.types';
import { initials } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterRow } from '@/shared/ui/poster-row';

/** The people in a title; tapping one opens their page. */
export function DetailsCastSection({ cast }: { cast: CatalogCastMember[] }) {
  return (
    <View className="px-4">
      <PosterRow>
        {cast.slice(0, 16).map((member) => {
          const photo = tmdbImageUrl(member.profile_path, 'w185');
          return (
            <Pressable
              key={member.id}
              onPress={() => router.push(routes.person(member.id))}
              accessibilityRole="button"
              accessibilityLabel={`${member.name} as ${member.character || 'cast'}`}
              className="w-[84px] items-center active:opacity-80"
            >
              <View className="h-[78px] w-[78px] items-center justify-center overflow-hidden rounded-full bg-grouped-card">
                {photo ? (
                  <Image source={photo} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                ) : (
                  <Text className="font-t3-bold text-lg text-foreground">{initials(member.name)}</Text>
                )}
              </View>
              <Text numberOfLines={1} className="mt-1.5 text-center font-t3-medium text-xs text-foreground">
                {member.name}
              </Text>
              <Text numberOfLines={1} className="text-center font-t3-regular text-[11px] text-foreground-muted">
                {member.character || 'Cast'}
              </Text>
            </Pressable>
          );
        })}
      </PosterRow>
    </View>
  );
}
