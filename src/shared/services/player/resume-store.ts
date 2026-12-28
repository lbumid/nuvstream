import type { PluginStore } from '../plugins/database.ts';

const PREFIX = 'resume:';

export function getResumePosition(store: PluginStore, key: string): number {
  const raw = store.getSetting(`${PREFIX}${key}`);
  if (!raw) return 0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function saveResumePosition(store: PluginStore, key: string, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  store.setSetting(`${PREFIX}${key}`, String(Math.floor(seconds)));
}
