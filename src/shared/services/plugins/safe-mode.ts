import type { SafeModeBridge, SafeModeState } from './types.ts';

export const CRASH_WINDOW_MS = 60_000;
export const CRASH_THRESHOLD = 2;

export class SafeModeGuard {
  private readonly bridge: SafeModeBridge;
  private readonly clock: () => number;
  private readonly windowMs: number;
  private readonly threshold: number;

  constructor(
    bridge: SafeModeBridge,
    clock: () => number = Date.now,
    windowMs = CRASH_WINDOW_MS,
    threshold = CRASH_THRESHOLD,
  ) {
    this.bridge = bridge;
    this.clock = clock;
    this.windowMs = windowMs;
    this.threshold = threshold;
  }

  async getState(): Promise<SafeModeState> {
    const now = this.clock();
    const current = await this.bridge.readState();
    const recent = current.crashTimestamps.filter((ts) => now - ts >= 0 && now - ts <= this.windowMs);
    if (recent.length === current.crashTimestamps.length) return current;
    const pruned: SafeModeState = { ...current, crashTimestamps: recent };
    await this.bridge.writeState(pruned);
    return pruned;
  }

  async recordCrash(timestampMs: number = this.clock()): Promise<SafeModeState> {
    const current = await this.bridge.readState();
    const recent = [...current.crashTimestamps, timestampMs]
      .filter((ts) => timestampMs - ts >= 0 && timestampMs - ts <= this.windowMs)
      .sort((a, b) => a - b);
    const active = current.active || recent.length >= this.threshold;
    const updated: SafeModeState = {
      active,
      crashTimestamps: recent,
      triggeredAt: active ? (current.triggeredAt ?? timestampMs) : null,
    };
    await this.bridge.writeState(updated);
    return updated;
  }

  async exitSafeMode(): Promise<SafeModeState> {
    return this.bridge.exitSafeMode();
  }
}
