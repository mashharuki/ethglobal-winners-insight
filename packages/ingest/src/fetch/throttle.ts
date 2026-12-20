import { MIN_REQUEST_INTERVAL_MS } from "../config/settings.js";

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * 直前のリクエスト開始から intervalMs 以上あけてから次を通す。
 * 呼び出しは直列に並ぶので、同時に投げても間隔は守られる。
 */
export class Throttle {
  private last: number | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly intervalMs: number,
    private readonly clock: Clock = systemClock,
  ) {
    if (intervalMs < MIN_REQUEST_INTERVAL_MS) {
      throw new Error(
        `リクエスト間隔は ${MIN_REQUEST_INTERVAL_MS}ms 以上にしてください（指定: ${intervalMs}ms）`,
      );
    }
  }

  wait(): Promise<void> {
    const next = this.queue.then(async () => {
      if (this.last !== null) {
        const elapsed = this.clock.now() - this.last;
        if (elapsed < this.intervalMs) {
          await this.clock.sleep(this.intervalMs - elapsed);
        }
      }
      this.last = this.clock.now();
    });
    this.queue = next.catch(() => {});
    return next;
  }
}
