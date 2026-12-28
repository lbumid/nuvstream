import { redactSecrets } from '../../utils/redact.ts';
import type {
  CreateErrorReportInput,
  ErrorCategory,
  ErrorReport,
  ErrorReportContext,
  ErrorSeverity,
} from './types.ts';

export const MAX_ERROR_REPORTS = 50;
const DEDUPE_WINDOW_MS = 5_000;

export type ErrorReportStorage = {
  load(): ErrorReport[] | Promise<ErrorReport[]>;
  save(reports: ErrorReport[]): void | Promise<void>;
};

const CATEGORY_TITLES: Record<ErrorCategory, string> = {
  app_crash: 'App crash',
  provider_error: 'Provider error',
  plugin_error: 'Plugin error',
  playback_error: 'Playback error',
  download_error: 'Download error',
  network_error: 'Network error',
  other: 'Reported issue',
};

function defaultSeverity(category: ErrorCategory): ErrorSeverity {
  return category === 'app_crash' ? 'fatal' : 'error';
}

function extractMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || 'Unknown error';
  }
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function extractStack(error: unknown): string | undefined {
  if (error instanceof Error && typeof error.stack === 'string' && error.stack.trim().length > 0) {
    return error.stack;
  }
  return undefined;
}

function sanitizeContext(
  context: ErrorReportContext | undefined,
  knownSecrets: readonly string[],
): ErrorReportContext | undefined {
  if (!context) return undefined;
  const cleanExtra: Record<string, string | number | boolean | null> | undefined = context.extra
    ? Object.fromEntries(
        Object.entries(context.extra).map(([k, v]) => [
          k,
          typeof v === 'string' ? redactSecrets(v, knownSecrets) : v,
        ]),
      )
    : undefined;

  return {
    ...context,
    screen: context.screen ? redactSecrets(context.screen, knownSecrets) : undefined,
    operation: context.operation ? redactSecrets(context.operation, knownSecrets) : undefined,
    mediaTitle: context.mediaTitle ? redactSecrets(context.mediaTitle, knownSecrets) : undefined,
    extra: cleanExtra,
  };
}

function makeId(now: number, seq: number): string {
  return `err_${now.toString(36)}_${seq.toString(36)}`;
}

export class ErrorReportStore {
  private reports: ErrorReport[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly storage?: ErrorReportStorage;
  private readonly clock: () => number;
  private seq = 0;

  constructor(options?: { storage?: ErrorReportStorage; clock?: () => number }) {
    this.storage = options?.storage;
    this.clock = options?.clock ?? Date.now;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): readonly ErrorReport[] => this.reports;

  getById(id: string): ErrorReport | undefined {
    return this.reports.find((r) => r.id === id);
  }

  async hydrate(): Promise<void> {
    if (!this.storage) return;
    const loaded = await this.storage.load();
    if (!Array.isArray(loaded)) return;
    const existingIds = new Set(this.reports.map((r) => r.id));
    const merged = [...this.reports, ...loaded.filter((r) => !existingIds.has(r.id))]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_ERROR_REPORTS);
    this.reports = merged;
    this.emit();
  }

  record(input: CreateErrorReportInput): ErrorReport {
    const now = this.clock();
    const secrets = input.knownSecrets ?? [];
    const rawMessage = extractMessage(input.error);
    const message = redactSecrets(rawMessage, secrets).trim() || 'Unknown error';
    const rawStack = extractStack(input.error);
    const stack = rawStack ? redactSecrets(rawStack, secrets) : undefined;
    const componentStack = input.componentStack
      ? redactSecrets(input.componentStack, secrets)
      : undefined;
    const userNote = input.userNote ? redactSecrets(input.userNote.trim(), secrets) : undefined;

    const context = sanitizeContext(input.context, secrets);
    const title = input.title
      ? redactSecrets(input.title, secrets)
      : context?.pluginName
        ? `${CATEGORY_TITLES[input.category]}: ${context.pluginName}`
        : CATEGORY_TITLES[input.category];

    // Deduplicate identical consecutive errors within a short window.
    const recentDup = this.reports.find(
      (r) =>
        now - r.timestamp <= DEDUPE_WINDOW_MS &&
        r.category === input.category &&
        r.message === message &&
        r.context?.pluginId === context?.pluginId &&
        r.context?.operation === context?.operation,
    );
    if (recentDup) {
      return recentDup;
    }

    const report: ErrorReport = {
      id: makeId(now, ++this.seq),
      timestamp: now,
      category: input.category,
      severity: input.severity ?? defaultSeverity(input.category),
      title,
      message,
      stack,
      componentStack,
      context,
      environment: input.environment,
      userNote,
      sentAt: null,
      sendTarget: null,
    };

    this.reports = [report, ...this.reports].slice(0, MAX_ERROR_REPORTS);
    this.persist();
    this.emit();
    return report;
  }

  markSent(id: string, target: string): void {
    const idx = this.reports.findIndex((r) => r.id === id);
    if (idx === -1) return;
    const next = [...this.reports];
    next[idx] = {
      ...next[idx]!,
      sentAt: this.clock(),
      sendTarget: target,
    };
    this.reports = next;
    this.persist();
    this.emit();
  }

  remove(id: string): void {
    const next = this.reports.filter((r) => r.id !== id);
    if (next.length === this.reports.length) return;
    this.reports = next;
    this.persist();
    this.emit();
  }

  clear(): void {
    if (this.reports.length === 0) return;
    this.reports = [];
    this.persist();
    this.emit();
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      const result = this.storage.save(this.reports);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Storage failure must never throw inside an error handler.
    }
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}
