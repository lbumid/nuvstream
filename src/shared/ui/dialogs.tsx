import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import Svg, { Circle, Defs, Line, Pattern } from 'react-native-svg';

import { useColors } from '@/shared/theme/index';
import { type Icon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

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

export function DialogActionButton({ action, flex = false }: { action: DialogAction; flex?: boolean }) {
  return (
    <Pressable
      onPress={action.onPress}
      disabled={action.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: action.disabled }}
      style={[
        flex ? { flex: 1, flexBasis: 0 } : { width: '100%' },
        {
          minHeight: 50,
          paddingHorizontal: 16,
          paddingVertical: 14,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: action.disabled ? 0.4 : 1,
        },
      ]}
      className="active:bg-grouped-card"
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
  const colors = useColors();
  const card = (
    <Pressable
      onPress={(e) => e.stopPropagation()}
      className="overflow-hidden rounded-[22px] bg-card"
      style={{
        width: '100%',
        maxWidth: 360,
        maxHeight: '82%',
        backgroundColor: colors.card,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }}
    >
      {title ? (
        <View
          style={{
            flexShrink: 0,
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingVertical: 14,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.border,
          }}
        >
          <Text numberOfLines={1} className="text-center font-t3-medium text-sm text-foreground-muted">
            {title}
          </Text>
        </View>
      ) : null}
      {children}
      {footer ? (
        <View
          style={{
            flexShrink: 0,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.border,
          }}
        >
          {footer}
        </View>
      ) : null}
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
            style={{ width: '100%', alignItems: 'center' }}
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
  message,
  options,
  selected,
  onSelect,
  closeLabel = 'Close',
  onClose,
}: {
  visible: boolean;
  title: string;
  message?: string;
  options: DialogOption<T>[];
  selected?: T;
  onSelect?: (value: T) => void;
  closeLabel?: string;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <AppDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={<DialogActionButton action={{ label: closeLabel, tone: 'primary', onPress: onClose }} />}
    >
      {message ? (
        <Text className="px-5 py-3 text-center font-t3-regular text-sm leading-5 text-foreground-muted">
          {message}
        </Text>
      ) : null}
      <ScrollView bounces={false} style={{ flexShrink: 1 }}>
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
              style={{
                minHeight: 50,
                justifyContent: 'center',
                alignItems: 'center',
                paddingHorizontal: 20,
                paddingVertical: 14,
                borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
                borderTopColor: colors.border,
              }}
              className="active:bg-grouped-card"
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
        <View style={{ flexDirection: 'row', alignItems: 'stretch', minHeight: 50 }}>
          <DialogActionButton action={{ label: cancelLabel, onPress: onClose }} flex />
          <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
          <DialogActionButton
            action={{ label: confirmLabel, tone: 'primary', disabled: !trimmed, onPress: submit }}
            flex
          />
        </View>
      }
    >
      <View style={{ paddingHorizontal: 16, paddingBottom: 20, paddingTop: 24 }}>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: focused ? colors.primary : colors.inputBorder,
            paddingHorizontal: 14,
            paddingBottom: 12,
            paddingTop: 16,
          }}
        >
          <View
            style={{
              position: 'absolute',
              top: -10,
              left: 12,
              backgroundColor: colors.card,
              paddingHorizontal: 6,
            }}
          >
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
            style={{ minHeight: 28, color: colors.foreground }}
            className="font-t3-medium text-base text-foreground"
            selectionColor={colors.primary}
          />
        </View>
      </View>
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
              <DialogActionButton action={primaryAction} />
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
            </>
          ) : null}
          <DialogActionButton action={{ label: closeLabel, onPress: onClose }} />
        </View>
      }
    >
      <ScrollView style={{ maxHeight: 360, flexShrink: 1 }} bounces={false}>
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
                style={{
                  borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
                  borderTopColor: colors.border,
                }}
                className={`flex-row items-center gap-3 px-4 py-3.5 ${row.onPress ? 'active:bg-grouped-card' : ''}`}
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

const BADGE_SIZE = 88;

function StripedIconBadge({ icon: BadgeIcon, color }: { icon: Icon; color: string }) {
  const colors = useColors();
  const patternId = `stripe_${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <View
      style={{
        width: BADGE_SIZE,
        height: BADGE_SIZE,
        borderRadius: BADGE_SIZE / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={BADGE_SIZE} height={BADGE_SIZE} style={StyleSheet.absoluteFill}>
        <Defs>
          <Pattern id={patternId} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1="0" y1="0" x2="0" y2="10" stroke={colors.foreground} strokeWidth="3.5" strokeOpacity="0.065" />
          </Pattern>
        </Defs>
        <Circle cx={BADGE_SIZE / 2} cy={BADGE_SIZE / 2} r={BADGE_SIZE / 2} fill={`url(#${patternId})`} />
      </Svg>
      <BadgeIcon size={38} color={color} strokeWidth={2.2} />
    </View>
  );
}

/** Centered informational / confirmation dialog with striped circular icon badge, readable body copy, and uppercase footer actions. */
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
          <View style={{ flexDirection: 'row', alignItems: 'stretch', minHeight: 50 }}>
            <DialogActionButton action={cancelAction} flex />
            <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
            <DialogActionButton action={confirmAction} flex />
          </View>
        ) : (
          <DialogActionButton action={confirmAction} />
        )
      }
    >
      <ScrollView
        bounces={false}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 22, paddingVertical: 26, gap: 18 }}
      >
        {BadgeIcon ? <StripedIconBadge icon={BadgeIcon} color={tint} /> : null}
        {paragraphs.length > 0 ? (
          <View className="gap-3">
            {paragraphs.map((text, index) => (
              <Text key={index} className="text-center font-t3-medium text-sm leading-5 text-foreground">
                {text}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </AppDialog>
  );
}
