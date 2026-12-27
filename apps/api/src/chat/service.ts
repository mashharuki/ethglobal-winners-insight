import type { Research, research } from "@ewi/analysis/chat";
import type { ChatAnswer, ChatChart, ChatRow } from "@ewi/openapi";
import { getSummary, queries } from "../db/queries.js";
import { reviewEvidence } from "./evidence.js";
import { type Language, messages } from "./messages.js";
import { explain, requestEvidence } from "./request.js";
import { intent, statistics } from "./statistics.js";

export type Analyst = typeof research;

export async function ask(
  question: string,
  history: string[] = [],
  analyst?: Analyst,
  progress?: Parameters<Analyst>[3],
  language: Language = "ja",
): Promise<ChatAnswer> {
  const m = messages(language);

  // 公開 Lambda には Agent を渡さず、定型集計だけで回答して有料推論を防ぐ。
  if (!analyst) return statistics(intent(question), m);
  const { db, artifacts } = createResearch(language);
  const input = { question, history, language };
  const request = requestEvidence(input);
  if (request)
    return explain(await reviewEvidence(request, language), input, analyst, db, progress);
  const answer = await analyst(question, history, db, progress, language);
  const { evidence, rows, charts } = artifacts();
  return { answer, note: [m.ai, ...evidence].join(" "), rows, charts };
}

// ローカルでは質問ごと、AWS の非公開関数ではツール呼び出しごとに集計結果を分離する。
export function createResearch(language: Language) {
  const m = messages(language);
  const { fmt, pct } = m;
  // 出典はリクエストごとに分離し、モデルが生成したリンクを使わない。
  const sources = new Map<string, ChatRow>();
  const evidence = new Set<string>();
  function cite(p: {
    id: string;
    title: string;
    url: string;
    eventSlug: string;
    isWinner: boolean;
  }) {
    if (/^https:\/\/ethglobal\.com\/showcase\/[a-zA-Z0-9_-]+$/.test(p.url)) {
      sources.set(p.id, {
        label: p.title,
        value: p.eventSlug,
        detail: p.isWinner ? m.winner : m.other,
        url: p.url,
      });
    }
    return { ...p, title: p.title.slice(0, 120), url: undefined };
  }
  // Agent が同じ条件を再検索しても、同じグラフは一度だけ表示する。
  const charts = new Map<string, ChatChart>();
  function addChart(chart: ChatChart) {
    charts.set(JSON.stringify([chart.title, chart.points]), chart);
  }
  const db: Research = {
    async rates({ eventSlug, terms, display }) {
      const points = await queries.topicRates(eventSlug, terms);
      if (!points[0]?.submissions) return { message: m.unavailable };
      // グラフとモデルへの入力に同じ集計を使い、生成文から数値を抽出しない。
      points[0].label = m.overall;
      const title = `${eventSlug ?? m.all} · ${m.topics}`;
      addChart({ title, display, points, kind: "topics" });
      return { title, points: points.map((x) => ({ ...x, rate: pct(x.winners, x.submissions) })) };
    },
    async statistics(topic) {
      const result = await statistics(topic, m);
      result.charts?.forEach(addChart);
      evidence.add(result.answer);
      // グラフの未反映年は描画用に 0 を持つ。モデルには未反映を明記した行だけを渡す。
      if (topic === "trends")
        return { answer: result.answer, note: result.note, rows: result.rows };
      return result;
    },
    async lookup(kind, keyword) {
      const list =
        kind === "events"
          ? await queries.events()
          : kind === "tags"
            ? await queries.tags()
            : await queries.sponsors();
      const matches = list.filter((item) =>
        Object.values(item).some(
          (v) => typeof v === "string" && v.toLowerCase().includes(keyword?.toLowerCase() ?? ""),
        ),
      );
      return { total: matches.length, items: matches.slice(0, 12) };
    },
    async event(slug) {
      const summary = await getSummary(slug);
      if (!summary) return null;
      evidence.add(`${slug} · ${fmt(summary.winners)} / ${fmt(summary.submissions)} ${m.won}`);
      return { ...summary, sponsors: summary.sponsors.slice(0, 10) };
    },
    // 件数は条件に一致した全作品で数え、モデルには先頭5件だけを例として渡す。
    async projects(p) {
      const page = await queries.projects([
        p.eventSlug,
        p.sponsorId,
        p.tag,
        p.winner,
        p.finalist,
        p.keyword,
        5,
        0,
      ]);
      if (!page) return null;
      return {
        total: page.total,
        items: page.items.map((item) => ({ ...cite(item), tagline: item.tagline?.slice(0, 220) })),
      };
    },
    async project(id) {
      const item = await queries.project(id);
      if (!item) return null;
      return {
        ...cite(item),
        tagline: item.tagline?.slice(0, 220),
        prizes: item.prizes.slice(0, 8),
        tags: item.tags.slice(0, 20),
      };
    },
  };
  return {
    db,
    artifacts: () => ({
      evidence: [...evidence],
      rows: [...sources.values()].slice(0, 10),
      charts: [...charts.values()],
    }),
  };
}
