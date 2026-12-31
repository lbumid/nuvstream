import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useColors } from '@/shared/theme/index';
import { CheckIcon, type Icon } from '@/shared/ui/icons';
import { ThemedSwitch } from '@/shared/ui/themed-switch';

type DialogAction = {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'default' | 'danger';
  disabled?: boolean;
};

function actionTextColor(tone: DialogAction['tone'] = 'default') {
  if (tone === 'primary') return 'text-primary-text';
  if (tone === 'danger') return 'text-danger-foreground';
  return 'text-foreground';
}

function ActionButton({ action, flex = false }: { action: DialogAction; flex?: boolean }) {
  return (
    <Pressable
      onPress={action.onPress}
      disabled={action.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: action.disabled }}
      className={`items-center justify-center px-4 py-3.5 active:bg-grouped-card ${flex ? 'flex-1' : 'w-full'} ${action.disabled ? 'opacity-40' : ''}`}
    >
      <Text className={`font-t3-bold text-xs uppercase tracking-wider ${actionTextColor(action.tone)}`}>
        {action.label}
      </Text>
    </Pressable>
  );
}

/** Shared centered dialog shell: dimmed backdrop, rounded theme card, centered title header + hairline divider. */
export function AppDialog({
  visible,
  title,
  onClose,
  avoidKeyboard = false,
  footer,
  children,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  avoidKeyboard?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const card = (
    <Pressable
      onPress={(e) => e.stopPropagation()}
      className="w-full overflow-hidden rounded-[22px] border border-border bg-card"
      style={{ maxWidth: 360, maxHeight: '82%' }}
    >
      {title ? (
        <View className="items-center border-b border-border px-5 py-3.5">
          <Text numberOfLines={1} className="text-center font-t3-medium text-sm text-foreground-muted">
            {title}
          </Text>
        </View>
      ) : null}
      {children}
      {footer ? <View className="border-t border-border">{footer}</View> : null}
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        onPress={onClose}
        accessibilityLabel="Dismiss dialog"
        className="flex-1 items-center justify-center bg-black/70 px-6"
      >
        {avoidKeyboard ? (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            className="w-full items-center"
          >
            {card}
          </KeyboardAvoidingView>
        ) : (
          card
        )}
      </Pressable>
    </Modal>
  );
}

export type DialogOption<T extends string = string> = {
  value: T;
  label: string;
  tone?: 'default' | 'primary' | 'danger';
  onPress?: () => void;
};

/** Centered option picker dialog (hairline-separated rows + uppercase CLOSE action). */
export function OptionPickerDialog<T extends string = string>({
  visible,
  title,
  options,
  selected,
  onSelect,
  closeLabel = 'Close',
  onClose,
}: {
  visible: boolean;
  title: string;
  options: DialogOption<T>[];
  selected?: T;
  onSelect?: (value: T) => void;
  closeLabel?: string;
  onClose: () => void;
}) {
  return (
    <AppDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={<ActionButton action={{ label: closeLabel, tone: 'primary', onPress: onClose }} />}
    >
      <ScrollView bounces={false}>
        {options.map((option, index) => {
          const isSelected = selected !== undefined && option.value === selected;
          const color =
            option.tone === 'danger'
              ? 'text-danger-foreground'
              : option.tone === 'primary' || isSelected
                ? 'text-primary-text'
                : 'text-foreground';
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                option.onPress?.();
                onSelect?.(option.value);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityState={selected !== undefined ? { selected: isSelected } : undefined}
              className={`items-center px-5 py-3.5 active:bg-grouped-card ${index > 0 ? 'border-t border-border' : ''}`}
            >
              <Text className={`text-center font-t3-bold text-sm ${color}`}>{option.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </AppDialog>
  );
}

/** Outlined floating-label text input prompt dialog with split CANCEL | OK footer. */
export function PromptDialog({
  visible,
  label,
  initialValue = '',
  placeholder,
  cancelLabel = 'Cancel',
  confirmLabel = 'OK',
  onConfirm,
  onClose,
}: {
  visible: boolean;
  label: string;
  initialValue?: string;
  placeholder?: string;
  cancelLabel?: string;
  confirmLabel?: string;
  onConfirm: (value: string) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const [value, setValue] = useState(initialValue);
  const [focused, setFocused] = useState(true);
  const [prevVisible, setPrevVisible] = useState(visible);
  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) setValue(initialValue);
  }

  const trimmed = value.trim();
  const submit = () => {
    if (!trimmed) return;
    onConfirm(trimmed);
    onClose();
  };

  return (
    <AppDialog
      visible={visible}
      avoidKeyboard
      onClose={onClose}
      footer={
        <View className="flex-row">
          <ActionButton action={{ label: cancelLabel, onPress: onClose }} flex />
          <View className="w-px bg-border" />
          <ActionButton
            action={{ label: confirmLabel, tone: 'primary', disabled: !trimmed, onPress: submit }}
            flex
          />
        </View>
      }
    >
      <View className="px-4 pb-5 pt-6">
        <View
          className={`rounded-xl border px-3.5 pb-3 pt-4 ${focused ? 'border-primary' : 'border-input-border'}`}
        >
          <View className="absolute -top-2.5 left-3 bg-card px-1.5">
            <Text className={`font-t3-medium text-xs ${focused ? 'text-primary-text' : 'text-foreground-muted'}`}>
              {label}
            </Text>
          </View>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={submit}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            className="min-h-[28px] font-t3-medium text-base text-foreground"
            selectionColor={colors.primary}
          />
        </View>
      </View>
    </AppDialog>
  );
}

export type MultiSelectOption = {
  id: string;
  label: string;
  subtitle?: string;
  icon?: Icon;
  iconColor?: string;
  selected: boolean;
  onToggle: () => void;
};

/** Multi-select picker dialog with leading icons, circular check indicators, optional banner/toggle, and stacked actions. */
export function MultiSelectDialog({
  visible,
  title,
  items,
  banner,
  toggle,
  secondaryAction,
  primaryAction,
  onClose,
}: {
  visible: boolean;
  title: string;
  items: MultiSelectOption[];
  banner?: { label: string; onPress: () => void };
  toggle?: { label: string; value: boolean; onValueChange: (value: boolean) => void };
  secondaryAction?: DialogAction;
  primaryAction: DialogAction;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <AppDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={
        <View>
          {secondaryAction ? (
            <>
              <ActionButton action={secondaryAction} />
              <View className="h-px bg-border" />
            </>
          ) : null}
          <ActionButton action={primaryAction} />
        </View>
      }
    >
      <ScrollView style={{ maxHeight: 340 }} bounces={false}>
        {items.map((item, index) => {
          const ItemIcon = item.icon;
          return (
            <Pressable
              key={item.id}
              onPress={item.onToggle}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.selected }}
              className={`flex-row items-center gap-3 px-4 py-3.5 active:bg-grouped-card ${index > 0 ? 'border-t border-border' : ''}`}
            >
              {ItemIcon ? (
                <View className="h-8 w-8 items-center justify-center rounded-full bg-grouped-card">
                  <ItemIcon size={17} color={item.iconColor ?? colors.primary} />
                </View>
              ) : null}
              <View className="flex-1">
                <Text numberOfLines={1} className="font-t3-medium text-sm text-foreground">
                  {item.label}
                </Text>
                {item.subtitle ? (
                  <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-xs text-foreground-muted">
                    {item.subtitle}
                  </Text>
                ) : null}
              </View>
              <View
                className={`h-6 w-6 items-center justify-center rounded-full border ${item.selected ? 'border-primary bg-primary' : 'border-input-border bg-grouped-card'}`}
              >
                {item.selected ? <CheckIcon size={14} color="#ffffff" /> : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {banner ? (
        <Pressable
          onPress={banner.onPress}
          accessibilityRole="button"
          className="items-center border-t border-border bg-update px-4 py-2.5 active:opacity-80"
        >
          <Text className="font-t3-bold text-xs text-update-foreground">{banner.label}</Text>
        </Pressable>
      ) : null}

      {toggle ? (
        <View className="flex-row items-center justify-between border-t border-border px-4 py-3">
          <Text className="flex-1 font-t3-medium text-sm text-foreground">{toggle.label}</Text>
          <ThemedSwitch
            value={toggle.value}
            accessibilityLabel={toggle.label}
            onValueChange={toggle.onValueChange}
          />
        </View>
      ) : null}
    </AppDialog>
  );
}

export type ManagedListRow = {
  id: string;
  label: string;
  badge?: string;
  icon?: Icon;
  actions?: { icon: Icon; label: string; onPress: () => void; muted?: boolean }[];
  onPress?: () => void;
};

/** List manager dialog with leading icon, optional badge pill, inline trailing icon actions, and stacked footer actions. */
export function ListManagerDialog({
  visible,
  title,
  rows,
  emptyText = 'Nothing here yet.',
  primaryAction,
  closeLabel = 'Close',
  onClose,
}: {
  visible: boolean;
  title: string;
  rows: ManagedListRow[];
  emptyText?: string;
  primaryAction?: DialogAction;
  closeLabel?: string;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <AppDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={
        <View>
          {primaryAction ? (
            <>
              <ActionButton action={primaryAction} />
              <View className="h-px bg-border" />
            </>
          ) : null}
          <ActionButton action={{ label: closeLabel, onPress: onClose }} />
        </View>
      }
    >
      <ScrollView style={{ maxHeight: 360 }} bounces={false}>
        {rows.length === 0 ? (
          <Text className="px-5 py-10 text-center font-t3-regular text-sm text-foreground-muted">{emptyText}</Text>
        ) : (
          rows.map((row, index) => {
            const RowIcon = row.icon;
            return (
              <Pressable
                key={row.id}
                onPress={row.onPress}
                disabled={!row.onPress}
                className={`flex-row items-center gap-3 px-4 py-3.5 ${row.onPress ? 'active:bg-grouped-card' : ''} ${index > 0 ? 'border-t border-border' : ''}`}
              >
                {RowIcon ? <RowIcon size={18} color={colors.muted} /> : null}
                <View className="flex-1 items-start gap-1">
                  <Text numberOfLines={1} className="font-t3-bold text-sm text-foreground">
                    {row.label}
                  </Text>
                  {row.badge ? (
                    <View className="rounded bg-update px-2 py-0.5">
                      <Text className="font-t3-medium text-[11px] text-update-foreground">{row.badge}</Text>
                    </View>
                  ) : null}
                </View>
                {row.actions?.map((action) => {
                  const BtnIcon = action.icon;
                  return (
                    <Pressable
                      key={action.label}
                      onPress={action.onPress}
                      accessibilityRole="button"
                      accessibilityLabel={action.label}
                      hitSlop={8}
                      className="h-8 w-8 items-center justify-center rounded-full active:bg-grouped-card"
                    >
                      <BtnIcon size={18} color={action.muted ? colors.muted : colors.foreground} />
                    </Pressable>
                  );
                })}
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </AppDialog>
  );
}

/** Centered informational / confirmation dialog with tinted circular icon badge, readable body copy, and uppercase footer actions. */
export function InfoDialog({
  visible,
  title,
  icon: BadgeIcon,
  iconColor,
  paragraphs,
  cancelAction,
  confirmAction,
  onClose,
}: {
  visible: boolean;
  title: string;
  icon?: Icon;
  iconColor?: string;
  paragraphs: string[];
  cancelAction?: DialogAction;
  confirmAction: DialogAction;
  onClose: () => void;
}) {
  const colors = useColors();
  const tint = iconColor ?? colors.primary;
  return (
    <AppDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={
        cancelAction ? (
          <View className="flex-row">
            <ActionButton action={cancelAction} flex />
            <View className="w-px bg-border" />
            <ActionButton action={confirmAction} flex />
          </View>
        ) : (
          <ActionButton action={confirmAction} />
        )
      }
    >
      <ScrollView bounces={false} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 22, paddingVertical: 24, gap: 16 }}>
        {BadgeIcon ? (
          <View
            className="h-20 w-20 items-center justify-center rounded-full border border-border bg-grouped-card"
          >
            <BadgeIcon size={34} color={tint} />
          </View>
        ) : null}
        <View className="gap-3">
          {paragraphs.map((text, index) => (
            <Text key={index} className="text-center font-t3-regular text-sm leading-5 text-foreground">
              {text}
            </Text>
          ))}
        </View>
      </ScrollView>
    </AppDialog>
  );
}
