import * as Linking from 'expo-linking';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import { Button, Input, Notice } from '@/shared/ui/controls';
import {
  hasEnvClientId,
  pollDeviceSignIn,
  refreshSyncState,
  saveClientCredentials,
  signOutService,
  startDeviceSignIn,
  syncPlaybackNow,
  toggleServiceEnabled,
  useSyncState,
} from '@/shared/services/sync/service';
import type { DeviceCodeChallenge, ServiceSettings, SyncService } from '@/shared/services/sync/types';

function formatTimestamp(ms: number | null): string {
  if (!ms) return 'Never synced';
  return `Last synced ${new Date(ms).toLocaleString()}`;
}

type ServiceMeta = {
  service: SyncService;
  name: string;
  registerUrl: string;
  footer: string;
  secretPlaceholder: string;
};

const SERVICES: readonly ServiceMeta[] = [
  {
    service: 'trakt',
    name: 'Trakt',
    registerUrl: 'https://trakt.tv/oauth/applications',
    footer: 'Create a Trakt API app to get a Client ID. Leave Client Secret blank for apps created after October 2026.',
    secretPlaceholder: 'Client Secret (optional, legacy apps only)',
  },
  {
    service: 'simkl',
    name: 'Simkl',
    registerUrl: 'https://simkl.com/settings/developer/',
    footer: 'Create a Simkl AUTH V2 app to get a Client ID. Device sign-in requires no redirect URI.',
    secretPlaceholder: 'Client Secret (optional, confidential apps only)',
  },
];

function ServiceSection({
  meta,
  settings,
  onSyncNeeded,
}: {
  meta: ServiceMeta;
  settings: ServiceSettings;
  onSyncNeeded: () => void;
}) {
  const [clientId, setClientId] = useState(settings.clientId);
  const [clientSecret, setClientSecret] = useState(settings.clientSecret);
  const [builtInClient, setBuiltInClient] = useState(false);
  const [ownClient, setOwnClient] = useState(false);
  const [challenge, setChallenge] = useState<DeviceCodeChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    setClientId(settings.clientId);
    setClientSecret(settings.clientSecret);
    void hasEnvClientId(meta.service).then(setBuiltInClient);
  }, [meta.service, settings.clientId, settings.clientSecret]);

  const stopPolling = useCallback(() => {
    cancelled.current = true;
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
    setChallenge(null);
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const schedulePoll = useCallback(
    (active: DeviceCodeChallenge) => {
      if (cancelled.current) return;
      if (Date.now() >= active.expiresAt) {
        stopPolling();
        setNotice({ text: 'The code expired. Start sign-in again.', tone: 'error' });
        return;
      }
      pollTimer.current = setTimeout(async () => {
        if (cancelled.current) return;
        try {
          const result = await pollDeviceSignIn(active);
          if (cancelled.current) return;
          if (result.status === 'approved') {
            stopPolling();
            setNotice({ text: `Connected to ${meta.name}.`, tone: 'info' });
            onSyncNeeded();
          } else if (result.status === 'pending') {
            schedulePoll(active);
          } else if (result.status === 'slow_down') {
            schedulePoll({ ...active, intervalSeconds: result.intervalSeconds });
          } else if (result.status === 'expired') {
            stopPolling();
            setNotice({ text: 'The code expired. Start sign-in again.', tone: 'error' });
          } else if (result.status === 'denied') {
            stopPolling();
            setNotice({ text: `${meta.name} sign-in was cancelled.`, tone: 'error' });
          } else {
            stopPolling();
            setNotice({ text: result.message, tone: 'error' });
          }
        } catch (err) {
          stopPolling();
          setNotice({
            text: err instanceof Error ? err.message : String(err),
            tone: 'error',
          });
        }
      }, active.intervalSeconds * 1000);
    },
    [meta.name, onSyncNeeded, stopPolling],
  );

  const connect = async () => {
    setBusy(true);
    setNotice(null);
    cancelled.current = false;
    try {
      await saveClientCredentials(meta.service, clientId, clientSecret);
      const next = await startDeviceSignIn(meta.service);
      setChallenge(next);
      schedulePoll(next);
      void Linking.openURL(next.verificationUrl).catch(() => undefined);
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    stopPolling();
    setBusy(true);
    setNotice(null);
    try {
      await signOutService(meta.service);
      setNotice({ text: `Signed out of ${meta.name}.`, tone: 'info' });
    } finally {
      setBusy(false);
    }
  };

  if (settings.auth) {
    const accountLabel = settings.auth.username
      ? `Signed in as ${settings.auth.username}`
      : `Connected to ${meta.name}`;
    return (
      <ListSection title={meta.name}>
        <ListToggleRow
          label="Scrobble & sync"
          description={accountLabel}
          value={settings.enabled}
          onValueChange={(value) => void toggleServiceEnabled(meta.service, value)}
        />
        <View className="gap-3 px-4 pb-4">
          <Button label={`Sign out of ${meta.name}`} variant="secondary" disabled={busy} onPress={() => void signOut()} />
          {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
        </View>
      </ListSection>
    );
  }

  // With a Client ID built in, signing in is one button.
  const askForClient = ownClient || !builtInClient;

  return (
    <ListSection title={meta.name} footer={askForClient ? meta.footer : undefined}>
      <View className="gap-3 p-4">
        {challenge ? (
          <>
            <Text className="font-t3-regular text-sm text-foreground-muted">
              Enter this code at {challenge.verificationUrl}:
            </Text>
            <View className="items-center rounded-2xl border border-input-border bg-input px-4 py-4">
              <Text selectable className="font-t3-bold text-2xl tracking-widest text-foreground">
                {challenge.userCode}
              </Text>
            </View>
            <Text className="text-center font-t3-regular text-sm text-foreground-muted">
              Waiting for approval…
            </Text>
            <Button
              label={`Open ${meta.name}`}
              onPress={() => void Linking.openURL(challenge.verificationUrl).catch(() => undefined)}
            />
            <Button label="Cancel" variant="secondary" onPress={stopPolling} />
          </>
        ) : (
          <>
            {askForClient ? (
              <>
                <Input
                  value={clientId}
                  onChangeText={setClientId}
                  placeholder={`${meta.name} Client ID`}
                  accessibilityLabel={`${meta.name} Client ID`}
                />
                <Input
                  value={clientSecret}
                  onChangeText={setClientSecret}
                  placeholder={meta.secretPlaceholder}
                  secureTextEntry
                  accessibilityLabel={`${meta.name} Client Secret`}
                />
              </>
            ) : null}
            <Button
              label={busy ? 'Starting sign-in…' : `Sign in with ${meta.name}`}
              disabled={busy || (!clientId.trim() && !builtInClient)}
              onPress={() => void connect()}
            />
            <Button
              label={askForClient ? `Register a ${meta.name} API app` : 'Use your own Client ID'}
              variant="plain"
              onPress={() =>
                askForClient ? void Linking.openURL(meta.registerUrl).catch(() => undefined) : setOwnClient(true)
              }
            />
          </>
        )}
        {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      </View>
    </ListSection>
  );
}

/** Configure Trakt and Simkl watch history sync and live scrobbling. */
export default function WatchSyncScreen() {
  const syncState = useSyncState();
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refreshSyncState();
    }, []),
  );

  const runSync = useCallback(async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const result = await syncPlaybackNow();
      if (result.errors.length > 0) {
        setSyncNotice({ text: result.errors.join(' · '), tone: 'error' });
      } else {
        setSyncNotice({
          text:
            result.syncedCount === 0
              ? 'Synced. Nothing new.'
              : `Synced ${result.syncedCount} ${result.syncedCount === 1 ? 'item' : 'items'}.`,
          tone: 'info',
        });
      }
    } catch (err) {
      setSyncNotice({ text: err instanceof Error ? err.message : String(err), tone: 'error' });
    } finally {
      setSyncing(false);
    }
  }, []);

  const anyConnected = Boolean(syncState.trakt.auth || syncState.simkl.auth);

  return (
    <Screen title="Watch history sync">
      <SettingsPage>
        {anyConnected ? (
          <ListSection title="Sync" footer="Playback is sent to your accounts as you watch. Simkl also syncs Continue Watching, Plan to Watch and watched titles, including removals. Your earlier history is added to it when you sign in.">
            <ListRow
              label={syncing ? 'Syncing…' : 'Sync now'}
              description={formatTimestamp(syncState.lastSyncedAt)}
              disabled={syncing}
              onPress={() => void runSync()}
            />
            {syncNotice ? (
              <View className="px-4 pb-4">
                <Notice text={syncNotice.text} tone={syncNotice.tone} />
              </View>
            ) : syncState.lastError ? (
              <View className="px-4 pb-4">
                <Notice text={syncState.lastError} tone="error" />
              </View>
            ) : null}
          </ListSection>
        ) : null}

        <ServiceSection meta={SERVICES[0]!} settings={syncState.trakt} onSyncNeeded={() => void runSync()} />
        <ServiceSection meta={SERVICES[1]!} settings={syncState.simkl} onSyncNeeded={() => void runSync()} />
      </SettingsPage>
    </Screen>
  );
}
