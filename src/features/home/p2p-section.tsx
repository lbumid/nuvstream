import engine from '@engine';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { getPluginManager } from '@/shared/services/plugins/platform';
import {
  DEFAULT_TORRENT_SETTINGS,
  P2P_CONSENT,
  type TorrentSettings,
  getTorrentSettings,
  saveTorrentSettings,
} from '@/shared/services/torrent/settings';
import { InfoDialog } from '@/shared/ui/dialogs';
import { ShieldPlusIcon } from '@/shared/ui/icons';
import { ListSection, ListToggleRow } from '@/shared/ui/list';
import { Button, Choices, Notice } from '@/shared/ui/controls';

const PROFILES = [['soft', 'Soft'], ['balanced', 'Balanced'], ['fast', 'Fast']] as const;
const CACHES = [['memory', 'Memory only'], ['none', 'No cache'], ['2gb', '2 GB'], ['5gb', '5 GB'], ['10gb', '10 GB']] as const;
const UPLOADS = [[0, 'Off'], [256 * 1024, '256 KB/s'], [1024 * 1024, '1 MB/s'], [-1, 'Unlimited']] as const;

/** Torrent streaming settings. */
export function P2pSection() {
  const [settings, setSettings] = useState<TorrentSettings>(DEFAULT_TORRENT_SETTINGS);
  const [notice, setNotice] = useState<string | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);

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
    setConsentOpen(true);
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
      <InfoDialog
        visible={consentOpen}
        title="P2P Streaming"
        icon={ShieldPlusIcon}
        paragraphs={[P2P_CONSENT]}
        cancelAction={{ label: 'Cancel', onPress: () => setConsentOpen(false) }}
        confirmAction={{
          label: 'Enable P2P',
          tone: 'primary',
          onPress: () => {
            setConsentOpen(false);
            void change({ enabled: true });
          },
        }}
        onClose={() => setConsentOpen(false)}
      />
    </>
  );
}
