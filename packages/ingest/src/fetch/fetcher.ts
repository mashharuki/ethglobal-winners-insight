import * as cheerio from "cheerio";
import ContextDev from "context.dev";
import { DEFAULT_MAX_AGE_MS } from "../config/settings.js";
import type { Throttle } from "./throttle.js";

export interface ScrapeRequest {
  url: string;
  format: "html" | "markdown";
  /** HTML を返す範囲を CSS セレクタで絞る（保存量を減らす） */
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

  /**
   * constructor
   * @param apiKey 
   * @param throttle 
   * @param maxAgeMs 
   */
  constructor(
    apiKey: string,
    private readonly throttle: Throttle,
    private readonly maxAgeMs: number = DEFAULT_MAX_AGE_MS,
  ) {
    this.client = new ContextDev({ apiKey, maxRetries: 2 });
  }

  /**
   * Scrape a page using Context.dev API with throttling.
   * @param req 
   * @returns 
   */
  async scrape(req: ScrapeRequest): Promise<ScrapeResult> {
    await this.throttle.wait();
    // Showcase はブラウザ描画時に page が消えることがある。元の HTTP 応答を使う。
    const list = req.format === "html";
    // call scrape API 
    const res = await this.client.web.scrape({
      url: req.url,
      formats: list ? { bytes: true } : { markdown: true },
      maxAgeMs: req.fresh ? 0 : this.maxAgeMs,
      sharedParams: req.mainContentOnly ? { mainContentOnly: true } : {},
      tags: ["ethglobal-winners-insight"],
    });

    const output = list ? res.bytes : res.markdown;
    let content: string | null = null;
    if (list && res.bytes?.success && res.bytes.data?.base64) {
      const html = Buffer.from(res.bytes.data.base64, "base64").toString("utf8");
      if (req.includeSelectors?.length) {
        // bytes はサーバー側の includeSelectors が効かないため、保存前に絞る。
        const $ = cheerio.load(html);
        content = $.html($(req.includeSelectors.join(",")));
      } else {
        content = html;
      }
    } else if (!list && res.markdown?.success && typeof res.markdown.data === "string") {
      content = res.markdown.data;
    }
    return {
      url: req.url,
      content,
      error: content === null ? describeFailure(output) : null,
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
