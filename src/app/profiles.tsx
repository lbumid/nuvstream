import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArrowLeftIcon, CheckIcon, PencilIcon, PlusIcon } from '@/shared/ui/icons';
import { ProfileAvatar } from '@/shared/ui/profile-avatar';
import { Button, Chip, Input, Notice } from '@/shared/ui/controls';
import { AVATAR_CATEGORIES, CHARACTER_AVATARS, DEFAULT_AVATAR_ID } from '@/shared/services/profiles/avatars';
import { MAX_PROFILE_NAME_LENGTH, MAX_PROFILES } from '@/shared/services/profiles/profile-store';
import type { AvatarCategory, Profile } from '@/shared/services/profiles/types';
import { useProfiles } from '@/shared/services/profiles/use-profiles';
import { useColors } from '@/shared/theme/index';

export default function ProfilesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { profiles, activeProfileId, switchProfile, createProfile, updateProfile, deleteProfile } = useProfiles();

  const [managing, setManaging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // PIN prompt state for switching into a locked profile
  const [pinTarget, setPinTarget] = useState<Profile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Add / Edit modal state
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState(DEFAULT_AVATAR_ID);
  const [isKids, setIsKids] = useState(false);
  const [pin, setPin] = useState('');
  const [category, setCategory] = useState<'all' | AvatarCategory>('all');
  const [editorError, setEditorError] = useState<string | null>(null);

  const openCreate = () => {
    setEditingProfile(null);
    setName(`Profile ${profiles.length + 1}`);
    setAvatarId(CHARACTER_AVATARS[profiles.length % CHARACTER_AVATARS.length].id);
    setIsKids(false);
    setPin('');
    setCategory('all');
    setEditorError(null);
    setEditorVisible(true);
  };

  const openEdit = (profile: Profile) => {
    setEditingProfile(profile);
    setName(profile.name);
    setAvatarId(profile.avatarId);
    setIsKids(profile.isKids);
    setPin(profile.pin ?? '');
    setCategory('all');
    setEditorError(null);
    setEditorVisible(true);
  };

  const handleSelectProfile = async (profile: Profile) => {
    setError(null);
    if (managing) {
      openEdit(profile);
      return;
    }
    if (profile.pin && profile.id !== activeProfileId) {
      setPinTarget(profile);
      setPinInput('');
      setPinError(null);
      return;
    }
    try {
      await switchProfile(profile.id);
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleVerifyPin = async () => {
    if (!pinTarget) return;
    try {
      await switchProfile(pinTarget.id, pinInput);
      setPinTarget(null);
      setPinInput('');
      router.back();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveEditor = async () => {
    setEditorError(null);
    try {
      const normalizedPin = pin.trim() ? pin.trim() : null;
      if (editingProfile) {
        await updateProfile(editingProfile.id, {
          name,
          avatarId,
          isKids,
          pin: normalizedPin,
        });
      } else {
        await createProfile(
          {
            name,
            avatarId,
            isKids,
            pin: normalizedPin,
          },
          true,
        );
      }
      setEditorVisible(false);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = () => {
    if (!editingProfile) return;
    Alert.alert('Delete profile?', `Remove "${editingProfile.name}" from this device?`, [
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

  const filteredAvatars =
    category === 'all' ? CHARACTER_AVATARS : CHARACTER_AVATARS.filter((a) => a.category === category);

  return (
    <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="h-9 w-9 items-center justify-center rounded-full active:opacity-70"
        >
          <ArrowLeftIcon size={22} color={colors.foreground} />
        </Pressable>
        <Text className="font-t3-bold text-base text-foreground">
          {managing ? 'Manage Profiles' : "Who's watching?"}
        </Text>
        <Pressable
          onPress={() => setManaging((v) => !v)}
          accessibilityRole="button"
          className="flex-row items-center gap-1 rounded-full bg-grouped-card px-3 py-1.5 active:opacity-70"
        >
          {managing ? (
            <CheckIcon size={16} color={colors.foreground} />
          ) : (
            <PencilIcon size={16} color={colors.foreground} />
          )}
          <Text className="font-t3-medium text-xs text-foreground">{managing ? 'Done' : 'Manage'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 20 + insets.bottom, gap: 24 }}>
        <View className="items-center gap-1 pt-2">
          <Text className="font-t3-bold text-2xl text-foreground">
            {managing ? 'Select a profile to edit' : "Who's watching?"}
          </Text>
          <Text className="text-center font-t3-regular text-sm text-foreground-muted">
            {managing
              ? 'Customize character icons, names, Kids mode or 4-digit PIN locks.'
              : 'Pick your profile or tap Manage to customize avatars.'}
          </Text>
        </View>

        {error ? <Notice text={error} /> : null}

        <View className="flex-row flex-wrap justify-center gap-5">
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            return (
              <Pressable
                key={profile.id}
                onPress={() => void handleSelectProfile(profile)}
                accessibilityRole="button"
                accessibilityLabel={`${profile.name}${isActive ? ', active' : ''}`}
                className="w-[104px] items-center gap-2 active:opacity-75"
              >
                <View className="relative">
                  <ProfileAvatar
                    avatarId={profile.avatarId}
                    size={88}
                    isKids={profile.isKids}
                    isLocked={Boolean(profile.pin)}
                    selected={isActive && !managing}
                  />
                  {managing ? (
                    <View className="absolute inset-0 items-center justify-center rounded-[24px] bg-black/50">
                      <View className="h-9 w-9 items-center justify-center rounded-full bg-white/90">
                        <PencilIcon size={18} color="#18181b" />
                      </View>
                    </View>
                  ) : null}
                </View>

                <Text numberOfLines={1} className="font-t3-bold text-sm text-foreground">
                  {profile.name}
                </Text>
                {isActive && !managing ? (
                  <Text className="-mt-1 font-t3-medium text-[11px] text-primary-text">Active</Text>
                ) : null}
              </Pressable>
            );
          })}

          {profiles.length < MAX_PROFILES ? (
            <Pressable
              onPress={openCreate}
              accessibilityRole="button"
              accessibilityLabel="Add profile"
              className="w-[104px] items-center gap-2 active:opacity-75"
            >
              <View className="h-[88px] w-[88px] items-center justify-center rounded-[24px] border border-dashed border-input-border bg-grouped-card">
                <PlusIcon size={32} color={colors.muted} />
              </View>
              <Text className="font-t3-medium text-sm text-foreground-muted">Add profile</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {/* PIN Modal */}
      <Modal visible={pinTarget !== null} transparent animationType="fade" onRequestClose={() => setPinTarget(null)}>
        <View className="flex-1 items-center justify-center bg-black/70 px-6">
          <View className="w-full max-w-[360px] gap-4 rounded-[24px] border border-border bg-card p-5">
            <View className="items-center gap-2">
              {pinTarget ? <ProfileAvatar avatarId={pinTarget.avatarId} size={64} /> : null}
              <Text className="font-t3-bold text-lg text-foreground">Enter PIN for {pinTarget?.name}</Text>
              <Text className="font-t3-regular text-xs text-foreground-muted">
                This profile is protected with a 4-digit PIN.
              </Text>
            </View>
            <Input
              value={pinInput}
              onChangeText={setPinInput}
              placeholder="4-digit PIN"
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              autoFocus
            />
            {pinError ? <Notice text={pinError} /> : null}
            <View className="flex-row gap-2.5">
              <View className="flex-1">
                <Button label="Cancel" variant="secondary" onPress={() => setPinTarget(null)} />
              </View>
              <View className="flex-1">
                <Button label="Unlock" onPress={() => void handleVerifyPin()} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Profile Modal */}
      <Modal visible={editorVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setEditorVisible(false)}>
        <View className="flex-1 bg-screen" style={{ paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
            <Pressable onPress={() => setEditorVisible(false)} className="px-2 py-1">
              <Text className="font-t3-medium text-base text-foreground-muted">Cancel</Text>
            </Pressable>
            <Text className="font-t3-bold text-base text-foreground">
              {editingProfile ? 'Edit Profile' : 'New Profile'}
            </Text>
            <Pressable onPress={() => void handleSaveEditor()} className="px-2 py-1">
              <Text className="font-t3-bold text-base text-primary-text">Save</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 18 + insets.bottom, gap: 18 }}>
            <View className="items-center gap-2 py-2">
              <ProfileAvatar avatarId={avatarId} size={96} isKids={isKids} isLocked={Boolean(pin.trim())} />
              <Text className="font-t3-medium text-xs text-foreground-muted">
                {CHARACTER_AVATARS.find((a) => a.id === avatarId)?.name ?? 'Character'}
              </Text>
            </View>

            {editorError ? <Notice text={editorError} /> : null}

            <View className="gap-2">
              <Text className="px-1 font-t3-medium text-xs text-foreground-muted">Profile name</Text>
              <Input
                value={name}
                onChangeText={setName}
                placeholder="Enter profile name"
                maxLength={MAX_PROFILE_NAME_LENGTH}
                autoCapitalize="words"
              />
            </View>

            <View className="gap-2.5">
              <Text className="px-1 font-t3-medium text-xs text-foreground-muted">Choose character icon</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {AVATAR_CATEGORIES.map((cat) => (
                  <Chip
                    key={cat.id}
                    label={cat.label}
                    selected={category === cat.id}
                    onPress={() => setCategory(cat.id)}
                  />
                ))}
              </ScrollView>

              <View className="flex-row flex-wrap justify-between gap-y-3 pt-1">
                {filteredAvatars.map((item) => {
                  const selected = item.id === avatarId;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setAvatarId(item.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      className={`w-[31%] items-center gap-1.5 rounded-2xl p-2 ${
                        selected ? 'border border-primary bg-grouped-card' : 'border border-transparent'
                      }`}
                    >
                      <ProfileAvatar avatarId={item.id} size={62} selected={selected} />
                      <Text numberOfLines={1} className="font-t3-medium text-xs text-foreground">
                        {item.name}
                      </Text>
                      <Text numberOfLines={1} className="font-t3-regular text-[10px] text-foreground-muted">
                        {item.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="gap-3 rounded-[22px] bg-grouped-card p-4">
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1">
                  <Text className="font-t3-medium text-base text-foreground">Kids profile</Text>
                  <Text className="font-t3-regular text-xs text-foreground-muted">
                    Marks this profile with a Kids badge.
                  </Text>
                </View>
                <Switch
                  value={isKids}
                  onValueChange={setIsKids}
                  trackColor={{ true: colors.primary }}
                  thumbColor="#ffffff"
                />
              </View>

              <View className="gap-1.5 pt-1">
                <Text className="font-t3-medium text-sm text-foreground">4-digit PIN lock (optional)</Text>
                <Input
                  value={pin}
                  onChangeText={setPin}
                  placeholder="Leave blank for no PIN"
                  keyboardType="number-pad"
                  maxLength={4}
                  secureTextEntry
                />
              </View>
            </View>

            {editingProfile && profiles.length > 1 ? (
              <Button label="Delete profile" variant="secondary" onPress={handleDelete} />
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
