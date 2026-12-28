import {
  formatBatchErrorReportsForAiAgent,
  formatErrorReportForAiAgent,
} from './format-for-ai-agent.ts';
import type { ErrorReport } from './types.ts';

const MAX_TITLE_LENGTH = 240;
const MAX_URL_BODY_LENGTH = 5_500;

/**
 * Computes a deterministic fingerprint for deduplicating identical issues on GitHub.
 */
export function fingerprintErrorReport(report: ErrorReport): string {
  const raw = [
    report.category,
    report.context?.pluginId ?? '',
    report.context?.operation ?? '',
    report.message.trim().toLowerCase().slice(0, 160),
  ].join('|');
  // Simple FNV-1a 32-bit hash (pure JS, no crypto dependency).
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function fingerprintMarker(fingerprint: string): string {
  return `<!-- nuvstream-fingerprint: ${fingerprint} -->`;
}

export type GithubIssueSummary = {
  html_url?: string;
  title?: string;
  body?: string | null;
};

/**
 * Returns the existing open issue URL if an issue with the same fingerprint or title already exists.
 */
export function findDuplicateGithubIssue(
  issues: readonly GithubIssueSummary[],
  title: string,
  fingerprint: string,
): string | null {
  const marker = fingerprintMarker(fingerprint);
  const normalizedTitle = title.trim().toLowerCase();
  for (const issue of issues) {
    if (issue.body && issue.body.includes(marker) && issue.html_url) {
      return issue.html_url;
    }
    if (issue.title && issue.title.trim().toLowerCase() === normalizedTitle && issue.html_url) {
      return issue.html_url;
    }
  }
  return null;
}

/**
 * Normalizes `owner/repo` or `https://github.com/owner/repo(.git)` into `owner/repo`.
 * Returns `null` if the input is not a valid GitHub repository slug.
 */
export function normalizeGithubRepo(input: string): string | null {
  const trimmed = input.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)$/i);
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2]}`;
  }

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2]}`;
  }

  return null;
}

export function buildGithubIssuePayload(
  report: ErrorReport,
  relatedReports?: readonly ErrorReport[],
): { title: string; body: string; labels: string[]; fingerprint: string } {
  const prefix = `[${report.category}] `;
  const rawTitle = `${prefix}${report.title}`;
  const title =
    rawTitle.length > MAX_TITLE_LENGTH
      ? `${rawTitle.slice(0, MAX_TITLE_LENGTH - 1)}…`
      : rawTitle;
  const fingerprint = fingerprintErrorReport(report);
  const body = `${formatErrorReportForAiAgent(report, { relatedReports })}\n\n${fingerprintMarker(fingerprint)}`;
  const labels = Array.from(new Set(['ai-fix', report.category]));
  return { title, body, labels, fingerprint };
}

export function buildBatchGithubIssuePayload(
  reports: readonly ErrorReport[],
  customTitle?: string,
): { title: string; body: string; labels: string[]; fingerprint: string } {
  const rawTitle = customTitle ?? `[error-batch] ${reports.length} Nuvstream issues`;
  const title =
    rawTitle.length > MAX_TITLE_LENGTH
      ? `${rawTitle.slice(0, MAX_TITLE_LENGTH - 1)}…`
      : rawTitle;
  const fingerprint = reports.map(fingerprintErrorReport).sort().join('-').slice(0, 64);
  const body = `${formatBatchErrorReportsForAiAgent(reports)}\n\n${fingerprintMarker(fingerprint)}`;
  return { title, body, labels: ['ai-fix'], fingerprint };
}

export function buildGithubNewIssueUrl(
  repoSlug: string,
  title: string,
  body: string,
): string {
  const safeBody =
    body.length > MAX_URL_BODY_LENGTH
      ? `${body.slice(0, MAX_URL_BODY_LENGTH)}\n\n...(truncated for URL length)`
      : body;
  const params = new URLSearchParams({
    title,
    body: safeBody,
  });
  return `https://github.com/${repoSlug}/issues/new?${params.toString()}`;
}
