import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import {
  type ContinueStyle,
  DEFAULT_LAYOUT,
  type HomeSectionId,
  POSTER_RADII,
  POSTER_WIDTHS,
  setLayout,
  useLayoutStore,
} from '@/shared/state/use-layout-store';
import { useColors } from '@/shared/theme/index';
import { Button } from '@/shared/ui/controls';
import { haptic } from '@/shared/ui/haptics';
import { IconAction } from '@/shared/ui/icon-action';
import { EyeIcon, EyeOffIcon, GripVerticalIcon } from '@/shared/ui/icons';
import { ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { PosterCard } from '@/shared/ui/poster-card';
import { Screen } from '@/shared/ui/screen';
import { Pressable } from '@/shared/ui/pressable';

const SECTION_LABELS: Record<HomeSectionId, string> = {
  continueWatching: 'Continue Watching',
  collections: 'Collections',
  trending: 'Trending',
  popularMovies: 'Popular - Movies',
  popularSeries: 'Popular - Series',
  topRated: 'Top Rated',
};

const CONTINUE_STYLES: [ContinueStyle, string][] = [
  ['wide', 'Wide'],
  ['poster', 'Poster'],
];

function Chips<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="gap-2.5 px-4 py-3">
      <Text className="font-t3-regular text-base text-foreground">{label}</Text>
      <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
        {options.map(([option, name]) => {
          const selected = option === value;
          return (
            <Pressable
              key={option}
              onPress={() => onChange(option)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              className={`rounded-full border px-3.5 py-2 active:opacity-80 ${selected ? 'border-primary bg-primary' : 'border-border bg-card'}`}
            >
              <Text className={`font-t3-medium text-sm ${selected ? 'text-primary-foreground' : 'text-foreground'}`}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Height of one section row. Fixed so a drag can be turned into whole-row steps. */
const ROW_HEIGHT = 64;

/** Swaps a section with its neighbour. Reads the current order, so it is safe to call from a gesture. */
function swapSection(id: HomeSectionId, direction: 1 | -1) {
  const order = useLayoutStore.getState().sectionOrder;
  const from = order.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= order.length) return;
  const next = [...order];
  [next[from], next[to]] = [next[to]!, next[from]!];
  setLayout({ sectionOrder: next });
  haptic('tick');
}

/**
 * A section row you drag by its grip. Crossing the middle of a neighbour swaps the two,
 * and the dragged row stays under the finger.
 */
function SectionRow({ id, label, hidden, index, count }: { id: HomeSectionId; label: string; hidden: boolean; index: number; count: number }) {
  const colors = useColors();
  // Where the row is in the list, kept current for the gesture, which runs off the JS thread.
  const position = useSharedValue(index);
  const last = useSharedValue(count - 1);
  useEffect(() => {
    position.value = index;
    last.value = count - 1;
  }, [index, count, position, last]);

  const offset = useSharedValue(0);
  const start = useSharedValue(0);
  const dragging = useSharedValue(false);

  const pan = usePanGesture({
    activeOffsetY: [-4, 4],
    onBegin: () => {
      'worklet';
      start.value = offset.value;
      dragging.value = true;
    },
    onUpdate: (event) => {
      'worklet';
      let shift = start.value + event.translationY;
      if (shift > ROW_HEIGHT / 2 && position.value < last.value) {
        start.value -= ROW_HEIGHT;
        position.value += 1;
        runOnJS(swapSection)(id, 1);
      } else if (shift < -ROW_HEIGHT / 2 && position.value > 0) {
        start.value += ROW_HEIGHT;
        position.value -= 1;
        runOnJS(swapSection)(id, -1);
      }
      shift = start.value + event.translationY;
      offset.value = shift;
    },
    onDeactivate: () => {
      'worklet';
      dragging.value = false;
      offset.value = withTiming(0, { duration: 180 });
      start.value = 0;
    },
  });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
    zIndex: dragging.value ? 10 : 0,
    elevation: dragging.value ? 6 : 0,
  }));

  return (
    <Animated.View
      style={[{ height: ROW_HEIGHT }, rowStyle]}
      className="flex-row items-center bg-grouped-card px-4"
      accessibilityLabel={`${label}${hidden ? ', hidden' : ''}`}
      accessibilityActions={[
        { name: 'increment', label: `Move ${label} down` },
        { name: 'decrement', label: `Move ${label} up` },
      ]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'increment' && position.value < last.value) swapSection(id, 1);
        if (event.nativeEvent.actionName === 'decrement' && position.value > 0) swapSection(id, -1);
      }}
    >
      <View className="flex-1">
        <Text className="font-t3-regular text-base text-foreground">{label}</Text>
        {hidden ? <Text className="font-t3-regular text-xs text-foreground-muted">Hidden</Text> : null}
      </View>
      <IconAction
        icon={hidden ? EyeOffIcon : EyeIcon}
        label={`${hidden ? 'Show' : 'Hide'} ${label}`}
        onPress={() => {
          const { hiddenSections } = useLayoutStore.getState();
          setLayout({ hiddenSections: hidden ? hiddenSections.filter((s) => s !== id) : [...hiddenSections, id] });
        }}
      />
      <GestureDetector gesture={pan}>
        <Animated.View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Drag to reorder ${label}`}
          className="size-11 items-center justify-center rounded-full"
        >
          <GripVerticalIcon size={20} color={colors.foreground} />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

export default function LayoutSettingsScreen() {
  const layout = useLayoutStore();
  const { sectionOrder, hiddenSections } = layout;

  return (
    <Screen title="Layout">
      <SettingsPage>
        <ListSection title="Home">
          <ListToggleRow
            label="Show hero section"
            description="Display the hero carousel at the top of home."
            value={layout.hero}
            onValueChange={(hero) => setLayout({ hero })}
          />
        </ListSection>

        <ListSection title="Home sections" footer="A section with nothing in it stays out of home.">
          {sectionOrder.map((id, index) => (
            <SectionRow
              key={id}
              id={id}
              label={SECTION_LABELS[id]}
              hidden={hiddenSections.includes(id)}
              index={index}
              count={sectionOrder.length}
            />
          ))}
        </ListSection>

        <ListSection title="Continue Watching">
          <Chips label="Card style" options={CONTINUE_STYLES} value={layout.continueStyle} onChange={(continueStyle) => setLayout({ continueStyle })} />
        </ListSection>

        <ListSection title="Poster card style">
          <View className="items-center pt-4">
            <PosterCard title="Title" subtitle="2026" posterUrl={null} onPress={() => undefined} />
          </View>
          <Chips label="Width" options={POSTER_WIDTHS} value={layout.posterWidth} onChange={(posterWidth) => setLayout({ posterWidth })} />
          <Chips label="Corner radius" options={POSTER_RADII} value={layout.posterRadius} onChange={(posterRadius) => setLayout({ posterRadius })} />
          <ListToggleRow label="Hide labels" value={layout.hideLabels} onValueChange={(hideLabels) => setLayout({ hideLabels })} />
        </ListSection>

        <ListSection title="Detail page">
          <ListToggleRow
            label="Hero trailer playback"
            description="Play the trailer over the backdrop."
            value={layout.trailerAutoplay}
            onValueChange={(trailerAutoplay) => setLayout({ trailerAutoplay })}
          />
        </ListSection>

        <Button label="Reset layout" variant="plain" onPress={() => setLayout(DEFAULT_LAYOUT)} />
      </SettingsPage>
    </Screen>
  );
}
