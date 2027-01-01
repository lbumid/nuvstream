import { Text, TextInput, type TextInputProps, View } from 'react-native';

import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

import { SearchIcon, XIcon } from './icons';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain';
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', disabled }: ButtonProps) {
  const box =
    variant === 'primary' ? 'bg-primary' : variant === 'secondary' ? 'border border-border bg-secondary' : '';
  const text =
    variant === 'primary' ? 'text-primary-foreground' : variant === 'plain' ? 'text-primary-text' : 'text-foreground';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={`items-center justify-center rounded-full px-4 py-2.5 active:opacity-70 ${box} ${disabled ? 'opacity-45' : ''}`}
    >
      <Text className={`font-t3-medium text-sm ${text}`}>{label}</Text>
    </Pressable>
  );
}

// Chips and segments sit on the screen and on grouped cards, so their resting fill is a tint
// of the text color: a surface token would vanish against one of the two.

/** A selectable pill, for filters that can scroll or wrap. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`rounded-2xl px-3 py-2 active:opacity-70 ${selected ? 'bg-primary' : 'bg-foreground/10'}`}
    >
      <Text className={`font-t3-medium text-sm ${selected ? 'text-primary-foreground' : 'text-foreground'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A labelled row of chips, one of them chosen. */
export function Choices<T extends string | number>(props: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="font-t3-medium text-sm text-foreground">{props.label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {props.options.map(([value, label]) => (
          <Chip key={value} label={label} selected={props.value === value} onPress={() => props.onChange(value)} />
        ))}
      </View>
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="flex-row rounded-full bg-foreground/10 p-[3px]">
      {options.map(([option, label]) => {
        const selected = option === value;
        return (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            className={`flex-1 items-center rounded-full px-2 py-2 ${selected ? 'border border-input-border bg-card' : 'border border-transparent'}`}
          >
            <Text
              numberOfLines={1}
              className={`text-sm ${selected ? 'font-t3-bold text-foreground' : 'font-t3-medium text-foreground-muted'}`}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Input({ className = '', ...props }: TextInputProps) {
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      className={`min-h-13.5 rounded-2xl border border-input-border bg-input px-3.5 py-3 font-t3-regular text-base text-foreground ${className}`}
    />
  );
}

export function SearchField({ onClear, ...props }: TextInputProps & { onClear?: () => void }) {
  const colors = useColors();
  const hasText = !!props.value;
  return (
    <View className="flex-row items-center gap-2 rounded-full border border-input-border bg-input px-4">
      <SearchIcon size={18} color={colors.muted} />
      <TextInput
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        autoCorrect={false}
        {...props}
        className="flex-1 py-2.5 font-t3-regular text-base text-foreground"
      />
      {onClear && hasText ? (
        <Pressable
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={10}
          className="h-7 w-7 items-center justify-center rounded-full bg-grouped-card active:opacity-75"
        >
          <XIcon size={14} color={colors.foreground} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Notice({ text, tone = 'error' }: { text: string; tone?: 'error' | 'info' }) {
  const error = tone === 'error';
  return (
    <View className={`rounded-2xl border px-3.5 py-3 ${error ? 'border-danger-border bg-danger' : 'border-border bg-update'}`}>
      <Text className={`font-t3-medium text-sm ${error ? 'text-danger-foreground' : 'text-update-foreground'}`}>
        {text}
      </Text>
    </View>
  );
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <View className="items-center px-8 py-8">
      <Text className="text-center font-t3-bold text-lg text-foreground">{title}</Text>
      {detail ? (
        <Text className="mt-2 text-center font-t3-regular text-sm text-foreground-muted">{detail}</Text>
      ) : null}
    </View>
  );
}
