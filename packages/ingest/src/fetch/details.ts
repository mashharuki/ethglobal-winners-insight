import type { ListCard } from "@ewi/shared";
import ContextDev from "context.dev";
import { DEFAULT_MAX_AGE_MS } from "../config/settings.js";
import type { PageFetcher } from "./fetcher.js";
import type { Clock } from "./throttle.js";
import { systemClock } from "./throttle.js";

export interface DetailFetchResult {
  /** 作品 ID → 詳細ページの Markdown */
  markdown: Map<string, string>;
  failed: { id: string; url: string; error: string }[];
  creditsConsumed: number;
  creditsRemaining: number | null;
  cacheHits: number;
}

export interface DetailFetchOptions {
  onDetail?: (id: string, markdown: string) => Promise<void> | void;
  onProgress?: (done: number, total: number) => void;
}

/** 詳細ページを 1 件ずつ、間隔をあけて取る（既定）。 */
export async function fetchDetailsSequential(
  fetcher: PageFetcher,
  cards: ListCard[],
  opts: DetailFetchOptions = {},
): Promise<DetailFetchResult> {
  const result: DetailFetchResult = {
    markdown: new Map(),
    failed: [],
    creditsConsumed: 0,
    creditsRemaining: null,
    cacheHits: 0,
  };
  let done = 0;
  for (const card of cards) {
    try {
      const res = await fetcher.scrape({
        url: card.url,
        format: "markdown",
        mainContentOnly: true,
      });
      result.creditsConsumed += res.creditsConsumed;
      if (res.creditsRemaining !== null) result.creditsRemaining = res.creditsRemaining;
      if (res.cacheHit) result.cacheHits++;
      if (!res.content?.trim()) {
        result.failed.push({ id: card.id, url: card.url, error: res.error ?? "詳細が空です" });
      } else {
        await opts.onDetail?.(card.id, res.content);
        result.markdown.set(card.id, res.content);
      }
    } catch (err) {
      result.failed.push({ id: card.id, url: card.url, error: String(err) });
    }
    opts.onProgress?.(++done, cards.length);
  }
  return result;
}

export interface BatchOptions extends DetailFetchOptions {
  pollIntervalMs?: number;
  /** これ以上待っても終わらなければ諦める */
  timeoutMs?: number;
  clock?: Clock;
}

const FINAL_STATUSES = new Set(["completed", "cancelled", "failed"]);

/**
 * 詳細ページを Context.dev の Batch でまとめて取る。
 * 大会数が増えたとき向け。並列度は Context.dev 側のプラン上限で決まり、
 * こちらから 2.2 秒間隔を保証できないため、--detail-mode batch を明示したときだけ使う。
 */
export async function fetchDetailsBatch(
  apiKey: string,
  cards: ListCard[],
  opts: BatchOptions = {},
): Promise<DetailFetchResult> {
  const client = new ContextDev({ apiKey });
  const clock = opts.clock ?? systemClock;
  const pollIntervalMs = opts.pollIntervalMs ?? 10_000;
  const timeoutMs = opts.timeoutMs ?? 60 * 60 * 1000;
  const result: DetailFetchResult = {
    markdown: new Map(),
    failed: [],
    creditsConsumed: 0,
    creditsRemaining: null,
    cacheHits: 0,
  };
  if (cards.length === 0) return result;

  const submitted = await client.batch.submit({
    input: {
      mode: "scrape",
      data: {
        urls: cards.map((c) => ({ url: c.url, itemId: c.id })),
        formats: { markdown: true },
        sharedParams: { mainContentOnly: true },
        maxAgeMs: DEFAULT_MAX_AGE_MS,
      },
    },
    tags: ["ethglobal-winners-insight"],
  });

  const started = clock.now();
  let status = submitted.status as string;
  while (!FINAL_STATUSES.has(status)) {
    if (clock.now() - started > timeoutMs) {
      throw new Error(`Batch ${submitted.id} が ${timeoutMs}ms 以内に終わりませんでした`);
    }
    await clock.sleep(pollIntervalMs);
    const current = await client.batch.retrieve(submitted.id);
    status = current.status;
    opts.onProgress?.(
      (current.progress?.succeeded ?? 0) + (current.progress?.failed ?? 0),
      cards.length,
    );
  }
  if (status !== "completed") {
    throw new Error(`Batch ${submitted.id} が ${status} で終わりました`);
  }

  const byId = new Map(cards.map((c) => [c.id, c]));
  let cursor: string | undefined;
  do {
    const page = await client.batch.getResults(submitted.id, cursor ? { cursor } : {});
    for (const item of page.data ?? []) {
      const id = item.itemId ?? "";
      const card = byId.get(id);
      if (item.status === "ok") {
        result.creditsConsumed += item.credits_used ?? 0;
        if (item.result.cache_metadata?.status === "hit") result.cacheHits++;
        const md = item.result.markdown;
        if (md?.success && typeof md.data === "string" && md.data.trim()) {
          result.markdown.set(id, md.data);
          await opts.onDetail?.(id, md.data);
          continue;
        }
      }
      result.failed.push({ id, url: card?.url ?? item.url, error: `batch item ${item.status}` });
    }
    if (page.key_metadata) result.creditsRemaining = page.key_metadata.credits_remaining;
    cursor = page.next_cursor ?? undefined;
  } while (cursor);

  return result;
}
