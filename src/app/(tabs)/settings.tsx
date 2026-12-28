import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { P2pSection } from '@/components/P2pSection';
import { Button, Input, Notice } from '@/components/ui';
import {
  getErrorReportConfig,
  setErrorReportConfig,
  useErrorReports,
} from '@/features/errorReports/platform';
import { normalizeGithubRepo } from '@/features/errorReports/githubIssues';
import { DISCLAIMER, TMDB_NOTICE } from '@/features/legal/disclaimer';
import { getPluginManager } from '@/features/plugins/platform';
import { getTmdbApiKey, setTmdbApiKey } from '@/features/sources/pluginSettings';
import { useColors } from '@/theme';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <Text className="px-4 font-t3-medium text-xs text-foreground-muted">{title}</Text>
      <View className="gap-3 rounded-[22px] bg-grouped-card p-4">{children}</View>
    </View>
  );
}

export default function SettingsScreen() {
  const colors = useColors();
  const reports = useErrorReports();
  const initialConfig = getErrorReportConfig();
  const [tmdbKey, setTmdbKey] = useState('');
  const [githubRepo, setGithubRepo] = useState(initialConfig.githubRepo);
  const [githubToken, setGithubToken] = useState(initialConfig.githubToken);
  const [webhookUrl, setWebhookUrl] = useState(initialConfig.webhookUrl);
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [safeModeActive, setSafeModeActive] = useState(false);

  const load = useCallback(async () => {
    const manager = await getPluginManager();
    setTmdbKey(getTmdbApiKey(manager.store) ?? '');
    setAutoUpdate(manager.getSettings().autoUpdateEnabled);
    setSafeModeActive((await manager.getSafeModeState()).active);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const handleSaveKey = async () => {
    const manager = await getPluginManager();
    setTmdbApiKey(manager.store, tmdbKey);
    setSavedNotice('TMDB API key saved.');
    setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleToggleAutoUpdate = async (value: boolean) => {
    const manager = await getPluginManager();
    manager.setAutoUpdateEnabled(value);
    setAutoUpdate(value);
  };

  const handleExitSafeMode = async () => {
    const manager = await getPluginManager();
    await manager.exitSafeMode();
    setSafeModeActive(false);
  };

  const handleSaveDelivery = () => {
    const trimmedRepo = githubRepo.trim();
    if (trimmedRepo && !normalizeGithubRepo(trimmedRepo)) {
      setDeliveryNotice('Enter GitHub repo as owner/repo or https://github.com/owner/repo.');
      return;
    }
    setErrorReportConfig({ githubRepo: trimmedRepo, githubToken, webhookUrl });
    setDeliveryNotice(
      trimmedRepo
        ? `GitHub Issues target saved (${normalizeGithubRepo(trimmedRepo)}).`
        : webhookUrl.trim()
          ? 'AI agent webhook saved.'
          : 'Error report delivery settings cleared.',
    );
    setTimeout(() => setDeliveryNotice(null), 3000);
  };

  return (
    <ScrollView className="flex-1 bg-screen" contentContainerStyle={{ padding: 16, gap: 20 }}>
      <Section title="TMDB API key">
        <Text className="font-t3-regular text-sm text-foreground-muted">
          Used for Home, search and episode lists. A key is built in; replace it to use your own. Nuvio plugins can
          read this key.
        </Text>
        <Input
          value={tmdbKey}
          onChangeText={setTmdbKey}
          placeholder="TMDB v3 key or v4 read token"
          secureTextEntry
          accessibilityLabel="TMDB API key"
        />
        <Button label="Save key" onPress={() => void handleSaveKey()} />
        {savedNotice ? <Notice text={savedNotice} tone="info" /> : null}
      </Section>

      <Section title="P2P streaming">
        <P2pSection />
      </Section>

      <Section title="Extensions">
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 font-t3-medium text-base text-foreground">Automatic updates</Text>
          <Switch
            value={autoUpdate}
            accessibilityLabel="Automatic updates"
            trackColor={{ true: colors.primary }}
            thumbColor="#ffffff"
            onValueChange={(v) => void handleToggleAutoUpdate(v)}
          />
        </View>
        <Text className="font-t3-regular text-sm text-foreground-muted">
          {safeModeActive
            ? 'Safe mode is active after repeated crashes. All plugins are disabled.'
            : 'Safe mode turns on after two crashes within 60 seconds.'}
        </Text>
        {safeModeActive ? (
          <Button label="Exit safe mode" variant="secondary" onPress={() => void handleExitSafeMode()} />
        ) : null}
      </Section>

      <Section title="Error Reports & AI Fix">
        <Text className="font-t3-regular text-sm text-foreground-muted">
          {reports.length === 0
            ? 'No errors captured yet. Provider failures, app crashes, and playback errors are saved here for AI agents.'
            : `${reports.length} error ${reports.length === 1 ? 'report' : 'reports'} captured and ready to send to an AI agent.`}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            label={reports.length > 0 ? `Open Error Reports (${reports.length})` : 'Open Error Reports'}
            onPress={() => router.push('/error-reports')}
          />
          <Button
            label="Report an Issue"
            variant="secondary"
            onPress={() => router.push({ pathname: '/error-reports', params: { compose: '1' } })}
          />
        </View>
        <Input
          value={githubRepo}
          onChangeText={setGithubRepo}
          placeholder="GitHub Repo (owner/repo)"
          accessibilityLabel="GitHub Repository"
        />
        <Input
          value={githubToken}
          onChangeText={setGithubToken}
          placeholder="GitHub Token (optional, for 1-tap auto-submit)"
          secureTextEntry
          accessibilityLabel="GitHub Token"
        />
        <Input
          value={webhookUrl}
          onChangeText={setWebhookUrl}
          placeholder="Optional AI Agent Webhook URL (https://...)"
          keyboardType="url"
          accessibilityLabel="AI Agent Webhook URL"
        />
        <Button label="Save delivery settings" variant="secondary" onPress={handleSaveDelivery} />
        {deliveryNotice ? <Notice text={deliveryNotice} tone="info" /> : null}
      </Section>

      <Section title="Disclaimer">
        {[...DISCLAIMER, TMDB_NOTICE].map((paragraph) => (
          <Text key={paragraph} className="font-t3-regular text-sm leading-5 text-foreground-muted">
            {paragraph}
          </Text>
        ))}
      </Section>
    </ScrollView>
  );
}
