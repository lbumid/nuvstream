// The gesture rules of NuvioMobile's player, in density-independent pixels.

export const SLOP = 16;
export const HOLD_MS = 500;
export const DOUBLE_TAP_MS = 300;
/** How long repeated double taps keep adding up. */
export const SKIP_RESET_MS = 800;
export const SKIP_SECONDS = 10;
/** Swipes starting this close to a side belong to the system back gesture. */
const BACK_EDGE = 24;
/** Swipes from the very top or bottom open Android's own panels. */
const EDGE_Y = 32;

export type Drag = 'seek' | 'brightness' | 'volume';
export type Zone = 'back' | 'center' | 'forward';

export const tapZone = (x: number, width: number): Zone =>
  x < width * 0.4 ? 'back' : x > width * 0.6 ? 'forward' : 'center';

/** What a drag from (x, y) that has moved (dx, dy) means, or null while it is still unclear. */
export function classifyDrag(
  x: number,
  y: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
): Drag | null {
  if (Math.abs(dy) > SLOP && Math.abs(dy) > Math.abs(dx) * 1.2) {
    const edge = Math.min(EDGE_Y, height * 0.25);
    if (y < edge || y > height - edge) return null;
    const zone = tapZone(x, width);
    return zone === 'back' ? 'brightness' : zone === 'forward' ? 'volume' : null;
  }
  if (Math.abs(dx) > SLOP && Math.abs(dx) > Math.abs(dy)) {
    return x < BACK_EDGE || x > width - BACK_EDGE ? null : 'seek';
  }
  return null;
}

/** Seconds a swipe across the whole width covers. */
export const fullSwipeSeconds = (duration: number) => (duration >= 3600 ? 120 : duration >= 1800 ? 90 : 60);

export function swipeSeconds(dx: number, width: number, duration: number, position: number): number {
  const wanted = (dx / width) * fullSwipeSeconds(duration);
  return Math.round(Math.min(duration - position, Math.max(-position, wanted)));
}

const LEVEL_TRAVEL = 0.75;

/** Brightness or volume (0 to 1) after dragging `dy` down. Three quarters of the height covers all of it. */
export const draggedLevel = (start: number, dy: number, height: number) =>
  Math.min(1, Math.max(0, start - dy / (height * LEVEL_TRAVEL)));

/**
 * Where a volume swipe starts. The phone only has a few steps, so the exact level of the last swipe
 * is kept unless the volume was changed by other means since.
 */
export const volumeStart = (actual: number, last: number | null, steps: number) =>
  last !== null && Math.round(last * steps) === Math.round(actual * steps) ? last : actual;

export const SPEEDS = [1, 1.25, 1.5, 2] as const;
export const HOLD_SPEED = 2;

export const nextSpeed = (speed: number) => SPEEDS[(SPEEDS.indexOf(speed as 1) + 1) % SPEEDS.length]!;

export const RESIZE_MODES = ['contain', 'fill', 'cover'] as const;
export type ResizeMode = (typeof RESIZE_MODES)[number];
export const RESIZE_LABELS: Record<ResizeMode, string> = { contain: 'Fit', fill: 'Fill', cover: 'Zoom' };

export const nextResizeMode = (mode: ResizeMode) =>
  RESIZE_MODES[(RESIZE_MODES.indexOf(mode) + 1) % RESIZE_MODES.length]!;
