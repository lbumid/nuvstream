import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { haptic } from '@/shared/ui/haptics';
import { useColors } from '@/shared/theme/index';
import { type Icon, MoreHorizontalIcon, PlayIcon } from '@/shared/ui/icons';

const BUTTON_SIZE = 52;
const ACTION_GAP = 12;
const MENU_EASING = Easing.bezier(0.4, 0, 0.2, 1);

export type DetailSecondaryAction = {
  key: string;
  label: string;
  icon: Icon;
  active?: boolean;
  filled?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
};

type Props = {
  onPlay: () => void;
  playLabel?: string;
  playDisabled?: boolean;
  /** Pinned directly after Play (for example, an existing movie download). */
  pinned?: ReactNode;
  /** Circular icon buttons revealed inline when the more button is tapped. */
  secondaryActions?: DetailSecondaryAction[];
};

function ExpandingAction({
  action,
  progress,
  expanded,
}: {
  action: DetailSecondaryAction;
  progress: { value: number };
  expanded: boolean;
}) {
  const colors = useColors();
  const ActionIcon = action.icon;

  const slotStyle = useAnimatedStyle(() => ({
    width: BUTTON_SIZE * progress.value,
    marginLeft: ACTION_GAP * progress.value,
    opacity: progress.value,
    transform: [{ scale: 0.86 + 0.14 * progress.value }],
  }));

  return (
    <Animated.View
      style={[{ height: BUTTON_SIZE, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, slotStyle]}
      pointerEvents={expanded ? 'auto' : 'none'}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!expanded}
    >
      <Pressable
        onPress={() => {
          haptic();
          action.onPress();
        }}
        onLongPress={
          action.onLongPress &&
          (() => {
            haptic();
            action.onLongPress?.();
          })
        }
        accessibilityRole="button"
        accessibilityLabel={action.label}
        accessibilityState={{ selected: action.active }}
        style={{ width: BUTTON_SIZE, height: BUTTON_SIZE }}
        className={`items-center justify-center rounded-full active:opacity-75 ${
          action.active ? 'bg-primary' : 'bg-grouped-card'
        }`}
      >
        <ActionIcon
          size={22}
          color={action.active ? colors.primaryForeground : colors.foreground}
          fill={action.active && action.filled ? colors.primaryForeground : 'none'}
          strokeWidth={action.active ? 2.4 : 2}
        />
      </Pressable>
    </Animated.View>
  );
}

/** Content details play button row modeled after NuvioMobile's DetailActionButtons. */
export function DetailsActionsSection({
  onPlay,
  playLabel = 'Play',
  playDisabled = false,
  pinned,
  secondaryActions = [],
}: Props) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);
  const progress = useSharedValue(0);
  const hasSecondary = secondaryActions.length > 0;

  useEffect(() => {
    progress.value = withTiming(expanded ? 1 : 0, { duration: 240, easing: MENU_EASING });
  }, [expanded, progress]);

  const moreIconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${90 * progress.value}deg` }],
  }));

  return (
    <View className="mt-4 w-full max-w-[420px] flex-row items-center self-center px-4" style={{ height: BUTTON_SIZE }}>
      <Pressable
        onPress={onPlay}
        disabled={playDisabled}
        accessibilityRole="button"
        accessibilityLabel={playLabel}
        accessibilityState={{ disabled: playDisabled }}
        style={{ height: BUTTON_SIZE }}
        className={`flex-1 flex-row items-center justify-center gap-2 rounded-full px-4 active:opacity-80 ${
          playDisabled ? 'bg-grouped-card opacity-60' : 'bg-primary'
        }`}
      >
        <PlayIcon
          size={18}
          color={playDisabled ? colors.muted : colors.primaryForeground}
          fill={playDisabled ? colors.muted : colors.primaryForeground}
        />
        <Text
          numberOfLines={1}
          className={`font-t3-bold text-sm ${playDisabled ? 'text-foreground-muted' : 'text-primary-foreground'}`}
        >
          {playLabel}
        </Text>
      </Pressable>

      {pinned ? <View style={{ marginLeft: ACTION_GAP }}>{pinned}</View> : null}

      {hasSecondary ? (
        <>
          {secondaryActions.map((action) => (
            <ExpandingAction key={action.key} action={action} progress={progress} expanded={expanded} />
          ))}
          <Pressable
            onPress={() => {
              haptic('tick');
              setExpanded((value) => !value);
            }}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Hide actions' : 'More actions'}
            accessibilityState={{ expanded }}
            style={{ width: BUTTON_SIZE, height: BUTTON_SIZE, marginLeft: ACTION_GAP }}
            className={`items-center justify-center rounded-full active:opacity-75 ${
              expanded ? 'bg-primary' : 'bg-grouped-card'
            }`}
          >
            <Animated.View style={moreIconStyle}>
              <MoreHorizontalIcon size={24} color={expanded ? colors.primaryForeground : colors.foreground} />
            </Animated.View>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}
