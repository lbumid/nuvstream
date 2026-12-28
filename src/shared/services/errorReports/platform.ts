import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Linking from 'expo-linking';
import { useSyncExternalStore } from 'react';
import { Platform, Share } from 'react-native';

import { ErrorReportStore, type ErrorReportStorage } from './error-report-store';
import {
  formatBatchErrorReportsForAiAgent,
  formatErrorReportForAiAgent,
} from './format-for-ai-agent';
import {
  buildBatchGithubIssuePayload,
  buildGithubIssuePayload,
  buildGithubNewIssueUrl,
  findDuplicateGithubIssue,
  type GithubIssueSummary,
  normalizeGithubRepo,
} from './github-issues';
import type {
  CreateErrorReportInput,
  ErrorReport,
  ErrorReportConfig,
  ErrorReportEnvironment,
} from './types';

function getReportsDir(): Directory {
  const dir = new Directory(Paths.document, 'error-reports');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function createFileStorage(): ErrorReportStorage {
  const getFile = () => new File(getReportsDir(), 'reports.json');
  return {
    load() {
      try {
        const file = getFile();
        if (!file.exists) return [];
        const raw = file.textSync();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as ErrorReport[]) : [];
      } catch {
        return [];
      }
    },
    save(reports) {
      try {
        const file = getFile();
        file.write(JSON.stringify(reports));
      } catch {
        // Ignore storage errors inside error reporting.
      }
    },
  };
}

export const errorReportStore = new ErrorReportStore({
  storage: createFileStorage(),
});

export function getAppEnvironment(): ErrorReportEnvironment {
  const expoConfig = Constants.expoConfig;
  const runtime =
    typeof (globalThis as { HermesInternal?: unknown }).HermesInternal !== 'undefined'
      ? 'Hermes'
      : 'JS';
  return {
    appName: expoConfig?.name ?? 'Nuvstream',
    appVersion: expoConfig?.version ?? Constants.nativeAppVersion ?? '0.0.1',
    platform: Platform.OS,
    osVersion: String(Platform.Version ?? ''),
    runtime,
  };
}

export function recordErrorReport(input: CreateErrorReportInput): ErrorReport {
  return errorReportStore.record({
    ...input,
    environment: {
      ...getAppEnvironment(),
      ...input.environment,
    },
  });
}

export function useErrorReports(): readonly ErrorReport[] {
  return useSyncExternalStore(errorReportStore.subscribe, errorReportStore.getSnapshot);
}

export const DEFAULT_GITHUB_REPO = 'lbumid/nuvstream';

export function getErrorReportConfig(): ErrorReportConfig {
  try {
    const file = new File(getReportsDir(), 'config.json');
    if (!file.exists) return { githubRepo: DEFAULT_GITHUB_REPO, githubToken: '', webhookUrl: '' };
    const parsed = JSON.parse(file.textSync()) as Partial<ErrorReportConfig>;
    return {
      githubRepo:
        typeof parsed.githubRepo === 'string' && parsed.githubRepo.trim().length > 0
          ? parsed.githubRepo
          : DEFAULT_GITHUB_REPO,
      githubToken: typeof parsed.githubToken === 'string' ? parsed.githubToken : '',
      webhookUrl: typeof parsed.webhookUrl === 'string' ? parsed.webhookUrl : '',
    };
  } catch {
    return { githubRepo: DEFAULT_GITHUB_REPO, githubToken: '', webhookUrl: '' };
  }
}

export function setErrorReportConfig(update: Partial<ErrorReportConfig>): ErrorReportConfig {
  const current = getErrorReportConfig();
  const next: ErrorReportConfig = {
    githubRepo: (update.githubRepo ?? current.githubRepo).trim(),
    githubToken: (update.githubToken ?? current.githubToken).trim(),
    webhookUrl: (update.webhookUrl ?? current.webhookUrl).trim(),
  };
  try {
    const file = new File(getReportsDir(), 'config.json');
    file.write(JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  return next;
}

export function setErrorReportWebhookUrl(webhookUrl: string): void {
  setErrorReportConfig({ webhookUrl });
}

export type SendReportResult =
  | { ok: true; method: 'github_api' | 'github_duplicate' | 'github_url' | 'webhook' | 'share'; target: string }
  | { ok: false; error: string };

async function findExistingOpenIssue(
  repoSlug: string,
  headers: Record<string, string>,
  title: string,
  fingerprint: string,
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(
      `https://api.github.com/repos/${repoSlug}/issues?state=open&per_page=50`,
      { method: 'GET', headers, signal: controller.signal },
    );
    if (!response.ok) return null;
    const issues = (await response.json()) as GithubIssueSummary[];
    if (!Array.isArray(issues)) return null;
    return findDuplicateGithubIssue(issues, title, fingerprint);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function createGithubIssue(
  repoSlug: string,
  token: string,
  payload: { title: string; body: string; labels: string[]; fingerprint: string },
): Promise<SendReportResult> {
  const endpoint = `https://api.github.com/repos/${repoSlug}/issues`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const existingUrl = await findExistingOpenIssue(repoSlug, headers, payload.title, payload.fingerprint);
  if (existingUrl) {
    return { ok: true, method: 'github_duplicate', target: existingUrl };
  }

  const post = async (bodyObj: Record<string, unknown>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      return await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let response = await post({
      title: payload.title,
      body: payload.body,
      labels: payload.labels,
    });
    if (response.status === 422 && payload.labels.length > 0) {
      response = await post({ title: payload.title, body: payload.body });
    }
    if (!response.ok) {
      return { ok: false, error: `GitHub API returned HTTP ${response.status}` };
    }
    const json = (await response.json()) as { html_url?: string };
    const issueUrl = json.html_url ?? `https://github.com/${repoSlug}/issues`;
    return { ok: true, method: 'github_api', target: issueUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function openGithubNewIssue(
  repoSlug: string,
  title: string,
  body: string,
): Promise<SendReportResult> {
  try {
    const url = buildGithubNewIssueUrl(repoSlug, title, body);
    await Linking.openURL(url);
    return { ok: true, method: 'github_url', target: `https://github.com/${repoSlug}/issues` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function postToWebhook(
  webhookUrl: string,
  payload: Record<string, unknown>,
): Promise<SendReportResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, error: `Webhook returned HTTP ${response.status}` };
    }
    return { ok: true, method: 'webhook', target: webhookUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function shareAiPrompt(title: string, prompt: string): Promise<SendReportResult> {
  try {
    const res = await Share.share({ title, message: prompt });
    if (res.action === Share.dismissedAction) {
      return { ok: false, error: 'Share dismissed' };
    }
    return { ok: true, method: 'share', target: 'share-sheet' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function sendReportToAiAgent(
  report: ErrorReport,
  options?: { forceShare?: boolean },
): Promise<SendReportResult> {
  const related = errorReportStore.getSnapshot();
  const prompt = formatErrorReportForAiAgent(report, { relatedReports: related });
  const config = getErrorReportConfig();
  const repoSlug = normalizeGithubRepo(config.githubRepo);

  if (!options?.forceShare && repoSlug) {
    if (report.sendTarget?.startsWith('https://github.com/')) {
      return { ok: true, method: 'github_duplicate', target: report.sendTarget };
    }
    const payload = buildGithubIssuePayload(report, related);
    const result = config.githubToken
      ? await createGithubIssue(repoSlug, config.githubToken, payload)
      : await openGithubNewIssue(repoSlug, payload.title, payload.body);
    if (result.ok) {
      errorReportStore.markSent(report.id, result.target);
    }
    return result;
  }

  if (!options?.forceShare && /^https?:\/\//i.test(config.webhookUrl)) {
    const result = await postToWebhook(config.webhookUrl, {
      report,
      prompt,
      relatedReports: related.filter((r) => r.id !== report.id).slice(0, 3),
    });
    if (result.ok) {
      errorReportStore.markSent(report.id, result.target);
    }
    return result;
  }

  const shared = await shareAiPrompt(report.title, prompt);
  if (shared.ok) {
    errorReportStore.markSent(report.id, shared.target);
  }
  return shared;
}

export async function sendBatchToAiAgent(
  reports: readonly ErrorReport[],
  options?: { forceShare?: boolean; title?: string },
): Promise<SendReportResult> {
  if (reports.length === 0) {
    return { ok: false, error: 'No reports to send' };
  }
  if (reports.length === 1) {
    return sendReportToAiAgent(reports[0]!, options);
  }
  const prompt = formatBatchErrorReportsForAiAgent(reports);
  const config = getErrorReportConfig();
  const repoSlug = normalizeGithubRepo(config.githubRepo);

  if (!options?.forceShare && repoSlug) {
    const unsent = reports.filter((r) => !r.sendTarget?.startsWith('https://github.com/'));
    if (unsent.length === 0) {
      const firstTarget = reports[0]?.sendTarget ?? `https://github.com/${repoSlug}/issues`;
      return { ok: true, method: 'github_duplicate', target: firstTarget };
    }
    const payload = buildBatchGithubIssuePayload(unsent, options?.title);
    const result = config.githubToken
      ? await createGithubIssue(repoSlug, config.githubToken, payload)
      : await openGithubNewIssue(repoSlug, payload.title, payload.body);
    if (result.ok) {
      for (const r of unsent) errorReportStore.markSent(r.id, result.target);
    }
    return result;
  }

  if (!options?.forceShare && /^https?:\/\//i.test(config.webhookUrl)) {
    const result = await postToWebhook(config.webhookUrl, { reports, prompt });
    if (result.ok) {
      for (const r of reports) errorReportStore.markSent(r.id, result.target);
    }
    return result;
  }

  const title = options?.title ?? `Nuvstream Error Report (${reports.length} issues)`;
  const shared = await shareAiPrompt(title, prompt);
  if (shared.ok) {
    for (const r of reports) errorReportStore.markSent(r.id, shared.target);
  }
  return shared;
}

type ErrorUtilsLike = {
  getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
};

let handlersInstalled = false;

/**
 * Hydrates persisted reports and installs global JS crash & unhandled rejection handlers.
 * Safe to call multiple times; handlers are installed once.
 */
export function installGlobalErrorHandlers(): void {
  void errorReportStore.hydrate();
  if (handlersInstalled) return;
  handlersInstalled = true;

  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (errorUtils?.setGlobalHandler) {
    const previous = errorUtils.getGlobalHandler?.();
    errorUtils.setGlobalHandler((error, isFatal) => {
      try {
        recordErrorReport({
          category: 'app_crash',
          severity: isFatal ? 'fatal' : 'error',
          title: isFatal ? 'Fatal app crash' : 'Unhandled JS error',
          error,
          context: { operation: 'global_error_handler', extra: { isFatal: Boolean(isFatal) } },
        });
      } catch {
        // Never block the original crash handler.
      }
      previous?.(error, isFatal);
    });
  }

  const addEventListener = (
    globalThis as {
      addEventListener?: (
        type: string,
        listener: (event: { reason?: unknown }) => void,
      ) => void;
    }
  ).addEventListener;
  if (typeof addEventListener === 'function') {
    addEventListener('unhandledrejection', (event) => {
      try {
        recordErrorReport({
          category: 'other',
          severity: 'error',
          title: 'Unhandled promise rejection',
          error: event?.reason ?? 'Unhandled promise rejection',
          context: { operation: 'unhandledrejection' },
        });
      } catch {
        // Ignore.
      }
    });
  }
}
