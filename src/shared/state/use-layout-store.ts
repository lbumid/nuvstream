import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';

/** The rows of the home page below the hero, in their first order. */
export const HOME_SECTIONS = ['continueWatching', 'collections', 'trending', 'popularMovies', 'popularSeries', 'topRated'] as const;
export type HomeSectionId = (typeof HOME_SECTIONS)[number];

export const POSTER_WIDTHS: [number, string][] = [
  [104, 'Compact'],
  [114, 'Standard'],
  [126, 'Comfort'],
  [140, 'Large'],
];

export const POSTER_RADII: [number, string][] = [
  [0, 'Sharp'],
  [4, 'Subtle'],
  [8, 'Classic'],
  [14, 'Rounded'],
  [20, 'Pill'],
];

export type ContinueStyle = 'wide' | 'poster';

export type Layout = {
  hero: boolean;
  sectionOrder: HomeSectionId[];
  hiddenSections: HomeSectionId[];
  continueStyle: ContinueStyle;
  posterWidth: number;
  posterRadius: number;
  hideLabels: boolean;
  trailerAutoplay: boolean;
  /** On mobile data: no trailers over backdrops, and smaller images. */
  dataSaver: boolean;
  /** Short vibrations on taps, switches and slider steps. */
  hapticFeedback: boolean;
};

export const DEFAULT_LAYOUT: Layout = {
  hero: true,
  sectionOrder: [...HOME_SECTIONS],
  hiddenSections: [],
  continueStyle: 'wide',
  posterWidth: 114,
  posterRadius: 14,
  hideLabels: false,
  trailerAutoplay: true,
  dataSaver: true,
  hapticFeedback: true,
};

const KEY = 'layout';

/** Read synchronously, so the first frame already looks as chosen. Anything unreadable falls back to the default. */
function loadLayout(): Layout {
  let stored: Partial<Record<keyof Layout, unknown>> = {};
  try {
    stored = JSON.parse(Storage.getItemSync(KEY) ?? '{}') as typeof stored;
  } catch {
    // Damaged stored data falls back to defaults.
  }
  const sections = (value: unknown) =>
    Array.isArray(value) ? (value.filter((id) => HOME_SECTIONS.includes(id as HomeSectionId)) as HomeSectionId[]) : [];
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const preset = (value: unknown, presets: [number, string][], fallback: number) =>
    presets.some(([n]) => n === value) ? (value as number) : fallback;

  return {
    hero: flag(stored.hero, DEFAULT_LAYOUT.hero),
    // A section added in a later version joins at the end.
    sectionOrder: [...new Set([...sections(stored.sectionOrder), ...HOME_SECTIONS])],
    hiddenSections: sections(stored.hiddenSections),
    continueStyle: stored.continueStyle === 'poster' ? 'poster' : 'wide',
    posterWidth: preset(stored.posterWidth, POSTER_WIDTHS, DEFAULT_LAYOUT.posterWidth),
    posterRadius: preset(stored.posterRadius, POSTER_RADII, DEFAULT_LAYOUT.posterRadius),
    hideLabels: flag(stored.hideLabels, DEFAULT_LAYOUT.hideLabels),
    trailerAutoplay: flag(stored.trailerAutoplay, DEFAULT_LAYOUT.trailerAutoplay),
    dataSaver: flag(stored.dataSaver, DEFAULT_LAYOUT.dataSaver),
    hapticFeedback: flag(stored.hapticFeedback, DEFAULT_LAYOUT.hapticFeedback),
  };
}

export const useLayoutStore = create<Layout>(loadLayout);

export function setLayout(changes: Partial<Layout>): void {
  useLayoutStore.setState(changes);
  Storage.setItemSync(KEY, JSON.stringify(useLayoutStore.getState()));
}
