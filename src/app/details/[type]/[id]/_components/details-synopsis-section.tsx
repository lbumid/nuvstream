import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

type Props = { overview?: string | null; director?: string | null; writer?: string | null };

export function DetailsSynopsisSection({ overview, director, writer }: Props) {
  const [expanded, setExpanded] = useState(false);
  const credits = [
    ['Director', director],
    ['Writer', writer],
  ].filter(([, name]) => name);
  if (!overview && credits.length === 0) return null;

  return (
    <View className="px-4">
      {overview ? (
        <View className="mt-4">
          <Text numberOfLines={expanded ? undefined : 3} className="font-t3-regular text-sm leading-5 text-foreground-muted">
            {overview}
          </Text>
          {overview.length > 180 ? (
            <Pressable onPress={() => setExpanded((v) => !v)} className="mt-1.5 self-start py-0.5 active:opacity-70">
              <Text className="font-t3-bold text-xs text-primary-text">{expanded ? 'Show less' : 'Read more'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {credits.length > 0 ? (
        <View className="mt-3 flex-row flex-wrap items-center gap-x-4 gap-y-1">
          {credits.map(([role, name]) => (
            <Text key={role} className="font-t3-regular text-xs text-foreground-muted">
              {`${role}: `}
              <Text className="font-t3-bold text-foreground">{name}</Text>
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
