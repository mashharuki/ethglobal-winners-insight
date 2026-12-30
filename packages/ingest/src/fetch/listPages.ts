import type { ListCard } from "@ewi/shared";
import { DEFAULT_MAX_LIST_PAGES, ETHGLOBAL_ORIGIN } from "../config/settings.js";
import { type ParsedListPage, parseListHtml } from "../parse/parseList.js";
import type { PageFetcher, ScrapeResult } from "./fetcher.js";

/** 一覧ページの HTML のうち、カードとページ送りのリンクだけを受け取る。 */
const LIST_INCLUDE_SELECTORS = ['a[href^="/showcase/"]', 'a[href*="page="]'];

export function buildListUrl(eventSlug: string, page: number): string {
  const url = new URL("/showcase", ETHGLOBAL_ORIGIN);
  url.searchParams.set("events", eventSlug);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}

export class ListPageError extends Error {}

export interface ListCrawlResult {
  cards: ListCard[];
  pages: ScrapeResult[];
}

export interface ListCrawlOptions {
  maxPages?: number;
  readPage?: (page: number) => Promise<string | undefined>;
  /** 取得した HTML を保存する（解析だけをやり直せるように） */
  onPage?: (page: number, result: ScrapeResult) => Promise<void> | void;
}

/** 
 * 保存済みの連続したページだけを再利用。
 * 重複・空ページは一度だけキャッシュを避けて再試行する。
 */
export async function crawlEventList(
  fetcher: PageFetcher,
  eventSlug: string,
  opts: ListCrawlOptions = {},
): Promise<ListCrawlResult> {
  const maxPages = opts.maxPages ?? DEFAULT_MAX_LIST_PAGES;
  const cards: ListCard[] = [];
  const seen = new Set<string>();
  const pages: ScrapeResult[] = [];
  let readPage = opts.readPage;
  let previousLastId: string | undefined;

  for (let page = 1; page <= maxPages; page++) {
    const url = buildListUrl(eventSlug, page);
    const saved = await readPage?.(page);
    const request = (fresh: boolean) =>
      fetcher.scrape({
        url,
        format: "html",
        includeSelectors: LIST_INCLUDE_SELECTORS,
        fresh,
      });
    let result: ScrapeResult = saved
      ? {
          url,
          content: saved,
          error: null,
          creditsConsumed: 0,
          creditsRemaining: null,
          cacheHit: false,
          requestId: null,
        }
      : await request(false);
    if (!saved) readPage = undefined;
    let parsed = parseResult(result, page);
    const hasNewId = (card: ListCard) => !seen.has(card.id);
    // 32 件ずつ進む一覧では、前ページ末尾の 1 件だけが最終ページに残ることがある。
    const validPage = (p: ParsedListPage) =>
      p.cards.some(hasNewId) ||
      (page > 1 &&
        !p.hasNextPage &&
        p.previousEvent === eventSlug &&
        p.cards.length === 1 &&
        p.cards[0]?.id === previousLastId);
    if (!validPage(parsed)) {
      readPage = undefined;
      const retry = await request(true);
      retry.creditsConsumed += result.creditsConsumed;
      retry.cacheHit ||= result.cacheHit;
      result = retry;
      parsed = parseResult(result, page);
      if (!validPage(parsed)) {
        const reason = parsed.cards.length ? "既出の作品だけです" : "カードが 1 枚もありません";
        throw new ListPageError(`一覧 ${page} ページ目に${reason}（event=${eventSlug}）`);
      }
    }
    previousLastId = parsed.cards.at(-1)?.id;
    pages.push(result);
    if (!readPage) await opts.onPage?.(page, result);
    for (const card of parsed.cards) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      cards.push(card);
    }
    if (!parsed.hasNextPage) break;
    if (page === maxPages && opts.maxPages === undefined) {
      throw new ListPageError(
        `一覧が既定の上限 ${maxPages} ページを超えました。--max-pages と --resume で続けてください`,
      );
    }
  }
  return { cards, pages };
}

function parseResult(result: ScrapeResult, page: number) {
  if (result.content === null) {
    throw new ListPageError(`一覧ページ ${page} の取得に失敗しました: ${result.error}`);
  }
  return parseListHtml(result.content, page);
}
