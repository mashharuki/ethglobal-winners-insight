import { type ListCard, ListCardSchema } from "@ewi/shared";
import * as cheerio from "cheerio";
import { ETHGLOBAL_ORIGIN } from "../config/settings.js";

/** `/showcase/arcbook-twp2a` → { slug: "arcbook", id: "twp2a" } */
export function splitShowcasePath(path: string): { slug: string; id: string } | null {
  const m = /^\/showcase\/([a-z0-9-]*)-([a-z0-9]{5})\/?$/i.exec(path);
  // 作品名に英数字を含まない場合、slug が空の /showcase/-<id> もある。
  if (m?.[1] === undefined || !m[2]) return null;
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
  previousEvent: string | null;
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

  const links = $('a[href*="page="]')
    .toArray()
    .map((el) => new URL($(el).attr("href") ?? "", ETHGLOBAL_ORIGIN).searchParams);
  const hasNextPage = links.some((params) => Number(params.get("page")) === currentPage + 1);
  const previousEvent =
    links.find((params) => Number(params.get("page")) === currentPage - 1)?.get("events") ?? null;
  return { cards, hasNextPage, previousEvent };
}
