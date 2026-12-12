import { type ListCard, ListCardSchema } from "@ewi/shared";
import * as cheerio from "cheerio";
import { DEFAULT_MAX_LIST_PAGES, ETHGLOBAL_ORIGIN } from "./config.js";
import type { PageFetcher, ScrapeResult } from "./fetcher.js";

/** 一覧ページの HTML のうち、カードとページ送りのリンクだけを受け取る。 */
export const LIST_INCLUDE_SELECTORS = ['a[href^="/showcase/"]', 'a[href*="page="]'];

export function buildListUrl(eventSlug: string, page: number): string {
  const url = new URL("/showcase", ETHGLOBAL_ORIGIN);
  url.searchParams.set("events", eventSlug);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}

/** `/showcase/arcbook-twp2a` → { slug: "arcbook", id: "twp2a" } */
export function splitShowcasePath(path: string): { slug: string; id: string } | null {
  const m = /^\/showcase\/([a-z0-9-]+)-([a-z0-9]{5})\/?$/i.exec(path);
  if (!m?.[1] || !m[2]) return null;
  return { slug: m[1].toLowerCase(), id: m[2].toLowerCase() };
}

/** `https://cdn.ethglobal.com/organizations/pfyco/square-logo/default.png` → "pfyco" */
export function orgIdFromLogoUrl(src: string): string | null {
  const m = /\/organizations\/([a-z0-9]+)\//i.exec(src);
  return m?.[1]?.toLowerCase() ?? null;
}

export interface ParsedListPage {
  cards: ListCard[];
  /** 次のページへのリンクがあったか */
  hasNextPage: boolean;
}

export function parseListHtml(html: string, currentPage: number): ParsedListPage {
  const $ = cheerio.load(html);
  const cards: ListCard[] = [];
  const seen = new Set<string>();

  $('a[href^="/showcase/"]').each((_, el) => {
    const a = $(el);
    const href = a.attr("href") ?? "";
    const parts = splitShowcasePath(href);
    if (!parts || seen.has(parts.id)) return;

    const title = a.find("h2").first().text().trim();
    if (!title) return;
    seen.add(parts.id);

    const tagline = a.find("p").first().text().trim() || null;
    // 大会名は丸いラベル（rounded-full の div）に入っている
    const eventName = a.find("div.rounded-full").first().text().trim() || null;
    const prizeOrgIds = a
      .find('img[alt="prize"]')
      .toArray()
      .map((img) => orgIdFromLogoUrl($(img).attr("src") ?? ""))
      .filter((id): id is string => id !== null);

    cards.push(
      ListCardSchema.parse({
        id: parts.id,
        slug: parts.slug,
        url: new URL(href, ETHGLOBAL_ORIGIN).toString(),
        title,
        tagline,
        eventName,
        prizeOrgIds,
      }),
    );
  });

  const nextPage = currentPage + 1;
  const hasNextPage = $('a[href*="page="]')
    .toArray()
    .some((el) => {
      const href = $(el).attr("href") ?? "";
      const page = new URL(href, ETHGLOBAL_ORIGIN).searchParams.get("page");
      return page !== null && Number(page) === nextPage;
    });

  return { cards, hasNextPage };
}

export interface ListCrawlResult {
  cards: ListCard[];
  pages: ScrapeResult[];
}

export interface ListCrawlOptions {
  maxPages?: number;
  /** 取得した HTML を保存する（解析だけをやり直せるように） */
  onPage?: (page: number, result: ScrapeResult) => Promise<void> | void;
}

/**
 * 大会の一覧ページを 1 ページ目から順に取り、カードが 0 枚になるか
 * 次ページのリンクがなくなったところで止める。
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

  for (let page = 1; page <= maxPages; page++) {
    const result = await fetcher.scrape({
      url: buildListUrl(eventSlug, page),
      format: "html",
      includeSelectors: LIST_INCLUDE_SELECTORS,
    });
    pages.push(result);
    await opts.onPage?.(page, result);

    if (result.content === null) {
      throw new Error(`一覧ページ ${page} の取得に失敗しました: ${result.error}`);
    }
    const parsed = parseListHtml(result.content, page);
    if (parsed.cards.length === 0) {
      if (page === 1) {
        // HTML の構造が変わった可能性が高い。黙って空の結果を返さない
        throw new Error(
          `一覧の 1 ページ目からカードが 1 枚も取れませんでした（event=${eventSlug}）。` +
            "大会 slug の誤りか、ページ構造の変更を疑ってください。",
        );
      }
      break;
    }
    for (const card of parsed.cards) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      cards.push(card);
    }
    if (!parsed.hasNextPage) break;
  }

  return { cards, pages };
}
