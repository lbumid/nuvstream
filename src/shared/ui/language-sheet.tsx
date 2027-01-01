import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useColors } from '@/shared/theme/index';
import { AppDialog, DialogActionButton } from '@/shared/ui/dialogs';
import { CheckIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

/**
 * Centered modal for picking languages, styled after the app's themed option dialog.
 * The first row, `emptyLabel`, stands for nothing ticked.
 * Without `multiple`, picking a row closes the modal.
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
  const { height } = useWindowDimensions();

  /** The empty value is the first row: nothing ticked. */
  const isChecked = (value: string) => (value === '' ? selected.length === 0 : selected.includes(value));
  const pick = (value: string) => {
    if (value === '') onChange([]);
    else if (!multiple) onChange([value]);
    else onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
    if (!multiple) onClose();
  };

  return (
    <AppDialog
      visible
      title={title}
      onClose={onClose}
      footer={
        <DialogActionButton
          action={{ label: multiple ? 'Done' : 'Close', tone: 'primary', onPress: onClose }}
        />
      }
    >
      <ScrollView bounces={false} style={{ maxHeight: height * 0.55, flexShrink: 1 }}>
        {[['', emptyLabel] as const, ...options].map(([value, label], index) => {
          const checked = isChecked(value);
          return (
            <Pressable
              key={value}
              onPress={() => pick(value)}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked }}
              android_ripple={{ color: colors.subtleStrong }}
              style={{
                minHeight: 50,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 20,
                paddingVertical: 14,
                borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
                borderTopColor: colors.border,
              }}
              className="active:bg-grouped-card"
            >
              <Text
                numberOfLines={1}
                className={`text-center font-t3-bold text-sm ${checked ? 'text-primary-text' : 'text-foreground'}`}
                style={multiple ? { flex: 1, textAlign: 'left' } : undefined}
              >
                {label}
              </Text>
              {multiple ? (
                <View style={{ width: 20, alignItems: 'center' }}>
                  {checked ? <CheckIcon size={18} color={colors.primary} /> : null}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </AppDialog>
  );
}
