export type ErrorCategory =
  | 'app_crash'
  | 'provider_error'
  | 'plugin_error'
  | 'playback_error'
  | 'download_error'
  | 'network_error'
  | 'other';

export type ErrorSeverity = 'fatal' | 'error' | 'warning';

export type ErrorReportEnvironment = {
  appName?: string;
  appVersion?: string;
  platform?: string;
  osVersion?: string;
  runtime?: string;
  safeModeActive?: boolean;
};

export type ErrorReportContext = {
  screen?: string;
  operation?: string;
  pluginId?: string;
  pluginName?: string;
  pluginOrigin?: string;
  pluginVersion?: string;
  mediaTitle?: string;
  mediaType?: string;
  tmdbId?: string;
  season?: number | null;
  episode?: number | null;
  extra?: Record<string, string | number | boolean | null>;
};

export type ErrorReport = {
  id: string;
  timestamp: number;
  category: ErrorCategory;
  severity: ErrorSeverity;
  title: string;
  message: string;
  stack?: string;
  componentStack?: string;
  context?: ErrorReportContext;
  environment?: ErrorReportEnvironment;
  userNote?: string;
  sentAt?: number | null;
  sendTarget?: string | null;
};

export type CreateErrorReportInput = {
  category: ErrorCategory;
  severity?: ErrorSeverity;
  title?: string;
  error: unknown;
  componentStack?: string;
  context?: ErrorReportContext;
  environment?: ErrorReportEnvironment;
  userNote?: string;
  knownSecrets?: readonly string[];
};

export type ErrorReportConfig = {
  githubRepo: string;
  githubToken: string;
  webhookUrl: string;
};
