import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ArrowLeftIcon, CalendarDaysIcon, ChevronDownIcon, ChevronUpIcon, FilmIcon, type Icon, MapPinIcon, StarIcon } from '@/shared/ui/icons';
import type { CatalogPerson, CatalogPersonExternalIds } from '@/shared/services/metadata/catalog.types';
import { ageOn, initials } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { useColors } from '@/shared/theme/index';

import { ImageViewer } from './image-viewer';

function socials(ids: CatalogPersonExternalIds | null): [string, string][] {
  const links: [string, string | null | undefined, (id: string) => string][] = [
    ['IMDb', ids?.imdb_id, (id) => `https://www.imdb.com/name/${id}/`],
    ['Instagram', ids?.instagram_id, (id) => `https://www.instagram.com/${id}/`],
    ['X', ids?.twitter_id, (id) => `https://x.com/${id}`],
    ['Facebook', ids?.facebook_id, (id) => `https://www.facebook.com/${id}`],
  ];
  return links.flatMap(([label, id, url]) => (id ? [[label, url(encodeURIComponent(id))] as [string, string]] : []));
}

function Chip({ icon: ActionIcon, text }: { icon: Icon; text: string }) {
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-1 rounded-lg border border-border bg-card px-2 py-1">
      <ActionIcon size={11} color={colors.primary} />
      <Text numberOfLines={1} className="font-t3-medium text-[10px] text-foreground">
        {text}
      </Text>
    </View>
  );
}

type Props = { person: CatalogPerson; externalIds: CatalogPersonExternalIds | null; creditsCount: number };

export function PersonHero({ person, externalIds, creditsCount }: Props) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const portrait = tmdbImageUrl(person.profile_path, 'w500');

  const end = person.deathday ?? new Date().toISOString().slice(0, 10);
  const age = person.birthday ? ageOn(person.birthday, end) : null;
  const ageLabel =
    age === null
      ? null
      : person.deathday
        ? `${age} yrs old (${person.birthday!.slice(0, 4)}–${person.deathday.slice(0, 4)})`
        : `${age} years old`;

  return (
    <LinearGradient
      colors={[`${colors.primary}1f`, `${colors.screen}00`]}
      style={{ marginHorizontal: -16, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 }}
    >
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" className="flex-row items-center gap-1.5 self-start py-2 active:opacity-70">
        <ArrowLeftIcon size={16} color={colors.muted} />
        <Text className="font-t3-medium text-xs text-foreground-muted">Back</Text>
      </Pressable>

      <View className="mt-2 flex-row gap-4">
        <Pressable
          onPress={() => setViewing(0)}
          disabled={!portrait}
          accessibilityRole="imagebutton"
          accessibilityLabel={`Photo of ${person.name}`}
          className="h-48 w-32 items-center justify-center overflow-hidden rounded-2xl border-2 border-primary bg-grouped-card active:opacity-90"
        >
          {portrait ? (
            <Image source={portrait} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
          ) : (
            <Text className="font-t3-bold text-3xl text-foreground">{initials(person.name)}</Text>
          )}
        </Pressable>
        <View className="flex-1 gap-2">
          <View className="flex-row items-center gap-1 self-start rounded-full bg-update px-2.5 py-1">
            <StarIcon size={10} color={colors.primary} fill={colors.primary} />
            <Text className="font-t3-bold text-[10px] uppercase text-update-foreground">
              {person.known_for_department || 'Artist'}
            </Text>
          </View>
          <Text numberOfLines={2} className="font-t3-bold text-2xl text-foreground">
            {person.name}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {ageLabel ? <Chip icon={CalendarDaysIcon} text={ageLabel} /> : null}
            {person.place_of_birth ? <Chip icon={MapPinIcon} text={person.place_of_birth} /> : null}
            {creditsCount > 0 ? <Chip icon={FilmIcon} text={`${creditsCount} credits`} /> : null}
          </View>
        </View>
      </View>

      <View className="mt-4 flex-row flex-wrap gap-2">
        {socials(externalIds).map(([label, url]) => (
          <Pressable
            key={label}
            onPress={() => void WebBrowser.openBrowserAsync(url)}
            accessibilityRole="link"
            className="rounded-lg border border-border bg-card px-3 py-1.5 active:opacity-80"
          >
            <Text className="font-t3-bold text-xs text-primary-text">{label}</Text>
          </Pressable>
        ))}
      </View>

      {person.biography.trim() ? (
        <View className="mt-4">
          <Text numberOfLines={expanded ? undefined : 4} className="font-t3-regular text-sm leading-relaxed text-foreground-muted">
            {person.biography}
          </Text>
          {person.biography.length > 300 ? (
            <Pressable onPress={() => setExpanded((v) => !v)} className="mt-1.5 flex-row items-center gap-1 self-start active:opacity-70">
              <Text className="font-t3-bold text-xs text-primary-text">{expanded ? 'Show Less' : 'Read Full Biography'}</Text>
              {expanded ? <ChevronUpIcon size={13} color={colors.primary} /> : <ChevronDownIcon size={13} color={colors.primary} />}
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <ImageViewer uris={portrait ? [portrait] : []} index={viewing} onClose={() => setViewing(null)} />
    </LinearGradient>
  );
}
