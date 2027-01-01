import { Switch } from '@expo/ui/jetpack-compose';
import { View } from 'react-native';

import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

import { NativeHost } from './native-host';

type Props = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

/** The Material switch in theme colors. React Native owns the touch, so a row behind it is not pressed. */
export function ThemedSwitch({ value, onValueChange, accessibilityLabel, disabled }: Props) {
  const colors = useColors();
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
    >
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={disabled ? { opacity: 0.64 } : undefined}>
        <NativeHost ignoreSafeAreaKeyboardInsets style={{ width: 52, height: 48 }}>
          <Switch
            value={value}
            enabled={!disabled}
            colors={{
              checkedTrackColor: colors.switchTrackOn,
              checkedThumbColor: colors.switchThumbOn,
              checkedBorderColor: colors.switchTrackOn,
              uncheckedTrackColor: colors.switchTrackOff,
              uncheckedThumbColor: colors.switchThumbOff,
              uncheckedBorderColor: colors.switchThumbOff,
              disabledCheckedTrackColor: colors.switchTrackOn,
              disabledCheckedThumbColor: colors.switchThumbOn,
              disabledCheckedBorderColor: colors.switchTrackOn,
              disabledUncheckedTrackColor: colors.switchTrackOff,
              disabledUncheckedThumbColor: colors.switchThumbOff,
              disabledUncheckedBorderColor: colors.switchThumbOff,
            }}
          />
        </NativeHost>
      </View>
    </Pressable>
  );
}
