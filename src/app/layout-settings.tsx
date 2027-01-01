import { Text, View } from 'react-native';

import {
  type ContinueStyle,
  DEFAULT_LAYOUT,
  type HomeSectionId,
  POSTER_RADII,
  POSTER_WIDTHS,
  setLayout,
  useLayoutStore,
} from '@/shared/state/use-layout-store';
import { Button } from '@/shared/ui/controls';
import { IconAction } from '@/shared/ui/icon-action';
import { ArrowDownIcon, ArrowUpIcon, EyeIcon, EyeOffIcon } from '@/shared/ui/icons';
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

export default function LayoutSettingsScreen() {
  const layout = useLayoutStore();
  const { sectionOrder, hiddenSections } = layout;

  const move = (from: number, to: number) => {
    const next = [...sectionOrder];
    next.splice(to, 0, ...next.splice(from, 1));
    setLayout({ sectionOrder: next });
  };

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
          {sectionOrder.map((id, index) => {
            const hidden = hiddenSections.includes(id);
            const label = SECTION_LABELS[id];
            return (
              <View key={id} className="min-h-14 flex-row items-center px-4 py-2">
                <View className="flex-1">
                  <Text className="font-t3-regular text-base text-foreground">{label}</Text>
                  {hidden ? <Text className="font-t3-regular text-xs text-foreground-muted">Hidden</Text> : null}
                </View>
                <IconAction
                  icon={hidden ? EyeOffIcon : EyeIcon}
                  label={`${hidden ? 'Show' : 'Hide'} ${label}`}
                  onPress={() =>
                    setLayout({ hiddenSections: hidden ? hiddenSections.filter((s) => s !== id) : [...hiddenSections, id] })
                  }
                />
                <IconAction icon={ArrowUpIcon} label={`Move ${label} up`} disabled={index === 0} onPress={() => move(index, index - 1)} />
                <IconAction
                  icon={ArrowDownIcon}
                  label={`Move ${label} down`}
                  disabled={index === sectionOrder.length - 1}
                  onPress={() => move(index, index + 1)}
                />
              </View>
            );
          })}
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
