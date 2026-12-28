import { useState } from 'react';
import { View } from 'react-native';

import { ListSection, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import { Button, Input, Notice } from '@/shared/ui/controls';
import { normalizeGithubRepo } from '@/shared/services/errorReports/github-issues';
import { getErrorReportConfig, setErrorReportConfig } from '@/shared/services/errorReports/platform';

/** Where error reports are sent. */
export default function ReportDeliveryScreen() {
  const [initial] = useState(getErrorReportConfig);
  const [githubRepo, setGithubRepo] = useState(initial.githubRepo);
  const [githubToken, setGithubToken] = useState(initial.githubToken);
  const [webhookUrl, setWebhookUrl] = useState(initial.webhookUrl);
  const [notice, setNotice] = useState<string | null>(null);

  const save = () => {
    const trimmedRepo = githubRepo.trim();
    if (trimmedRepo && !normalizeGithubRepo(trimmedRepo)) {
      setNotice('Enter GitHub repo as owner/repo or https://github.com/owner/repo.');
      return;
    }
    setErrorReportConfig({ githubRepo: trimmedRepo, githubToken, webhookUrl });
    setNotice(
      trimmedRepo
        ? `GitHub Issues target saved (${normalizeGithubRepo(trimmedRepo)}).`
        : webhookUrl.trim()
          ? 'AI agent webhook saved.'
          : 'Error report delivery settings cleared.',
    );
    setTimeout(() => setNotice(null), 3000);
  };

  return (
    <Screen title="Report delivery">
      <SettingsPage>
        <ListSection footer="The token is optional and lets a report be submitted in one tap.">
          <View className="gap-3 p-4">
            <Input value={githubRepo} onChangeText={setGithubRepo} placeholder="GitHub repo (owner/repo)" accessibilityLabel="GitHub repository" />
            <Input value={githubToken} onChangeText={setGithubToken} placeholder="GitHub token (optional)" secureTextEntry accessibilityLabel="GitHub token" />
            <Input value={webhookUrl} onChangeText={setWebhookUrl} placeholder="AI agent webhook URL (optional)" keyboardType="url" accessibilityLabel="AI agent webhook URL" />
            <Button label="Save" onPress={save} />
            {notice ? <Notice text={notice} tone="info" /> : null}
          </View>
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
