import { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';

type Props = {
  position: number;
  buffered: number;
  duration: number;
  disabled?: boolean;
  /** Where chapters start, in seconds. */
  marks?: number[];
  onScrub(seconds: number): void;
  onScrubEnd(seconds: number): void;
};

/** The seek bar: buffered and played layers, no thumb, thicker while dragged. */
export function Timeline(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const width = useRef(1);
  const [dragging, setDragging] = useState(false);

  const responder = useRef(
    (() => {
      let startX = 0;
      const at = (x: number) => Math.min(1, Math.max(0, x / width.current)) * latest.current.duration;
      const end = (dx: number) => {
        setDragging(false);
        latest.current.onScrubEnd(at(startX + dx));
      };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => !latest.current.disabled && latest.current.duration > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          startX = event.nativeEvent.locationX;
          setDragging(true);
          latest.current.onScrub(at(startX));
        },
        onPanResponderMove: (_, { dx }) => latest.current.onScrub(at(startX + dx)),
        onPanResponderRelease: (_, { dx }) => end(dx),
        onPanResponderTerminate: (_, { dx }) => end(dx),
      });
    })(),
  ).current;

  const percent = (seconds: number) =>
    `${props.duration > 0 ? Math.min(100, Math.max(0, (seconds / props.duration) * 100)) : 0}%` as const;

  return (
    <View
      className="justify-center py-3"
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
      }}
      accessibilityRole="adjustable"
      accessibilityLabel="Seek"
      {...responder.panHandlers}
    >
      <View pointerEvents="none" className="overflow-hidden rounded-full bg-white/25" style={{ height: dragging ? 10 : 6 }}>
        <View className="absolute inset-y-0 left-0 bg-white/40" style={{ width: percent(props.buffered) }} />
        <View className="absolute inset-y-0 left-0 bg-primary" style={{ width: percent(props.position) }} />
        {props.marks?.map((mark) =>
          mark > 0 ? <View key={mark} className="absolute inset-y-0 w-0.5 bg-black/70" style={{ left: percent(mark) }} /> : null,
        )}
      </View>
    </View>
  );
}
