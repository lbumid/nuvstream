import engine from '@engine';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { getPluginManager } from '@/shared/services/plugins/platform';
import {
  DEFAULT_TORRENT_SETTINGS,
  P2P_CONSENT,
  type TorrentSettings,
  getTorrentSettings,
  saveTorrentSettings,
} from '@/shared/services/torrent/settings';
import { ListSection, ListToggleRow } from '@/shared/ui/list';
import { Button, Chip, Notice } from '@/shared/ui/controls';

const PROFILES = [['soft', 'Soft'], ['balanced', 'Balanced'], ['fast', 'Fast']] as const;
const CACHES = [['memory', 'Memory only'], ['none', 'No cache'], ['2gb', '2 GB'], ['5gb', '5 GB'], ['10gb', '10 GB']] as const;
const UPLOADS = [[0, 'Off'], [256 * 1024, '256 KB/s'], [1024 * 1024, '1 MB/s'], [-1, 'Unlimited']] as const;

function Choices<T extends string | number>(props: {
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

/** Torrent streaming settings. */
export function P2pSection() {
  const [settings, setSettings] = useState<TorrentSettings>(DEFAULT_TORRENT_SETTINGS);
  const [notice, setNotice] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((m) => setSettings(getTorrentSettings(m.store)));
    }, []),
  );

  const change = async (changes: Partial<TorrentSettings>) => {
    const manager = await getPluginManager();
    setSettings(saveTorrentSettings(manager.store, changes));
  };

  const toggle = (enabled: boolean) => {
    if (!enabled) return void change({ enabled });
    Alert.alert('P2P Streaming', P2P_CONSENT, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Enable P2P', onPress: () => void change({ enabled }) },
    ]);
  };

  const clear = async () => {
    const { profile, cache, uploadLimit } = settings;
    try {
      const left = await engine.torrentClearCache({ profile, cache, uploadLimit });
      setNotice(`Torrent cache cleared. ${Math.round(left / 1024 / 1024)} MB still in use.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      <ListSection footer="Plays magnet and torrent sources. Other peers can see your IP address.">
        <ListToggleRow label="Torrent streaming" value={settings.enabled} onValueChange={toggle} />
      </ListSection>
      {settings.enabled ? (
        <>
          <ListSection>
            <View className="gap-4 p-4">
              <Choices label="Upload limit" options={UPLOADS} value={settings.uploadLimit} onChange={(uploadLimit) => void change({ uploadLimit })} />
              <Choices label="Torrent profile" options={PROFILES} value={settings.profile} onChange={(profile) => void change({ profile })} />
              <Choices label="Cache size" options={CACHES} value={settings.cache} onChange={(cache) => void change({ cache })} />
            </View>
            <ListToggleRow label="Hide torrent stats" value={settings.hideStats} onValueChange={(hideStats) => void change({ hideStats })} />
          </ListSection>
          <Button label="Clear torrent cache" variant="secondary" onPress={() => void clear()} />
          {notice ? <Notice text={notice} tone="info" /> : null}
        </>
      ) : null}
    </>
  );
}
