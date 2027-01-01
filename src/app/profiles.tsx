import { router } from 'expo-router';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/shared/ui/alert-dialog';
import { haptic } from '@/shared/ui/haptics';
import { CHARACTER_AVATARS, DEFAULT_AVATAR_ID, getCharacterAvatar } from '@/shared/services/profiles/avatars';
import { MAX_PROFILE_NAME_LENGTH, MAX_PROFILES } from '@/shared/services/profiles/profile-store';
import type { Profile } from '@/shared/services/profiles/types';
import { useProfiles } from '@/shared/services/profiles/use-profiles';
import { useColors } from '@/shared/theme/index';
import { AvatarPicker } from '@/shared/ui/avatar-picker';
import { Input, Notice } from '@/shared/ui/controls';
import { ArrowLeftIcon, DeleteIcon, LockIcon, PencilIcon, PlusIcon } from '@/shared/ui/icons';
import { ProfileAvatar } from '@/shared/ui/profile-avatar';
import { ThemedSwitch } from '@/shared/ui/themed-switch';

const KEYPAD_ROWS: readonly (readonly (string | 'empty' | 'back')[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['empty', '0', 'back'],
];

function PinKeypadModal({
  visible,
  title,
  subtitle,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle: string;
  /** Return an error message to display and reset the dots, or null on success. */
  onSubmit: (pin: string) => Promise<string | null> | string | null;
  onClose: () => void;
}) {
  const colors = useColors();
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    setDigits('');
    setError(null);
    setBusy(false);
    onClose();
  };

  const handleDigit = async (digit: string) => {
    if (digits.length >= 4 || busy) return;
    haptic('tick');
    setError(null);
    const next = digits + digit;
    setDigits(next);
    if (next.length === 4) {
      setBusy(true);
      try {
        const result = await onSubmit(next);
        if (result) {
          haptic();
          setError(result);
          setDigits('');
        } else {
          setDigits('');
          setError(null);
        }
      } finally {
        setBusy(false);
      }
    }
  };

  const handleBackspace = () => {
    if (!digits.length || busy) return;
    haptic('tick');
    setDigits((prev) => prev.slice(0, -1));
    setError(null);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable
        onPress={handleClose}
        className="flex-1 items-center justify-center bg-black/70 px-6"
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-[340px] items-center rounded-[28px] border border-border bg-card px-6 py-7"
        >
          <Text className="font-t3-bold text-2xl text-foreground">{title}</Text>
          <Text className="mt-1 font-t3-regular text-sm text-foreground-muted" numberOfLines={1}>
            {subtitle}
          </Text>

          <View className="mt-7 flex-row items-center" style={{ gap: 16 }}>
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < digits.length;
              return (
                <View
                  key={idx}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: error ? '#ff6467' : filled ? colors.primary : colors.border,
                    backgroundColor: error ? '#ff6467' : filled ? colors.primary : 'transparent',
                  }}
                />
              );
            })}
          </View>

          {error ? (
            <Text className="mt-3 text-center font-t3-medium text-xs text-danger-foreground">
              {error}
            </Text>
          ) : (
            <View className="h-7" />
          )}

          <View className="mt-4 w-full" style={{ gap: 12 }}>
            {KEYPAD_ROWS.map((row, rIdx) => (
              <View key={rIdx} className="flex-row justify-center" style={{ gap: 20 }}>
                {row.map((key) => {
                  if (key === 'empty') {
                    return <View key="empty" style={{ width: 64, height: 64 }} />;
                  }
                  if (key === 'back') {
                    return (
                      <Pressable
                        key="back"
                        onPress={handleBackspace}
                        accessibilityRole="button"
                        accessibilityLabel="Backspace"
                        style={{ width: 64, height: 64 }}
                        className="items-center justify-center rounded-full active:bg-grouped-card"
                      >
                        <DeleteIcon size={24} color={colors.foreground} />
                      </Pressable>
                    );
                  }
                  return (
                    <Pressable
                      key={key}
                      onPress={() => void handleDigit(key)}
                      accessibilityRole="button"
                      accessibilityLabel={key}
                      style={{ width: 64, height: 64 }}
                      className="items-center justify-center rounded-full bg-grouped-card active:opacity-70"
                    >
                      <Text className="font-t3-bold text-2xl text-foreground">{key}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ProfileAvatarCard({
  profile,
  isEditMode,
  onPress,
}: {
  profile: Profile;
  isEditMode: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const avatar = getCharacterAvatar(profile.avatarId);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={profile.name}
      style={{ width: 150 }}
      className="items-center rounded-[20px] p-2 active:scale-95 active:opacity-80"
    >
      <View style={{ width: 110, height: 110 }} className="items-center justify-center">
        {/* Soft outer glow halo matching Nuvio's ProfileAvatarCard */}
        <View
          style={{
            position: 'absolute',
            width: 110,
            height: 110,
            borderRadius: 55,
            backgroundColor: `${avatar.ring[0]}33`,
          }}
        />
        <ProfileAvatar
          avatarId={profile.avatarId}
          size={100}
          rounded="circle"
          isKids={profile.isKids}
        />

        {isEditMode ? (
          <View
            className="absolute bottom-0 right-0 items-center justify-center rounded-full bg-primary"
            style={{ width: 34, height: 34, borderWidth: 2, borderColor: colors.screen }}
          >
            <PencilIcon size={16} color={colors.primaryForeground} />
          </View>
        ) : profile.pin ? (
          <View
            className="absolute bottom-0 right-0 items-center justify-center rounded-full bg-grouped-card"
            style={{ width: 30, height: 30, borderWidth: 2, borderColor: colors.screen }}
          >
            <LockIcon size={14} color={colors.muted} />
          </View>
        ) : null}
      </View>

      <Text
        numberOfLines={1}
        className="mt-3 text-center font-t3-bold text-base text-foreground"
      >
        {profile.name}
      </Text>
    </Pressable>
  );
}

function AddProfileCard({ onPress }: { onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Add profile"
      style={{ width: 150 }}
      className="items-center rounded-[20px] p-2 active:scale-95 active:opacity-80"
    >
      <View style={{ width: 110, height: 110 }} className="items-center justify-center">
        <View
          style={{
            width: 100,
            height: 100,
            borderRadius: 50,
            borderWidth: 2,
            borderColor: colors.border,
          }}
          className="items-center justify-center bg-grouped-card/60"
        >
          <PlusIcon size={38} color={colors.muted} />
        </View>
      </View>
      <Text className="mt-3 text-center font-t3-bold text-base text-foreground-muted">
        Add profile
      </Text>
    </Pressable>
  );
}

export default function ProfilesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const { profiles, activeProfileId, switchProfile, createProfile, updateProfile, deleteProfile } = useProfiles();

  const [isEditMode, setIsEditMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // PIN unlock dialog state
  const [pinTarget, setPinTarget] = useState<Profile | null>(null);

  // Editor modal state
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState(DEFAULT_AVATAR_ID);
  const [isKids, setIsKids] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  // Security keypad dialogs inside editor
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [pinClearOpen, setPinClearOpen] = useState(false);

  const openCreate = () => {
    setEditingProfile(null);
    setName(`Profile ${profiles.length + 1}`);
    setAvatarId(CHARACTER_AVATARS[profiles.length % CHARACTER_AVATARS.length].id);
    setIsKids(false);
    setEditorError(null);
    setEditorVisible(true);
  };

  const openEdit = (profile: Profile) => {
    setEditingProfile(profile);
    setName(profile.name);
    setAvatarId(profile.avatarId);
    setIsKids(profile.isKids);
    setEditorError(null);
    setEditorVisible(true);
  };

  const handleSelectProfile = async (profile: Profile) => {
    setError(null);
    if (isEditMode) {
      openEdit(profile);
      return;
    }
    if (profile.pin && profile.id !== activeProfileId) {
      setPinTarget(profile);
      return;
    }
    try {
      await switchProfile(profile.id);
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleVerifyUnlock = async (pin: string): Promise<string | null> => {
    if (!pinTarget) return null;
    try {
      await switchProfile(pinTarget.id, pin);
      setPinTarget(null);
      router.back();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Incorrect PIN.';
    }
  };

  const handleSaveEditor = async () => {
    if (!name.trim() || isSaving) return;
    setIsSaving(true);
    setEditorError(null);
    try {
      if (editingProfile) {
        const updated = await updateProfile(editingProfile.id, { name, avatarId, isKids });
        const fresh = updated.profiles.find((p) => p.id === editingProfile.id) ?? null;
        setEditingProfile(fresh);
      } else {
        await createProfile({ name, avatarId, isKids }, true);
      }
      setEditorVisible(false);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetPin = async (newPin: string): Promise<string | null> => {
    if (!editingProfile) return null;
    try {
      const updated = await updateProfile(editingProfile.id, { pin: newPin });
      setEditingProfile(updated.profiles.find((p) => p.id === editingProfile.id) ?? null);
      setPinSetupOpen(false);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  };

  const handleClearPin = async (enteredPin: string): Promise<string | null> => {
    if (!editingProfile) return null;
    if (editingProfile.pin && editingProfile.pin !== enteredPin) {
      return 'Incorrect PIN.';
    }
    try {
      const updated = await updateProfile(editingProfile.id, { pin: null });
      setEditingProfile(updated.profiles.find((p) => p.id === editingProfile.id) ?? null);
      setPinClearOpen(false);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  };

  const handleDelete = () => {
    if (!editingProfile) return;
    showAlert('Delete profile', `Remove "${editingProfile.name}" from this device?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void deleteProfile(editingProfile.id)
            .then(() => setEditorVisible(false))
            .catch((err) => setEditorError(err instanceof Error ? err.message : String(err)));
        },
      },
    ]);
  };

  const showAddCard = isEditMode && profiles.length < MAX_PROFILES;
  const gridItems: ({ kind: 'profile'; profile: Profile } | { kind: 'add' })[] = [
    ...profiles.map((profile) => ({ kind: 'profile' as const, profile })),
    ...(showAddCard ? [{ kind: 'add' as const }] : []),
  ];

  const rows: typeof gridItems[] = [];
  for (let i = 0; i < gridItems.length; i += 2) {
    rows.push(gridItems.slice(i, i + 2));
  }

  const editingIndex = editingProfile ? profiles.findIndex((p) => p.id === editingProfile.id) + 1 : null;
  const selectedAvatar = getCharacterAvatar(avatarId);

  return (
    <View className="flex-1 bg-screen">
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + (isTablet ? 0 : 60),
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 24,
          justifyContent: isTablet ? 'center' : 'flex-start',
          alignItems: 'center',
        }}
      >
        <Text className="font-t3-bold text-sm tracking-[4px] text-primary-text">NUVSTREAM</Text>
        <Text className="mt-4 font-t3-bold text-[30px] text-foreground">{"Who's watching?"}</Text>

        {error ? (
          <View className="mt-6 w-full max-w-[340px]">
            <Notice text={error} />
          </View>
        ) : null}

        {isTablet ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingVertical: 28, gap: 20, alignItems: 'center' }}
          >
            {gridItems.map((item) =>
              item.kind === 'profile' ? (
                <ProfileAvatarCard
                  key={item.profile.id}
                  profile={item.profile}
                  isEditMode={isEditMode}
                  onPress={() => void handleSelectProfile(item.profile)}
                />
              ) : (
                <AddProfileCard key="add" onPress={openCreate} />
              ),
            )}
          </ScrollView>
        ) : (
          <View className="mt-12 w-full" style={{ gap: 20 }}>
            {rows.map((row, rowIndex) => (
              <View key={rowIndex} className="flex-row justify-center" style={{ gap: 20 }}>
                {row.map((item) =>
                  item.kind === 'profile' ? (
                    <ProfileAvatarCard
                      key={item.profile.id}
                      profile={item.profile}
                      isEditMode={isEditMode}
                      onPress={() => void handleSelectProfile(item.profile)}
                    />
                  ) : (
                    <AddProfileCard key="add" onPress={openCreate} />
                  ),
                )}
                {row.length === 1 && profiles.length > 0 ? <View style={{ width: 150 }} /> : null}
              </View>
            ))}
          </View>
        )}

        <Pressable
          onPress={() => setIsEditMode((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={isEditMode ? 'Done managing profiles' : 'Manage profiles'}
          style={{
            marginTop: isTablet ? 28 : 48,
            paddingHorizontal: 24,
            paddingVertical: 10,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: isEditMode ? colors.primary : colors.border,
          }}
          className={`active:opacity-75 ${isEditMode ? 'bg-update' : 'bg-transparent'}`}
        >
          <Text
            className={`font-t3-bold text-base ${isEditMode ? 'text-primary-text' : 'text-foreground-muted'}`}
          >
            {isEditMode ? 'Done' : 'Manage profiles'}
          </Text>
        </Pressable>
      </ScrollView>

      {/* Floating back button matching Nuvio's ProfileSelectionScreen */}
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={{ position: 'absolute', left: 16, top: insets.top + 8, width: 42, height: 42 }}
        className="items-center justify-center rounded-full bg-grouped-card active:opacity-70"
      >
        <ArrowLeftIcon size={22} color={colors.foreground} />
      </Pressable>

      {/* PIN entry keypad dialog */}
      <PinKeypadModal
        visible={pinTarget !== null}
        title="Enter PIN"
        subtitle={pinTarget?.name ?? ''}
        onSubmit={handleVerifyUnlock}
        onClose={() => setPinTarget(null)}
      />

      {/* Edit / Add Profile Modal (Nuvio ProfileEditScreen layout) */}
      <Modal
        visible={editorVisible}
        animationType="slide"
        onRequestClose={() => setEditorVisible(false)}
      >
        <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
          <View className="flex-row items-center gap-2 px-4 py-3">
            <Pressable
              onPress={() => setEditorVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={{ width: 40, height: 40 }}
              className="items-center justify-center rounded-full active:bg-grouped-card"
            >
              <ArrowLeftIcon size={22} color={colors.foreground} />
            </Pressable>
            <Text className="font-t3-bold text-xl text-foreground">
              {editingProfile ? 'Edit profile' : 'Add profile'}
            </Text>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 32 + insets.bottom, gap: 16 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Identity Card */}
            <View className="gap-4 rounded-[22px] bg-grouped-card p-4">
              <View className="flex-row items-center" style={{ gap: 16 }}>
                <ProfileAvatar
                  avatarId={avatarId}
                  size={88}
                  rounded="circle"
                  isKids={isKids}
                />
                <View className="flex-1 gap-1">
                  <Text numberOfLines={1} className="font-t3-bold text-xl text-foreground">
                    {name.trim() || (editingProfile ? 'Unnamed profile' : 'New profile')}
                  </Text>
                  <Text className="font-t3-regular text-sm text-foreground-muted">
                    {[
                      editingIndex ? `Profile ${editingIndex}` : 'New profile',
                      isKids ? 'Kids mode on' : 'Kids mode off',
                    ].join('  |  ')}
                  </Text>
                  <Text className="font-t3-regular text-sm text-foreground-muted">
                    {`Avatar: ${selectedAvatar.name}`}
                  </Text>
                </View>
              </View>

              <Input
                value={name}
                onChangeText={setName}
                placeholder="Profile name"
                maxLength={MAX_PROFILE_NAME_LENGTH}
                autoCapitalize="words"
                accessibilityLabel="Profile name"
              />

              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1 gap-0.5">
                  <Text className="font-t3-medium text-base text-foreground">Kids profile</Text>
                  <Text className="font-t3-regular text-xs text-foreground-muted">
                    Marks this profile with a Kids badge.
                  </Text>
                </View>
                <ThemedSwitch
                  value={isKids}
                  accessibilityLabel="Kids profile"
                  onValueChange={setIsKids}
                />
              </View>
            </View>

            {/* Choose avatar Card */}
            <View className="gap-3.5 rounded-[22px] bg-grouped-card p-4">
              <View className="gap-1">
                <Text className="font-t3-bold text-lg text-foreground">Choose avatar</Text>
                <Text className="font-t3-regular text-sm text-foreground-muted">
                  {selectedAvatar.name}
                </Text>
              </View>
              <AvatarPicker value={avatarId} onChange={setAvatarId} />
            </View>

            {/* Security Card (existing profiles only, exact match to Nuvio) */}
            {editingProfile ? (
              <View className="gap-3.5 rounded-[22px] bg-grouped-card p-4">
                <View className="gap-1">
                  <Text className="font-t3-bold text-lg text-foreground">Security</Text>
                  <Text className="font-t3-regular text-sm text-foreground-muted">
                    {editingProfile.pin
                      ? 'PIN lock is enabled for this profile.'
                      : 'PIN lock is disabled for this profile.'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => (editingProfile.pin ? setPinClearOpen(true) : setPinSetupOpen(true))}
                  accessibilityRole="button"
                  style={{ height: 48 }}
                  className="items-center justify-center rounded-2xl bg-primary active:opacity-80"
                >
                  <Text className="font-t3-bold text-sm text-primary-foreground">
                    {editingProfile.pin ? 'Remove PIN lock' : 'Set PIN lock'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {editorError ? <Notice text={editorError} /> : null}

            {/* Primary Save / Create button */}
            <Pressable
              onPress={() => void handleSaveEditor()}
              disabled={!name.trim() || isSaving}
              accessibilityRole="button"
              style={{ height: 52 }}
              className={`mt-2 items-center justify-center rounded-2xl bg-primary active:opacity-80 ${
                !name.trim() || isSaving ? 'opacity-45' : ''
              }`}
            >
              <Text className="font-t3-bold text-base text-primary-foreground">
                {isSaving ? 'Saving…' : editingProfile ? 'Save changes' : 'Create profile'}
              </Text>
            </Pressable>

            {/* Destructive Delete button */}
            {editingProfile && profiles.length > 1 ? (
              <Pressable
                onPress={handleDelete}
                accessibilityRole="button"
                style={{ height: 52 }}
                className="items-center justify-center rounded-2xl bg-danger active:opacity-80"
              >
                <Text className="font-t3-bold text-base text-danger-foreground">Delete profile</Text>
              </Pressable>
            ) : null}
          </ScrollView>

          <PinKeypadModal
            visible={pinSetupOpen}
            title="Set PIN lock"
            subtitle={editingProfile?.name ?? ''}
            onSubmit={handleSetPin}
            onClose={() => setPinSetupOpen(false)}
          />
          <PinKeypadModal
            visible={pinClearOpen}
            title="Remove PIN lock"
            subtitle={editingProfile?.name ?? ''}
            onSubmit={handleClearPin}
            onClose={() => setPinClearOpen(false)}
          />
        </View>
      </Modal>
    </View>
  );
}
