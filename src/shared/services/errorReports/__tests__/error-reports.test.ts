import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ErrorReportStore, MAX_ERROR_REPORTS } from '../error-report-store.ts';
import {
  formatBatchErrorReportsForAiAgent,
  formatErrorReportForAiAgent,
} from '../format-for-ai-agent.ts';
import {
  buildBatchGithubIssuePayload,
  buildGithubIssuePayload,
  buildGithubNewIssueUrl,
  findDuplicateGithubIssue,
  fingerprintErrorReport,
  normalizeGithubRepo,
} from '../github-issues.ts';
import type { ErrorReport } from '../types.ts';

describe('ErrorReportStore', () => {
  it('records, redacts secrets, deduplicates rapid identical errors, and persists', async () => {
    let now = 1_700_000_000_000;
    let saved: ErrorReport[] = [];
    const store = new ErrorReportStore({
      clock: () => now,
      storage: {
        load: () => saved,
        save: (reports) => {
          saved = reports;
        },
      },
    });

    const first = store.record({
      category: 'provider_error',
      error: new Error('Request failed: https://api.example.com/v1?api_key=supersecret123 Bearer tok_abc123'),
      knownSecrets: ['supersecret123', 'tok_abc123'],
      context: {
        pluginId: 'nuvio.test',
        pluginName: 'TestProvider',
        operation: 'runNuvio',
        mediaTitle: 'The Matrix',
      },
    });

    assert.equal(first.category, 'provider_error');
    assert.equal(first.severity, 'error');
    assert.equal(first.title, 'Provider error: TestProvider');
    assert.ok(!first.message.includes('supersecret123'));
    assert.ok(!first.message.includes('tok_abc123'));
    assert.ok(first.message.includes('[redacted]'));
    assert.equal(saved.length, 1);

    // Duplicate within dedupe window returns existing report.
    now += 1_000;
    const dup = store.record({
      category: 'provider_error',
      error: new Error('Request failed: https://api.example.com/v1?api_key=supersecret123 Bearer tok_abc123'),
      knownSecrets: ['supersecret123', 'tok_abc123'],
      context: {
        pluginId: 'nuvio.test',
        pluginName: 'TestProvider',
        operation: 'runNuvio',
      },
    });
    assert.equal(dup.id, first.id);
    assert.equal(store.getSnapshot().length, 1);

    // Mark sent, remove, clear, and hydrate.
    store.markSent(first.id, 'webhook');
    assert.equal(store.getById(first.id)?.sendTarget, 'webhook');
    assert.ok(store.getById(first.id)?.sentAt);

    const store2 = new ErrorReportStore({
      clock: () => now,
      storage: { load: () => saved, save: () => undefined },
    });
    await store2.hydrate();
    assert.equal(store2.getSnapshot().length, 1);
    assert.equal(store2.getSnapshot()[0]?.id, first.id);

    store2.remove(first.id);
    assert.equal(store2.getSnapshot().length, 0);
  });

  it('caps stored reports at MAX_ERROR_REPORTS', () => {
    let now = 1_700_000_000_000;
    const store = new ErrorReportStore({ clock: () => (now += 10_000) });

    for (let i = 0; i < MAX_ERROR_REPORTS + 10; i++) {
      store.record({
        category: 'other',
        error: `Error #${i}`,
      });
    }

    assert.equal(store.getSnapshot().length, MAX_ERROR_REPORTS);
    assert.equal(store.getSnapshot()[0]?.message, `Error #${MAX_ERROR_REPORTS + 9}`);
  });
});

describe('formatErrorReportForAiAgent', () => {
  it('formats a single report with context, stack, environment, and file hints', () => {
    const store = new ErrorReportStore({ clock: () => 1_700_000_000_000 });
    const prior = store.record({
      category: 'network_error',
      error: 'DNS timeout',
    });
    const report = store.record({
      category: 'app_crash',
      severity: 'fatal',
      error: new Error('Cannot read properties of undefined'),
      componentStack: 'at PlayerScreen\nat RootLayout',
      userNote: 'Crashed right after pressing play',
      environment: {
        appName: 'Nuvstream',
        appVersion: '0.0.1',
        platform: 'android',
        osVersion: '14',
        runtime: 'Hermes',
      },
      context: {
        screen: 'player',
        operation: 'react_error_boundary',
      },
    });

    const prompt = formatErrorReportForAiAgent(report, { relatedReports: [report, prior] });
    assert.ok(prompt.includes('# Nuvstream Error Report — AI Fix Request'));
    assert.ok(prompt.includes('Crashed right after pressing play'));
    assert.ok(prompt.includes('Cannot read properties of undefined'));
    assert.ok(prompt.includes('at PlayerScreen'));
    assert.ok(prompt.includes('DNS timeout'));
    assert.ok(prompt.includes('src/shared/ui/error-boundary.tsx'));
  });

  it('formats a batch of provider errors', () => {
    let now = 1_700_000_000_000;
    const store = new ErrorReportStore({ clock: () => (now += 10_000) });
    const r1 = store.record({
      category: 'provider_error',
      error: 'HTTP 403',
      context: { pluginId: 'p1', pluginName: 'Alpha' },
    });
    const r2 = store.record({
      category: 'provider_error',
      error: 'Timed out',
      context: { pluginId: 'p2', pluginName: 'Beta' },
    });

    const batch = formatBatchErrorReportsForAiAgent([r1, r2]);
    assert.ok(batch.includes('Nuvstream Batch Error Report (2 issues)'));
    assert.ok(batch.includes('Alpha'));
    assert.ok(batch.includes('Beta'));
  });
});

describe('githubIssues', () => {
  it('normalizes GitHub repo slugs and URLs', () => {
    assert.equal(normalizeGithubRepo('owner/nuvstream'), 'owner/nuvstream');
    assert.equal(normalizeGithubRepo('https://github.com/owner/nuvstream/'), 'owner/nuvstream');
    assert.equal(normalizeGithubRepo('https://github.com/owner/nuvstream.git'), 'owner/nuvstream');
    assert.equal(normalizeGithubRepo('not a repo'), null);
    assert.equal(normalizeGithubRepo(''), null);
  });

  it('builds single and batch GitHub issue payloads and prefilled URLs', () => {
    const store = new ErrorReportStore({ clock: () => 1_700_000_000_000 });
    const r = store.record({
      category: 'provider_error',
      error: 'Timeout',
      context: { pluginId: 'p1', pluginName: 'Alpha' },
    });

    const payload = buildGithubIssuePayload(r);
    assert.equal(payload.title, '[provider_error] Provider error: Alpha');
    assert.deepEqual(payload.labels, ['ai-fix', 'provider_error']);
    assert.ok(payload.body.includes('# Nuvstream Error Report — AI Fix Request'));

    const batch = buildBatchGithubIssuePayload([r]);
    assert.ok(batch.title.includes('[error-batch]'));

    const url = buildGithubNewIssueUrl('owner/nuvstream', payload.title, payload.body);
    assert.ok(url.startsWith('https://github.com/owner/nuvstream/issues/new?'));
    assert.ok(url.includes('title='));
    assert.ok(url.includes('body='));
  });

  it('detects duplicate open GitHub issues by fingerprint or title', () => {
    const store = new ErrorReportStore({ clock: () => 1_700_000_000_000 });
    const r = store.record({
      category: 'provider_error',
      error: 'Timeout',
      context: { pluginId: 'p1', pluginName: 'Alpha', operation: 'runNuvio' },
    });
    const fp = fingerprintErrorReport(r);
    const payload = buildGithubIssuePayload(r);

    assert.equal(
      findDuplicateGithubIssue(
        [{ html_url: 'https://github.com/lbumid/nuvstream/issues/1', title: 'Other', body: payload.body }],
        'Different title',
        fp,
      ),
      'https://github.com/lbumid/nuvstream/issues/1',
    );

    assert.equal(
      findDuplicateGithubIssue(
        [{ html_url: 'https://github.com/lbumid/nuvstream/issues/2', title: payload.title, body: '' }],
        payload.title,
        '00000000',
      ),
      'https://github.com/lbumid/nuvstream/issues/2',
    );

    assert.equal(
      findDuplicateGithubIssue(
        [{ html_url: 'https://github.com/lbumid/nuvstream/issues/3', title: 'Unrelated', body: 'Nothing' }],
        payload.title,
        fp,
      ),
      null,
    );
  });
});
