import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogCrewMember } from '@/shared/services/metadata/catalog.types';
import { Pressable } from '@/shared/ui/pressable';

type Props = {
  overview?: string | null;
  directors?: CatalogCrewMember[];
  writers?: CatalogCrewMember[];
  /** Plain fallback text when TMDB crew IDs are unavailable (e.g. OMDb). */
  director?: string | null;
  writer?: string | null;
};

function CreditRow({
  role,
  people,
  fallback,
}: {
  role: string;
  people: CatalogCrewMember[];
  fallback?: string | null;
}) {
  if (people.length === 0 && !fallback) return null;
  return (
    <View className="flex-row flex-wrap items-center">
      <Text className="font-t3-regular text-xs text-foreground-muted">{`${role}: `}</Text>
      {people.length > 0 ? (
        people.map((person, index) => (
          <Pressable
            key={`${role}-${person.id}`}
            onPress={() => router.push(routes.person(person.id))}
            accessibilityRole="button"
            accessibilityLabel={`Open ${person.name}`}
            className="active:opacity-70"
          >
            <Text className="font-t3-bold text-xs text-foreground underline">
              {index < people.length - 1 ? `${person.name}, ` : person.name}
            </Text>
          </Pressable>
        ))
      ) : (
        <Text className="font-t3-bold text-xs text-foreground">{fallback}</Text>
      )}
    </View>
  );
}

export function DetailsSynopsisSection({ overview, directors = [], writers = [], director, writer }: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasCredits = directors.length > 0 || writers.length > 0 || Boolean(director || writer);
  if (!overview && !hasCredits) return null;

  return (
    <View className="px-4">
      {hasCredits ? (
        <View className="mt-4 gap-1.5">
          <CreditRow role="Director" people={directors} fallback={director} />
          <CreditRow role="Writer" people={writers} fallback={writer} />
        </View>
      ) : null}
      {overview ? (
        <View className="mt-3">
          <Text numberOfLines={expanded ? undefined : 3} className="font-t3-regular text-sm leading-5 text-foreground-muted">
            {overview}
          </Text>
          {overview.length > 180 ? (
            <Pressable onPress={() => setExpanded((v) => !v)} className="mt-1.5 self-start py-0.5 active:opacity-70">
              <Text className="font-t3-bold text-xs text-primary-text">{expanded ? 'Show less' : 'Show more'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
