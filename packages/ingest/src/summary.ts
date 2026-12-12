import type { ProjectRecord } from "@ewi/shared";

export interface SponsorRow {
  sponsor: string;
  prizes: number;
  projects: number;
}

/** スポンサー別の受賞数（同じ作品が同じスポンサーの賞を 2 つ取ったら prizes は 2、projects は 1）。 */
export function sponsorRanking(records: ProjectRecord[], includeFinalist = false): SponsorRow[] {
  const rows = new Map<string, { prizes: number; projects: Set<string> }>();
  for (const r of records) {
    for (const p of r.detail?.prizes ?? []) {
      if (p.isFinalist && !includeFinalist) continue;
      const row = rows.get(p.sponsor) ?? { prizes: 0, projects: new Set<string>() };
      row.prizes++;
      row.projects.add(r.id);
      rows.set(p.sponsor, row);
    }
  }
  return [...rows.entries()]
    .map(([sponsor, v]) => ({ sponsor, prizes: v.prizes, projects: v.projects.size }))
    .sort((a, b) => b.prizes - a.prizes || a.sponsor.localeCompare(b.sponsor));
}

export interface EventSummary {
  eventSlug: string;
  submissions: number;
  winners: number;
  finalists: number;
  multiPrizeWinners: number;
  sponsors: SponsorRow[];
}

/** 公開してよい集計だけをまとめる（説明文は含めない）。 */
export function summarize(eventSlug: string, records: ProjectRecord[]): EventSummary {
  const winners = records.filter((r) => r.isWinner);
  return {
    eventSlug,
    submissions: records.length,
    winners: winners.length,
    finalists: records.filter((r) => r.isFinalist).length,
    multiPrizeWinners: winners.filter(
      (r) => (r.detail?.prizes.filter((p) => !p.isFinalist).length ?? 0) >= 2,
    ).length,
    sponsors: sponsorRanking(records),
  };
}

export function summaryToMarkdown(s: EventSummary): string {
  const lines = [
    `## ${s.eventSlug}`,
    "",
    `- 提出作: ${s.submissions}`,
    `- 受賞作（ファイナリストを含む）: ${s.winners}`,
    `- ファイナリスト: ${s.finalists}`,
    `- スポンサー賞を 2 つ以上取った作品: ${s.multiPrizeWinners}`,
    "",
    "| スポンサー | 賞の数 | 作品数 |",
    "| --- | ---: | ---: |",
    ...s.sponsors.map((r) => `| ${r.sponsor} | ${r.prizes} | ${r.projects} |`),
  ];
  return `${lines.join("\n")}\n`;
}
