import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PageFetcher, ScrapeRequest, ScrapeResult } from "../src/fetch/fetcher.js";
import type { Clock } from "../src/fetch/throttle.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
export const fixture = (name: string) => readFileSync(path.join(dir, name), "utf8");

/** URL → 中身 の表から返す偽の取得器。呼ばれた順に requests へ記録する。 */
export class FakeFetcher implements PageFetcher {
  readonly requests: ScrapeRequest[] = [];
  constructor(private readonly pages: Record<string, string | Error>) {}

  async scrape(req: ScrapeRequest): Promise<ScrapeResult> {
    this.requests.push(req);
    const page = this.pages[req.url];
    if (page instanceof Error) throw page;
    return {
      url: req.url,
      content: page ?? null,
      error: page === undefined ? "not found" : null,
      creditsConsumed: 1,
      creditsRemaining: 100 - this.requests.length,
      cacheHit: false,
      requestId: `req-${this.requests.length}`,
    };
  }
}

/** sleep すると時計が進むだけの偽の時計。 */
export class FakeClock implements Clock {
  t = 0;
  readonly sleeps: number[] = [];
  now() {
    return this.t;
  }
  async sleep(ms: number) {
    this.sleeps.push(ms);
    this.t += ms;
  }
}
