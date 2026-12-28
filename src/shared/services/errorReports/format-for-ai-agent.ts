import type { ErrorCategory, ErrorReport } from './types.ts';

const CODEBASE_HINTS: Record<ErrorCategory, string[]> = {
  provider_error: [
    'src/shared/services/sources/source-resolver.ts',
    'src/shared/services/sources/platform.ts',
    'src/shared/services/sources/normalize.ts',
    'src/shared/services/providers/test-provider.ts',
  ],
  plugin_error: [
    'src/shared/services/plugins/plugin-manager.ts',
    'src/shared/services/sources/platform.ts',
    'src/shared/services/plugins/repository-parser.ts',
  ],
  app_crash: [
    'src/app/_layout.tsx',
    'src/shared/ui/error-boundary.tsx',
    'src/shared/services/plugins/safe-mode.ts',
  ],
  playback_error: [
    'src/app/player/index.tsx',
    'src/shared/services/player/playback-session.ts',
    'src/shared/services/torrent/use-torrent.ts',
  ],
  download_error: [
    'src/shared/services/downloads/download-manager.ts',
    'src/shared/services/sources/platform.ts',
  ],
  network_error: [
    'src/shared/services/plugins/http.ts',
    'src/shared/services/metadata/tmdb-client.ts',
  ],
  other: ['src/app/_layout.tsx', 'src/app/(tabs)/settings.tsx'],
};

function formatContextLines(report: ErrorReport): string[] {
  const ctx = report.context;
  if (!ctx) return [];
  const lines: string[] = [];
  if (ctx.screen) lines.push(`- **Screen**: ${ctx.screen}`);
  if (ctx.operation) lines.push(`- **Operation**: ${ctx.operation}`);
  if (ctx.pluginId || ctx.pluginName) {
    const meta = [ctx.pluginOrigin, ctx.pluginVersion ? `v${ctx.pluginVersion}` : null]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `- **Provider / Plugin**: ${ctx.pluginName ?? ctx.pluginId} (\`${ctx.pluginId ?? 'unknown'}\`${meta ? `, ${meta}` : ''})`,
    );
  }
  if (ctx.mediaTitle || ctx.tmdbId) {
    const ep =
      ctx.season !== null && ctx.season !== undefined && ctx.episode !== null && ctx.episode !== undefined
        ? ` S${ctx.season}E${ctx.episode}`
        : '';
    lines.push(
      `- **Media**: ${ctx.mediaTitle ?? 'Unknown'}${ep} (${ctx.mediaType ?? 'unknown'}, TMDB: \`${ctx.tmdbId ?? 'n/a'}\`)`,
    );
  }
  if (ctx.extra) {
    for (const [key, value] of Object.entries(ctx.extra)) {
      if (value !== undefined) {
        lines.push(`- **${key}**: ${String(value)}`);
      }
    }
  }
  return lines;
}

function formatEnvironmentLines(report: ErrorReport): string[] {
  const env = report.environment;
  if (!env) return [];
  const lines: string[] = [];
  if (env.appName || env.appVersion) {
    lines.push(`- **App**: ${env.appName ?? 'Nuvstream'} ${env.appVersion ?? ''}`.trim());
  }
  if (env.platform || env.osVersion) {
    lines.push(`- **OS**: ${[env.platform, env.osVersion].filter(Boolean).join(' ')}`);
  }
  if (env.runtime) lines.push(`- **Runtime**: ${env.runtime}`);
  if (env.safeModeActive !== undefined) {
    lines.push(`- **Safe Mode**: ${env.safeModeActive ? 'Active' : 'Inactive'}`);
  }
  return lines;
}

/**
 * Formats a single ErrorReport into a self-contained Markdown prompt
 * ready to paste or send straight to an AI coding agent to diagnose and fix.
 */
export function formatErrorReportForAiAgent(
  report: ErrorReport,
  options?: { relatedReports?: readonly ErrorReport[] },
): string {
  const sections: string[] = [];

  sections.push(`# Nuvstream Error Report — AI Fix Request`);
  sections.push(
    `Please diagnose the root cause of this ${report.category.replace('_', ' ')} in the Nuvstream codebase, implement a fix, and verify with tests.`,
  );

  sections.push(
    [
      '## Summary',
      `- **Report ID**: \`${report.id}\``,
      `- **Timestamp**: ${new Date(report.timestamp).toISOString()}`,
      `- **Category**: \`${report.category}\``,
      `- **Severity**: \`${report.severity}\``,
      `- **Title**: ${report.title}`,
      `- **Message**: ${report.message}`,
    ].join('\n'),
  );

  if (report.userNote) {
    sections.push(`## User Description\n${report.userNote}`);
  }

  const contextLines = formatContextLines(report);
  if (contextLines.length > 0) {
    sections.push(`## Context\n${contextLines.join('\n')}`);
  }

  const envLines = formatEnvironmentLines(report);
  if (envLines.length > 0) {
    sections.push(`## Environment\n${envLines.join('\n')}`);
  }

  if (report.stack) {
    sections.push(`## Stack Trace\n\`\`\`\n${report.stack.trim()}\n\`\`\``);
  }

  if (report.componentStack) {
    sections.push(`## React Component Stack\n\`\`\`\n${report.componentStack.trim()}\n\`\`\``);
  }

  const related = (options?.relatedReports ?? []).filter((r) => r.id !== report.id).slice(0, 3);
  if (related.length > 0) {
    const items = related.map(
      (r) => `- [${new Date(r.timestamp).toISOString()}] \`${r.category}\` (${r.title}): ${r.message}`,
    );
    sections.push(`## Recent Prior Errors\n${items.join('\n')}`);
  }

  const hints = CODEBASE_HINTS[report.category] ?? CODEBASE_HINTS.other;
  sections.push(`## Likely Relevant Files\n${hints.map((f) => `- \`${f}\``).join('\n')}`);

  return sections.join('\n\n');
}

/**
 * Formats a batch of related reports (e.g., multiple failing providers) into one AI prompt.
 */
export function formatBatchErrorReportsForAiAgent(reports: readonly ErrorReport[]): string {
  if (reports.length === 0) return '';
  if (reports.length === 1) return formatErrorReportForAiAgent(reports[0]!);

  const primary = reports[0]!;
  const header = [
    `# Nuvstream Batch Error Report (${reports.length} issues) — AI Fix Request`,
    `Please diagnose and fix these ${reports.length} errors captured in Nuvstream.`,
  ].join('\n\n');

  const items = reports.map((r, idx) => {
    const parts = [
      `### ${idx + 1}. ${r.title} (\`${r.category}\`)`,
      `- **Time**: ${new Date(r.timestamp).toISOString()}`,
      `- **Message**: ${r.message}`,
    ];
    const ctx = formatContextLines(r);
    if (ctx.length > 0) parts.push(...ctx);
    if (r.stack) parts.push(`\`\`\`\n${r.stack.trim()}\n\`\`\``);
    return parts.join('\n');
  });

  const envLines = formatEnvironmentLines(primary);
  const envSection = envLines.length > 0 ? `## Environment\n${envLines.join('\n')}` : '';

  return [header, ...items, envSection].filter(Boolean).join('\n\n');
}
