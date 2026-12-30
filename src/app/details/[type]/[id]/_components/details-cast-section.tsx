import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogCastMember } from '@/shared/services/metadata/catalog.types';
import { initials } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { PosterRow } from '@/shared/ui/poster-row';

const CARD_WIDTH = 114;
const CARD_HEIGHT = Math.round(CARD_WIDTH * 1.5);

/** Horizontal cast cards in 2:3 poster ratio; tapping one opens the person's page. */
export function DetailsCastSection({ cast }: { cast: CatalogCastMember[] }) {
  return (
    <View className="px-4">
      <PosterRow>
        {cast.slice(0, 16).map((member) => {
          const photo = tmdbImageUrl(member.profile_path, 'w342');
          return (
            <Pressable
              key={member.id}
              onPress={() => router.push(routes.person(member.id))}
              accessibilityRole="button"
              accessibilityLabel={`${member.name} as ${member.character || 'cast'}`}
              style={{ width: CARD_WIDTH }}
              className="active:opacity-80"
            >
              <View
                style={{ width: CARD_WIDTH, height: CARD_HEIGHT }}
                className="items-center justify-center overflow-hidden rounded-[14px] border border-border bg-grouped-card"
              >
                {photo ? (
                  <Image source={photo} transition={200} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                ) : (
                  <Text className="font-t3-bold text-2xl text-foreground-muted">{initials(member.name)}</Text>
                )}
              </View>
              <Text numberOfLines={1} className="mt-1.5 font-t3-medium text-[13px] text-foreground">
                {member.name}
              </Text>
              <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-xs text-foreground-muted">
                {member.character || 'Cast'}
              </Text>
            </Pressable>
          );
        })}
      </PosterRow>
    </View>
  );
}
