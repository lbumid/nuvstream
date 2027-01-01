import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';

import { haptic } from '@/shared/ui/haptics';
import { routes } from '@/shared/navigation/routes';
import { FAVORITES_ID } from '@/shared/services/library/lists.repository';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { useLayoutStore } from '@/shared/state/use-layout-store';
import { hasTitle, useListsStore } from '@/shared/state/use-lists-store';
import { useWatched } from '@/shared/state/use-watched';
import { useColors } from '@/shared/theme/index';
import { AddToListSheet } from '@/features/details/add-to-list.sheet';
import { BookmarkIcon, EyeIcon, EyeOffIcon, type Icon, PlusIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

export type MenuTitle = {
  titleId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string | null;
  year: string | null;
};

export const menuTitle = (item: CatalogItem, mediaType: MediaType): MenuTitle => ({
  titleId: item.id,
  mediaType,
  title: titleOf(item),
  posterPath: item.poster_path ?? null,
  year: yearOf(item) || null,
});

/** A mounted View, which can be measured. */
export type ViewRef = ComponentRef<typeof View>;

type Rect = { x: number; y: number; width: number; height: number };

const useMenuStore = create<{ open: { title: MenuTitle; from: Rect } | null }>(() => ({ open: null }));

/** Lifts the pressed card off the screen and shows what can be done with its title. */
export function openTitleMenu(title: MenuTitle, card: ViewRef | null) {
  haptic();
  card?.measureInWindow((x, y, width, height) => useMenuStore.setState({ open: { title, from: { x, y, width, height } } }));
}

/** Drawn once, above every screen. */
export function TitleMenuHost() {
  const open = useMenuStore((s) => s.open);
  const [listing, setListing] = useState<MenuTitle | null>(null);
  return (
    <>
      {open ? <TitleMenu {...open} onManageLists={setListing} /> : null}
      {listing ? <AddToListSheet item={listing} onClose={() => setListing(null)} /> : null}
    </>
  );
}

const DURATION = 260;
const ROW_HEIGHT = 56;
/** Title, year, the three actions and the gaps between them. */
const BELOW_POSTER = 76 + ROW_HEIGHT * 3;

function TitleMenu({ title, from, onManageLists }: { title: MenuTitle; from: Rect; onManageLists: (title: MenuTitle) => void }) {
  const colors = useColors();
  const { lists, load, setMember } = useListsStore();
  const [watched, toggleWatched] = useWatched(title);
  // Where this overlay sits in the window, so the card's position can be read against it.
  const [frame, setFrame] = useState<Rect | null>(null);
  const [root, setRoot] = useState<ViewRef | null>(null);
  const progress = useSharedValue(0);
  const cardRadius = useLayoutStore((s) => s.posterRadius);
  const favorite = hasTitle(lists.find((l) => l.id === FAVORITES_ID), title);
  const image = tmdbImageUrl(title.posterPath, 'w500');

  useEffect(() => void load(), [load]);

  const ready = frame !== null;
  useEffect(() => {
    if (ready) progress.set(withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }));
  }, [ready, progress]);

  const unmount = () => useMenuStore.setState({ open: null });
  const close = () => {
    progress.set(
      withTiming(0, { duration: DURATION - 60 }, (done) => {
        if (done) scheduleOnRN(unmount);
      }),
    );
  };

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  });

  const posterWidth = frame ? Math.min(frame.width * 0.6, (frame.height - BELOW_POSTER - 120) / 1.5) : 0;
  const to = frame
    ? {
        x: (frame.width - posterWidth) / 2,
        y: (frame.height - posterWidth * 1.5 - BELOW_POSTER) / 2,
        width: posterWidth,
        height: posterWidth * 1.5,
      }
    : from;
  const start = { ...from, x: from.x - (frame?.x ?? 0), y: from.y - (frame?.y ?? 0) };

  const fade = useAnimatedStyle(() => ({ opacity: progress.value }));
  const poster = useAnimatedStyle(() => ({
    left: interpolate(progress.value, [0, 1], [start.x, to.x]),
    top: interpolate(progress.value, [0, 1], [start.y, to.y]),
    width: interpolate(progress.value, [0, 1], [start.width, to.width]),
    height: interpolate(progress.value, [0, 1], [start.height, to.height]),
    borderRadius: interpolate(progress.value, [0, 1], [cardRadius, 24]),
  }));
  const rise = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [32, 0]) }],
  }));

  const actions: { label: string; icon: Icon; onPress: () => void }[] = [
    {
      label: favorite ? 'Remove from favorites' : 'Add to favorites',
      icon: BookmarkIcon,
      onPress: () => void setMember(FAVORITES_ID, title, !favorite),
    },
    { label: 'Manage lists', icon: PlusIcon, onPress: () => onManageLists(title) },
    { label: watched ? 'Mark as unwatched' : 'Mark as watched', icon: watched ? EyeOffIcon : EyeIcon, onPress: toggleWatched },
  ];

  return (
    <View
      ref={setRoot}
      collapsable={false}
      style={StyleSheet.absoluteFill}
      onLayout={() => root?.measureInWindow((x, y, width, height) => setFrame({ x, y, width, height }))}
    >
      {frame ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, fade]}>
            <Pressable accessibilityLabel="Close menu" onPress={close} style={StyleSheet.absoluteFill} className="bg-black">
              {image ? <Image source={image} blurRadius={60} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity: 0.4 }]} /> : null}
            </Pressable>
          </Animated.View>

          <Animated.View style={[{ position: 'absolute', overflow: 'hidden' }, poster]} className="bg-grouped-card">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${title.title}`}
              className="flex-1"
              onPress={() => {
                router.push(routes.details(title.mediaType, title.titleId));
                close();
              }}
            >
              {image ? <Image source={image} contentFit="cover" style={{ width: '100%', height: '100%' }} /> : null}
              {watched ? (
                <View className="absolute right-4 top-4 rounded-full bg-primary p-2">
                  <EyeIcon size={24} color={colors.primaryForeground} />
                </View>
              ) : null}
            </Pressable>
          </Animated.View>

          <Animated.View
            pointerEvents="box-none"
            style={[{ position: 'absolute', left: 0, right: 0, top: to.y + to.height + 16 }, rise]}
            className="items-center"
          >
            <Text numberOfLines={1} className="px-8 font-t3-bold text-lg text-white">
              {title.title}
            </Text>
            <Text className="mb-4 font-t3-regular text-sm text-white/60">{title.year ?? ' '}</Text>
            <View className="w-[70%] overflow-hidden rounded-3xl bg-card">
              {actions.map(({ label, icon: ActionIcon, onPress }, index) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  onPress={() => {
                    close();
                    onPress();
                  }}
                  style={{ height: ROW_HEIGHT }}
                  className={`flex-row items-center justify-between px-5 active:opacity-70 ${index ? 'border-t border-border' : ''}`}
                >
                  <Text className="font-t3-medium text-base text-foreground">{label}</Text>
                  <ActionIcon size={20} color={colors.foreground} />
                </Pressable>
              ))}
            </View>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}
