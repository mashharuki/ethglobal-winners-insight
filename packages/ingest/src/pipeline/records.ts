import type { IngestReport, ListCard, ProjectDetail, ProjectRecord } from "@ewi/shared";
import { FINALIST_ORG_ID } from "../config/settings.js";
import type { DetailFetchResult } from "../fetch/details.js";
import type { ScrapeResult } from "../fetch/fetcher.js";
import { parseDetailMarkdown } from "../parse/parseDetail.js";
import { parseListHtml } from "../parse/parseList.js";

/** 賞ロゴが 1 つでも付いたカード（ファイナリストを含む）を受賞作とみなす。 */
export function isWinnerCard(card: ListCard): boolean {
  return card.prizeOrgIds.length > 0;
}

function isFinalistCard(card: ListCard): boolean {
  return card.prizeOrgIds.includes(FINALIST_ORG_ID);
}

export function buildRecords(
  eventSlug: string,
  cards: ListCard[],
  details: Map<string, ProjectDetail>,
  scrapedAt: string,
): ProjectRecord[] {
  return cards.map((card) => {
    const detail = details.get(card.id) ?? null;
    const detailHasPrize = Boolean(detail && detail.prizes.length > 0);
    return {
      id: card.id,
      slug: card.slug,
      url: card.url,
      eventSlug,
      title: card.title,
      tagline: card.tagline,
      isWinner: isWinnerCard(card) || detailHasPrize,
      isFinalist: isFinalistCard(card) || Boolean(detail?.prizes.some((p) => p.isFinalist)),
      prizeOrgIds: card.prizeOrgIds,
      detail,
      scrapedAt,
    };
  });
}

export function buildReport(input: {
  eventSlug: string;
  startedAt: string;
  finishedAt: string;
  listPages: ScrapeResult[];
  cards: ListCard[];
  winners: ListCard[];
  details: Map<string, ProjectDetail>;
  detailFetch: DetailFetchResult | null;
  detailsRequested: number;
}): IngestReport {
  let prizeLines = 0;
  let prizeLinesParsed = 0;
  for (const d of input.details.values()) {
    prizeLinesParsed += d.prizes.length;
    prizeLines += d.prizes.length + d.unparsedPrizeLines.length;
  }
  const listCredits = input.listPages.reduce((sum, p) => sum + p.creditsConsumed, 0);
  const lastRemaining =
    input.detailFetch?.creditsRemaining ??
    [...input.listPages].reverse().find((p) => p.creditsRemaining !== null)?.creditsRemaining ??
    null;

  return {
    eventSlug: input.eventSlug,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    listPages: input.listPages.length,
    cards: input.cards.length,
    winnerCards: input.winners.length,
    finalistCards: input.cards.filter(isFinalistCard).length,
    detailsRequested: input.detailsRequested,
    detailsFetched: input.details.size,
    detailsFailed: input.detailFetch?.failed.length ?? 0,
    prizeLines,
    prizeLinesParsed,
    prizeParseRate: prizeLines === 0 ? null : prizeLinesParsed / prizeLines,
    creditsConsumed: listCredits + (input.detailFetch?.creditsConsumed ?? 0),
    creditsRemaining: lastRemaining,
    cacheHits:
      input.listPages.filter((p) => p.cacheHit).length + (input.detailFetch?.cacheHits ?? 0),
  };
}

/** 保存済みの生データだけから一覧と詳細を組み立て直す（ネットワークを使わない）。 */
export function reparse(
  listPages: { page: number; html: string }[],
  detailMarkdown: Map<string, string>,
): { cards: ListCard[]; details: Map<string, ProjectDetail> } {
  const cards: ListCard[] = [];
  const seen = new Set<string>();
  for (const { page, html } of listPages) {
    for (const card of parseListHtml(html, page).cards) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      cards.push(card);
    }
  }
  const details = new Map<string, ProjectDetail>();
  for (const [id, md] of detailMarkdown) details.set(id, parseDetailMarkdown(md));
  return { cards, details };
}
