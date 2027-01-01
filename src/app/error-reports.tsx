import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/shared/ui/alert-dialog';

import { Screen } from '@/shared/ui/screen';
import { Button, Chip, EmptyState, Input, Notice } from '@/shared/ui/controls';
import { formatErrorReportForAiAgent } from '@/shared/services/errorReports/format-for-ai-agent';
import { normalizeGithubRepo } from '@/shared/services/errorReports/github-issues';
import {
  errorReportStore,
  getErrorReportConfig,
  recordErrorReport,
  sendBatchToAiAgent,
  sendReportToAiAgent,
  useErrorReports,
} from '@/shared/services/errorReports/platform';
import type { ErrorCategory, ErrorReport } from '@/shared/services/errorReports/types';
import { Pressable } from '@/shared/ui/pressable';

const CATEGORY_FILTERS: [ErrorCategory | 'all', string][] = [
  ['all', 'All'],
  ['app_crash', 'Crashes'],
  ['provider_error', 'Providers'],
  ['plugin_error', 'Plugins'],
  ['playback_error', 'Playback'],
  ['download_error', 'Downloads'],
  ['other', 'Other'],
];

const COMPOSE_CATEGORIES: [ErrorCategory, string][] = [
  ['other', 'Other'],
  ['provider_error', 'Provider'],
  ['playback_error', 'Playback'],
  ['download_error', 'Download'],
  ['plugin_error', 'Plugin'],
];

function categoryLabel(category: ErrorCategory): string {
  switch (category) {
    case 'app_crash':
      return 'Crash';
    case 'provider_error':
      return 'Provider';
    case 'plugin_error':
      return 'Plugin';
    case 'playback_error':
      return 'Playback';
    case 'download_error':
      return 'Download';
    case 'network_error':
      return 'Network';
    case 'other':
      return 'Issue';
  }
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(ts);
  }
}

export default function ErrorReportsScreen() {
  const params = useLocalSearchParams<{ compose?: string; reportId?: string }>();
  const reports = useErrorReports();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<ErrorCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(params.reportId ?? null);
  const [showPromptId, setShowPromptId] = useState<string | null>(null);
  const [composing, setComposing] = useState(params.compose === '1');
  const [composeCategory, setComposeCategory] = useState<ErrorCategory>('other');
  const [composeTitle, setComposeTitle] = useState('');
  const [composeNote, setComposeNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  useEffect(() => {
    if (params.reportId) setSelectedId(params.reportId);
    if (params.compose === '1') setComposing(true);
  }, [params.compose, params.reportId]);

  const config = getErrorReportConfig();
  const githubRepo = normalizeGithubRepo(config.githubRepo);
  const webhookConfigured = /^https?:\/\//i.test(config.webhookUrl);
  const visible = filter === 'all' ? reports : reports.filter((r) => r.category === filter);

  const handleSend = async (report: ErrorReport, forceShare = false) => {
    setBusyId(report.id);
    setStatusNotice(null);
    const result = await sendReportToAiAgent(report, { forceShare });
    setBusyId(null);
    if (result.ok) {
      setStatusNotice({
        text:
          result.method === 'github_api'
            ? `Created GitHub Issue: ${result.target}`
            : result.method === 'github_duplicate'
              ? `Same issue already exists (ignored): ${result.target}`
              : result.method === 'github_url'
                ? `Opened GitHub New Issue for ${githubRepo}.`
                : result.method === 'webhook'
                  ? `Sent "${report.title}" to AI agent.`
                  : 'Shared AI fix prompt.',
        tone: 'info',
      });
    } else if (result.error !== 'Share dismissed') {
      setStatusNotice({ text: result.error, tone: 'error' });
    }
  };

  const handleSendBatch = async () => {
    if (visible.length === 0) return;
    setBusyId('batch');
    setStatusNotice(null);
    const result = await sendBatchToAiAgent(visible.slice(0, 10));
    setBusyId(null);
    if (result.ok) {
      setStatusNotice({
        text:
          result.method === 'github_api'
            ? `Created GitHub Issue: ${result.target}`
            : result.method === 'github_duplicate'
              ? `Same issues already exist (ignored): ${result.target}`
              : result.method === 'github_url'
                ? `Opened GitHub New Issue for ${githubRepo}.`
                : result.method === 'webhook'
                  ? `Sent ${Math.min(visible.length, 10)} reports to AI agent.`
                  : 'Shared batch AI fix prompt.',
        tone: 'info',
      });
    } else if (result.error !== 'Share dismissed') {
      setStatusNotice({ text: result.error, tone: 'error' });
    }
  };

  const handleSubmitManual = async () => {
    const title = composeTitle.trim() || 'Manual issue report';
    const note = composeNote.trim();
    if (!note) {
      setStatusNotice({ text: 'Please describe the issue before sending.', tone: 'error' });
      return;
    }
    const created = recordErrorReport({
      category: composeCategory,
      severity: 'error',
      title,
      error: note,
      userNote: note,
      context: { screen: 'error-reports', operation: 'manual_report' },
    });
    setComposeTitle('');
    setComposeNote('');
    setComposing(false);
    setSelectedId(created.id);
    await handleSend(created);
  };

  const handleClear = () => {
    showAlert('Clear error reports', 'Delete all saved error reports?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear all',
        style: 'destructive',
        onPress: () => {
          errorReportStore.clear();
          setSelectedId(null);
        },
      },
    ]);
  };

  return (
    <Screen title="Error reports">
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 48 + insets.bottom, gap: 14 }}>
      <View className="flex-row flex-wrap items-center gap-2">
        <Button
          label={composing ? 'Cancel' : 'Report Issue'}
          variant={composing ? 'secondary' : 'primary'}
          onPress={() => setComposing((v) => !v)}
        />
        {visible.length > 0 ? (
          <Button
            label={busyId === 'batch' ? 'Sending…' : `Send ${Math.min(visible.length, 10)} to AI`}
            variant="secondary"
            disabled={busyId !== null}
            onPress={() => void handleSendBatch()}
          />
        ) : null}
        {reports.length > 0 ? <Button label="Clear" variant="plain" onPress={handleClear} /> : null}
      </View>

      <Text className="font-t3-regular text-xs text-foreground-muted">
        {githubRepo
          ? config.githubToken
            ? `Central destination: GitHub Issues (${githubRepo}) — auto-submits via API.`
            : `Central destination: GitHub Issues (${githubRepo}) — opens pre-filled issue in browser.`
          : webhookConfigured
            ? 'AI agent webhook is configured. "Send to AI Agent" posts directly.'
            : 'Set a GitHub Repo in Settings to submit centrally to GitHub Issues, or use Share Prompt.'}
      </Text>

      {statusNotice ? <Notice text={statusNotice.text} tone={statusNotice.tone} /> : null}

      {composing ? (
        <View className="gap-3 rounded-[22px] bg-grouped-card p-4">
          <Text className="font-t3-bold text-base text-foreground">Report an issue to AI Agent</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {COMPOSE_CATEGORIES.map(([cat, label]) => (
              <Chip
                key={cat}
                label={label}
                selected={composeCategory === cat}
                onPress={() => setComposeCategory(cat)}
              />
            ))}
          </ScrollView>
          <Input
            value={composeTitle}
            onChangeText={setComposeTitle}
            placeholder="Short title (e.g. Video freezes on seek)"
            accessibilityLabel="Issue title"
          />
          <Input
            value={composeNote}
            onChangeText={setComposeNote}
            placeholder="What happened? What were you trying to do?"
            multiline
            numberOfLines={4}
            className="rounded-2xl py-3"
            style={{ minHeight: 96, textAlignVertical: 'top' }}
            accessibilityLabel="Issue description"
          />
          <Button label="Save & Send to AI Agent" onPress={() => void handleSubmitManual()} />
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {CATEGORY_FILTERS.map(([cat, label]) => (
          <Chip key={cat} label={label} selected={filter === cat} onPress={() => setFilter(cat)} />
        ))}
      </ScrollView>

      {visible.length === 0 ? (
        <EmptyState
          title="No error reports"
          detail="Provider failures, app crashes, playback errors, and manual issue reports will appear here."
        />
      ) : (
        visible.map((report) => {
          const expanded = selectedId === report.id;
          const showingPrompt = showPromptId === report.id;
          const prompt = showingPrompt
            ? formatErrorReportForAiAgent(report, { relatedReports: reports })
            : '';

          return (
            <View key={report.id} className="gap-2.5 rounded-[22px] border border-border bg-grouped-card p-4">
              <Pressable
                onPress={() => setSelectedId(expanded ? null : report.id)}
                className="gap-1"
                accessibilityRole="button"
              >
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="font-t3-bold text-xs uppercase text-primary-text">
                    {categoryLabel(report.category)}
                    {report.severity === 'fatal' ? ' · FATAL' : ''}
                  </Text>
                  <Text className="font-t3-regular text-xs text-foreground-muted">
                    {report.sentAt ? 'Sent · ' : ''}
                    {formatTime(report.timestamp)}
                  </Text>
                </View>
                <Text className="font-t3-bold text-base text-foreground">{report.title}</Text>
                <Text className="font-t3-regular text-sm text-foreground-muted" numberOfLines={expanded ? undefined : 2}>
                  {report.message}
                </Text>
              </Pressable>

              {expanded ? (
                <View className="gap-2.5 pt-1">
                  {report.context?.pluginName || report.context?.operation ? (
                    <Text className="font-t3-regular text-xs text-foreground-muted">
                      {[
                        report.context.pluginName ? `Provider: ${report.context.pluginName}` : null,
                        report.context.operation ? `Op: ${report.context.operation}` : null,
                        report.context.mediaTitle ? `Media: ${report.context.mediaTitle}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null}

                  {report.stack ? (
                    <View className="rounded-xl bg-screen p-2.5">
                      <Text selectable className="font-t3-regular text-xs text-foreground-muted" numberOfLines={8}>
                        {report.stack}
                      </Text>
                    </View>
                  ) : null}

                  <View className="flex-row flex-wrap gap-2">
                    <Button
                      label={busyId === report.id ? 'Sending…' : githubRepo ? 'Submit GitHub Issue' : 'Send to AI Agent'}
                      disabled={busyId !== null}
                      onPress={() => void handleSend(report, false)}
                    />
                    {report.sendTarget && report.sendTarget.startsWith('https://github.com/') ? (
                      <Button
                        label="Open Issue"
                        variant="secondary"
                        onPress={() => void Linking.openURL(report.sendTarget!)}
                      />
                    ) : null}
                    <Button
                      label="Share Prompt"
                      variant="secondary"
                      disabled={busyId !== null}
                      onPress={() => void handleSend(report, true)}
                    />
                    <Button
                      label={showingPrompt ? 'Hide Prompt' : 'View Prompt'}
                      variant="secondary"
                      onPress={() => setShowPromptId(showingPrompt ? null : report.id)}
                    />
                    <Button
                      label="Delete"
                      variant="plain"
                      onPress={() => errorReportStore.remove(report.id)}
                    />
                  </View>

                  {showingPrompt ? (
                    <View className="rounded-xl border border-border bg-screen p-3">
                      <Text selectable className="font-t3-regular text-xs leading-5 text-foreground">
                        {prompt}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
    </Screen>
  );
}
