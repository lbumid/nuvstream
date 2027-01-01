import { BottomSheet, type BottomSheetMethods } from '@expo/ui/community/bottom-sheet';
import { useRef } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/shared/theme/index';
import { CheckIcon } from '@/shared/ui/icons';

/**
 * Bottom sheet for picking languages. The first row, `emptyLabel`, stands for nothing ticked.
 * Without `multiple`, picking a row closes the sheet.
 */
export function LanguageSheet({
  title,
  emptyLabel,
  options,
  selected,
  multiple = false,
  onChange,
  onClose,
}: {
  title: string;
  emptyLabel: string;
  options: (readonly [value: string, label: string])[];
  selected: string[];
  multiple?: boolean;
  onChange: (selected: string[]) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sheet = useRef<BottomSheetMethods>(null);

  const dismiss = () => sheet.current?.close();
  /** The empty value is the first row: nothing ticked. */
  const isChecked = (value: string) => (value === '' ? selected.length === 0 : selected.includes(value));
  const pick = (value: string) => {
    if (value === '') onChange([]);
    else if (!multiple) onChange([value]);
    else onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
    if (!multiple) dismiss();
  };

  return (
    <BottomSheet ref={sheet} enablePanDownToClose onClose={onClose} backgroundStyle={{ backgroundColor: colors.card }}>
      <View className="px-4" style={{ paddingBottom: insets.bottom + 16 }}>
        <Text className="px-2 pb-2 font-t3-bold text-xl text-foreground">{title}</Text>
        <ScrollView nestedScrollEnabled style={{ maxHeight: height * 0.55 }}>
          {[['', emptyLabel] as const, ...options].map(([value, label]) => (
            <Pressable
              key={value}
              onPress={() => pick(value)}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: isChecked(value) }}
              android_ripple={{ color: colors.subtleStrong }}
              className="min-h-14 flex-row items-center gap-3 px-2 py-3"
            >
              <Text className="flex-1 font-t3-regular text-base text-foreground">{label}</Text>
              <View className="size-5">{isChecked(value) ? <CheckIcon size={20} color={colors.primary} /> : null}</View>
            </Pressable>
          ))}
        </ScrollView>
        {multiple ? (
          <Pressable
            onPress={dismiss}
            accessibilityRole="button"
            className="mt-2 h-[52px] items-center justify-center rounded-2xl bg-primary active:opacity-80"
          >
            <Text className="font-t3-bold text-base text-primary-foreground">Done</Text>
          </Pressable>
        ) : null}
      </View>
    </BottomSheet>
  );
}
