import ContextDev from "context.dev";
import { DEFAULT_MAX_AGE_MS } from "./config.js";
import type { Throttle } from "./throttle.js";

export interface ScrapeRequest {
  url: string;
  format: "html" | "markdown";
  /** HTML を返す範囲を CSS セレクタで絞る（転送量と保存量を減らす） */
  includeSelectors?: string[];
  mainContentOnly?: boolean;
  fresh?: boolean;
}

export interface ScrapeResult {
  url: string;
  content: string | null;
  error: string | null;
  creditsConsumed: number;
  creditsRemaining: number | null;
  cacheHit: boolean;
  requestId: string | null;
}

/** 1 ページを取ってくる道具。テストでは偽物に差し替える。 */
export interface PageFetcher {
  scrape(req: ScrapeRequest): Promise<ScrapeResult>;
}

/** Context.dev の Scrape を、間隔を守って 1 件ずつ呼ぶ実装。 */
export class ContextDevFetcher implements PageFetcher {
  private readonly client: ContextDev;

  constructor(
    apiKey: string,
    private readonly throttle: Throttle,
    private readonly maxAgeMs: number = DEFAULT_MAX_AGE_MS,
  ) {
    this.client = new ContextDev({ apiKey, maxRetries: 2 });
  }

  async scrape(req: ScrapeRequest): Promise<ScrapeResult> {
    await this.throttle.wait();
    const sharedParams: { includeSelectors?: string[]; mainContentOnly?: boolean } = {};
    if (req.includeSelectors?.length) sharedParams.includeSelectors = req.includeSelectors;
    if (req.mainContentOnly) sharedParams.mainContentOnly = true;

    const res = await this.client.web.scrape({
      url: req.url,
      formats: req.format === "html" ? { html: true } : { markdown: true },
      maxAgeMs: req.fresh ? 0 : this.maxAgeMs,
      sharedParams,
      tags: ["ethglobal-winners-insight"],
    });

    const output = req.format === "html" ? res.html : res.markdown;
    const ok = Boolean(output?.success) && typeof output?.data === "string";
    return {
      url: req.url,
      content: ok ? (output.data as string) : null,
      error: ok ? null : describeFailure(output),
      creditsConsumed: res.key_metadata?.credits_consumed ?? 0,
      creditsRemaining: res.key_metadata?.credits_remaining ?? null,
      cacheHit: res.cache_metadata?.status === "hit",
      requestId: res.request_id ?? null,
    };
  }
}

function describeFailure(output: unknown): string {
  if (output && typeof output === "object") {
    const o = output as { error_code?: unknown; message?: unknown };
    const parts = [o.error_code, o.message].filter((v) => typeof v === "string");
    if (parts.length) return parts.join(": ");
  }
  return "content was empty";
}
