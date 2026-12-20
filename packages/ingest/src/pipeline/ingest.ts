import type { IngestReport, ProjectDetail, ProjectRecord } from "@ewi/shared";
import type { DetailFetchResult } from "../fetch/details.js";
import { fetchDetailsSequential } from "../fetch/details.js";
import type { PageFetcher } from "../fetch/fetcher.js";
import { crawlEventList } from "../fetch/listPages.js";
import { parseDetailMarkdown } from "../parse/parseDetail.js";
import type { RawStore } from "../storage/rawStore.js";
import { buildRecords, buildReport, isWinnerCard } from "./records.js";

export interface IngestOptions {
  eventSlug: string;
  fetcher: PageFetcher;
  raw: RawStore;
  maxPages?: number;
  /** 詳細を取る件数の上限（試し取り用） */
  limitDetails?: number;
  /** true なら一覧だけ取り、詳細ページは取らない */
  listOnly?: boolean;
  allProjects?: boolean;
  resume?: boolean;
  /** 詳細の取り方を差し替える（Batch を使うとき） */
  fetchDetails?: (
    cards: Parameters<typeof fetchDetailsSequential>[1],
  ) => Promise<DetailFetchResult>;
  log?: (msg: string) => void;
  now?: () => Date;
}

export interface IngestOutput {
  records: ProjectRecord[];
  report: IngestReport;
  failed: DetailFetchResult["failed"];
}

/**
 * 1 大会分を取り込む。
 * 1. 一覧ページを全部取り、賞ロゴの付いたカード（受賞作）を選ぶ
 * 2. 既定は受賞作のみ、明示指定時は全作品の詳細を取る（非受賞作の詳細は取らない）
 * 3. 生データを raw/ に保存し、解析結果をレコードにまとめる
 */
export async function runIngest(opts: IngestOptions): Promise<IngestOutput> {
  const now = opts.now ?? (() => new Date());
  const log = opts.log ?? (() => {});
  const startedAt = now().toISOString();

  const list = await crawlEventList(opts.fetcher, opts.eventSlug, {
    maxPages: opts.maxPages,
    readPage: opts.resume ? (page) => opts.raw.readPage(page) : undefined,
    onPage: async (page, result) => {
      if (result.content !== null) await opts.raw.saveListPage(page, result.content);
      log(`一覧 ${page} ページ目を取得${result.cacheHit ? "（キャッシュ）" : ""}`);
    },
  });

  const winners = list.cards.filter(isWinnerCard);
  log(`作品 ${list.cards.length} 件、うち賞ロゴ付き ${winners.length} 件`);

  let detailFetch: DetailFetchResult | null = null;
  const details = new Map<string, ProjectDetail>();
  const candidates = opts.allProjects ? list.cards : winners;
  const selected = opts.listOnly ? [] : candidates.slice(0, opts.limitDetails);
  const saved =
    opts.resume && selected.length ? await opts.raw.readDetails() : new Map<string, string>();
  const targets = selected.filter((card) => {
    const md = saved.get(card.id);
    if (!md?.trim()) return true;
    details.set(card.id, parseDetailMarkdown(md));
    return false;
  });
  if (opts.resume) log(`詳細を ${details.size} 件再利用、残り ${targets.length} 件`);
  if (targets.length) {
    const fetchDetails =
      opts.fetchDetails ??
      ((cards) =>
        fetchDetailsSequential(opts.fetcher, cards, {
          onDetail: (id, md) => opts.raw.saveDetail(id, md),
          onProgress: (done, total) => log(`詳細 ${done}/${total}`),
        }));
    detailFetch = await fetchDetails(targets);
    for (const [id, md] of detailFetch.markdown) details.set(id, parseDetailMarkdown(md));
  }

  const finishedAt = now().toISOString();
  const records = buildRecords(opts.eventSlug, list.cards, details, finishedAt);
  const report = buildReport({
    eventSlug: opts.eventSlug,
    startedAt,
    finishedAt,
    listPages: list.pages,
    cards: list.cards,
    winners,
    details,
    detailFetch,
    detailsRequested: targets.length,
  });
  return { records, report, failed: detailFetch?.failed ?? [] };
}
