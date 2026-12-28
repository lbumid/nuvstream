import { useEffect, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { DOUBLE_TAP_MS, type Drag, HOLD_MS, SKIP_RESET_MS, SLOP, type Zone, classifyDrag, tapZone } from '@/shared/services/player/gestures';

export type GestureHandlers = {
  /** While locked only taps are reported. */
  locked: boolean;
  /** Without it only single taps work. */
  enabled: boolean;
  onTap(): void;
  onSkip(zone: 'back' | 'forward'): void;
  onHold(active: boolean): void;
  onDragStart(kind: Drag): void;
  onDrag(kind: Drag, dx: number, dy: number, width: number, height: number): void;
  onDragEnd(kind: Drag): void;
};

/** The touch surface over the video. */
export function PlayerGestures(props: GestureHandlers) {
  const handlers = useRef(props);
  handlers.current = props;
  const size = useRef({ width: 1, height: 1 });
  const timers = useRef<{ hold?: ReturnType<typeof setTimeout>; tap?: ReturnType<typeof setTimeout> }>({});

  useEffect(
    () => () => {
      clearTimeout(timers.current.hold);
      clearTimeout(timers.current.tap);
    },
    [],
  );

  const responder = useRef(
    (() => {
      const start = { x: 0, y: 0 };
      let drag: Drag | null = null;
      /** How far the finger had moved when the drag began, so the level does not jump. */
      const origin = { dx: 0, dy: 0 };
      let holding = false;
      let moved = false;
      let last: { time: number; zone: Zone; skipped: boolean } | null = null;

      const stopHold = () => {
        clearTimeout(timers.current.hold);
        if (holding) handlers.current.onHold(false);
        holding = false;
      };
      const tap = () => {
        const zone = tapZone(start.x, size.current.width);
        const now = Date.now();
        const within = last && last.zone === zone && now - last.time < (last.skipped ? SKIP_RESET_MS : DOUBLE_TAP_MS);
        clearTimeout(timers.current.tap);
        if (within && zone !== 'center' && !handlers.current.locked && handlers.current.enabled) {
          last = { time: now, zone, skipped: true };
          handlers.current.onSkip(zone);
          return;
        }
        last = { time: now, zone, skipped: false };
        // A side tap waits to see whether a second one follows.
        if (zone === 'center' || handlers.current.locked || !handlers.current.enabled) handlers.current.onTap();
        else timers.current.tap = setTimeout(() => handlers.current.onTap(), DOUBLE_TAP_MS);
      };
      const finish = () => {
        stopHold();
        if (drag) handlers.current.onDragEnd(drag);
        drag = null;
      };

      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          start.x = event.nativeEvent.locationX;
          start.y = event.nativeEvent.locationY;
          moved = false;
          holding = false;
          drag = null;
          timers.current.hold = setTimeout(() => {
            if (moved || handlers.current.locked || !handlers.current.enabled) return;
            holding = true;
            handlers.current.onHold(true);
          }, HOLD_MS);
        },
        onPanResponderMove: (_, { dx, dy }) => {
          if (!moved && Math.hypot(dx, dy) > SLOP) {
            moved = true;
            clearTimeout(timers.current.hold);
          }
          if (holding || handlers.current.locked || !handlers.current.enabled) return;
          const { width, height } = size.current;
          if (!drag) {
            drag = classifyDrag(start.x, start.y, dx, dy, width, height);
            if (!drag) return;
            origin.dx = drag === 'seek' ? 0 : dx;
            origin.dy = drag === 'seek' ? 0 : dy;
            handlers.current.onDragStart(drag);
          }
          handlers.current.onDrag(drag, dx - origin.dx, dy - origin.dy, width, height);
        },
        onPanResponderRelease: () => {
          const wasTap = !moved && !holding;
          finish();
          if (wasTap) tap();
        },
        onPanResponderTerminate: finish,
      });
    })(),
  ).current;

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        size.current = e.nativeEvent.layout;
      }}
      {...responder.panHandlers}
    />
  );
}
