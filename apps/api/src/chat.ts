import type { Research, research } from "@ewi/analysis/chat";
import type { ChatAnswer, ChatChart, ChatRow } from "@ewi/openapi";
import { getSummary, queries } from "./db/queries.js";

import { type Language, messages } from "./messages.js";

type Copy = ReturnType<typeof messages>;
const row = (label: string, value: string, detail: string): ChatRow => ({ label, value, detail });
const reply = (answer: string, note: string, rows: ChatRow[] = []): ChatAnswer => ({
  answer,
  note,
  rows,
});

// よくある質問はローカルで分類する。モデルの応答も固定の分岐だけに使い、SQL は生成しない。
function intent(question: string) {
  const q = question.normalize("NFKC").toLowerCase();
  if (/独自性|独創|オリジナ|originality/.test(q)) return "originality";
  if (/技術.*(難|評価|受賞|レベル)|難易度|technicality|difficulty/.test(q)) return "difficulty";
  if (/スポンサー|sponsor/.test(q)) return "sponsors";
  if (/推移|年別|年ごと|年度|トレンド|trend|by year|yearly|annual/.test(q)) return "trends";
  if (/大会.*(多|ランキング)|多.*大会|event ranking|events?.*(most|top|winner)|top events/.test(q))
    return "events";
  if (
    /全体|全大会|受賞率|総数|何作品|何件|overall|win rates?|award rates?|how many projects/.test(q)
  )
    return "overall";
  return undefined;
}

async function compare(topic: "difficulty" | "originality", m: Copy) {
  const { fmt, pct } = m;
  const data = await queries.comparison();
  const coverage = data.find((x) => x.metric === "coverage");
  const groups = data.filter((x) => x.metric === topic);
  const tech = topic === "difficulty";
  const count = tech
    ? groups.reduce((n, r) => n + r.sample, 0)
    : (data.find((x) => x.metric === "originalityCoverage")?.sample ?? 0);
  const basis = m.basis(coverage?.sample ?? 0, coverage?.positive ?? 0, count, tech);
  // ごく少数の事例をランキングにしない。個別のスコアや審査本文も返さない。
  const usable = groups.filter((x) => x.sample >= 5);
  if (usable.length < 2)
    return reply(
      tech ? m.needDifficulty : m.needOriginality,
      basis + (tech ? m.needGroups : m.needSponsors),
    );
  if (tech) {
    // 受賞作だけを選んで採点した場合、受賞率の比較に使える対照群がない。
    if (usable.every((x) => x.positive === x.sample) || usable.every((x) => x.positive === 0)) {
      return reply(m.needBoth, basis);
    }
    usable.sort((a, b) => Number(a.label) - Number(b.label));
    const low = usable[0],
      high = usable.at(-1);
    if (!low || !high) throw new Error("比較対象が不足しています");
    return reply(
      m.difficulty(
        high.label,
        pct(high.positive, high.sample),
        low.label,
        pct(low.positive, low.sample),
      ),
      basis + m.difficultyNote,
      usable.map((x) =>
        row(
          `${m.level} ${x.label} / 5`,
          pct(x.positive, x.sample),
          `${fmt(x.positive)} / ${fmt(x.sample)} ${m.won}`,
        ),
      ),
    );
  }
  const top = usable
    .sort((a, b) => b.positive / b.sample - a.positive / a.sample || b.sample - a.sample)
    .slice(0, 5);
  return reply(
    m.originality,
    basis + m.originalityNote,
    top.map((x) =>
      row(
        x.label,
        pct(x.positive, x.sample),
        `${fmt(x.positive)} / ${fmt(x.sample)} ${m.scoredHigh}`,
      ),
    ),
  );
}

export type Analyst = typeof research;

export async function ask(
  question: string,
  history: string[] = [],
  analyst?: Analyst,
  progress?: Parameters<Analyst>[3],
  language: Language = "ja",
): Promise<ChatAnswer> {
  const m = messages(language);
  const { fmt, pct } = m;
  if (!analyst) return statistics(intent(question), m);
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
        ...row(p.title, p.eventSlug, p.isWinner ? m.winner : m.other),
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
  const answer = await analyst(question, history, db, progress, language);
  return {
    ...reply(answer, [m.ai, ...evidence].join(" "), [...sources.values()].slice(0, 10)),
    charts: [...charts.values()],
  };
}

async function statistics(topic: ReturnType<typeof intent>, m: Copy): Promise<ChatAnswer> {
  const { fmt, pct, note } = m;
  switch (topic) {
    case "difficulty":
    case "originality":
      return compare(topic, m);
    case "overall": {
      const d = await queries.dashboard();
      if (!d?.submissions) return reply(m.empty, m.importFirst);
      return reply(m.rate(d.events, pct(d.winners, d.submissions)), note, [
        row(m.submitted, fmt(d.submissions), m.projects),
        row(m.winners, fmt(d.winners), m.projects),
        row(m.finalists, fmt(d.finalists), m.projects),
      ]);
    }
    case "trends": {
      const years = await queries.trends();
      return {
        ...reply(
          m.yearly,
          note,
          years.map((x) =>
            row(
              m.year(x.year),
              pct(x.winners, x.submissions),
              `${fmt(x.winners)} / ${fmt(x.submissions)} ${m.projects}`,
            ),
          ),
        ),
        charts: [
          {
            title: m.years,
            kind: "years",
            display: "bar",
            points: years.map((x) => ({
              label: m.year(x.year),
              submissions: x.submissions,
              winners: x.winners,
            })),
          },
        ],
      };
    }
    case "events": {
      const events = (await queries.events()).sort((a, b) => b.winners - a.winners).slice(0, 5);
      return reply(
        m.events,
        note,
        events.map((x) =>
          row(x.name, `${fmt(x.winners)} ${m.projects}`, `${m.submitted} ${fmt(x.submissions)}`),
        ),
      );
    }
    case "sponsors": {
      const sponsors = (await queries.sponsors())
        .sort((a, b) => b.projects - a.projects)
        .slice(0, 5);
      return reply(
        m.sponsors,
        m.sponsorNote,
        sponsors.map((x) =>
          row(x.name, `${fmt(x.projects)} ${m.projects}`, m.prizes(x.events, x.prizes)),
        ),
      );
    }
    default:
      return reply(m.unsupported, m.help);
  }
}
