import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { Button, Notice } from '@/shared/ui/controls';
import { formatErrorReportForAiAgent } from '@/shared/services/errorReports/format-for-ai-agent';
import { recordErrorReport, sendReportToAiAgent } from '@/shared/services/errorReports/platform';
import type { ErrorReport } from '@/shared/services/errorReports/types';

type Props = {
  children: React.ReactNode;
};

type State = {
  error: Error | null;
  report: ErrorReport | null;
  sending: boolean;
  status: string | null;
  showPrompt: boolean;
};

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = {
    error: null,
    report: null,
    sending: false,
    status: null,
    showPrompt: false,
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const report = recordErrorReport({
      category: 'app_crash',
      severity: 'fatal',
      title: 'App crash',
      error,
      componentStack: info.componentStack ?? undefined,
      context: {
        screen: 'RootLayout',
        operation: 'react_error_boundary',
      },
    });
    this.setState({ report });
  }

  private handleSend = async (forceShare = false) => {
    const report =
      this.state.report ??
      recordErrorReport({
        category: 'app_crash',
        severity: 'fatal',
        title: 'App crash',
        error: this.state.error ?? new Error('Unknown crash'),
      });
    this.setState({ sending: true, status: null });
    const result = await sendReportToAiAgent(report, { forceShare });
    this.setState({
      sending: false,
      report,
      status: result.ok
        ? result.method === 'github_api'
          ? `Created GitHub Issue: ${result.target}`
          : result.method === 'github_duplicate'
            ? `Same issue already exists (ignored): ${result.target}`
            : result.method === 'github_url'
              ? 'Opened GitHub New Issue in browser.'
              : result.method === 'webhook'
                ? `Sent to AI agent (${result.target}).`
                : 'Opened share sheet with AI fix prompt.'
        : result.error,
    });
  };

  private handleReset = () => {
    this.setState({ error: null, report: null, sending: false, status: null, showPrompt: false });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const prompt = this.state.report ? formatErrorReportForAiAgent(this.state.report) : '';

    return (
      <View className="flex-1 bg-screen px-5 pt-14 pb-8">
        <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 32 }}>
          <Text className="font-t3-bold text-2xl text-foreground">Something went wrong</Text>
          <Text className="font-t3-regular text-sm leading-5 text-foreground-muted">
            Nuvstream hit an unexpected crash. An error report has been saved so you can send it straight to an AI
            agent to fix.
          </Text>

          <Notice text={this.state.error.message || 'Unknown error'} />

          {this.state.status ? <Notice text={this.state.status} tone="info" /> : null}

          <View className="gap-2">
            <Button
              label={this.state.sending ? 'Sending…' : 'Send to AI Agent'}
              disabled={this.state.sending}
              onPress={() => void this.handleSend(false)}
            />
            <Button
              label="Share AI Prompt"
              variant="secondary"
              disabled={this.state.sending}
              onPress={() => void this.handleSend(true)}
            />
            <Button
              label={this.state.showPrompt ? 'Hide AI Prompt' : 'View / Copy AI Prompt'}
              variant="secondary"
              onPress={() => this.setState((s) => ({ showPrompt: !s.showPrompt }))}
            />
            <Button label="Try Again" variant="plain" onPress={this.handleReset} />
          </View>

          {this.state.showPrompt && prompt ? (
            <View className="rounded-2xl border border-border bg-grouped-card p-3">
              <Text selectable className="font-t3-regular text-xs leading-5 text-foreground">
                {prompt}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    );
  }
}
