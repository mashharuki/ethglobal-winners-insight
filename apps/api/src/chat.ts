import type { Research, research } from "@ewi/analysis/chat";
import type { ChatAnswer, ChatChart, ChatRow } from "@ewi/openapi";
import { getSummary, queries } from "./database.js";

const fmt = (n: number) => n.toLocaleString("ja-JP");
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "集計対象なし");
const row = (label: string, value: string, detail: string): ChatRow => ({ label, value, detail });
const reply = (answer: string, note: string, rows: ChatRow[] = []): ChatAnswer => ({
  answer,
  note,
  rows,
});
const note = "取得時点の記録です。受賞作にはファイナリストを含み、結果未反映の大会もあります。";

// よくある質問はローカルで分類する。モデルの応答も固定の分岐だけに使い、SQL は生成しない。
function intent(question: string) {
  const q = question.normalize("NFKC").toLowerCase();
  if (/独自性|独創|オリジナ|originality/.test(q)) return "originality";
  if (/技術.*(難|評価|受賞|レベル)|難易度|technicality|difficulty/.test(q)) return "difficulty";
  if (/スポンサー|sponsor/.test(q)) return "sponsors";
  if (/推移|年別|年ごと|年度|トレンド|trend/.test(q)) return "trends";
  if (/大会.*(多|ランキング)|多.*大会|event ranking/.test(q)) return "events";
  if (/全体|全大会|受賞率|総数|何作品|何件|overall/.test(q)) return "overall";
  return undefined;
}

async function compare(topic: "difficulty" | "originality") {
  const data = await queries.comparison();
  const coverage = data.find((x) => x.metric === "coverage");
  const groups = data.filter((x) => x.metric === topic);
  const tech = topic === "difficulty";
  const count = tech
    ? groups.reduce((n, r) => n + r.sample, 0)
    : (data.find((x) => x.metric === "originalityCoverage")?.sample ?? 0);
  const basis = `受賞記録のある大会で、対象 ${fmt(coverage?.sample ?? 0)} 作品中、レビュー済み ${fmt(coverage?.positive ?? 0)} 件、${tech ? "技術難易度" : "独自性"}の採点済み ${fmt(count)} 件。`;
  // ごく少数の事例をランキングにしない。個別のスコアや審査本文も返さない。
  const usable = groups.filter((x) => x.sample >= 5);
  if (usable.length < 2)
    return reply(
      tech
        ? "技術難易度と受賞率の関係を比較するには、採点済みの作品が足りません。"
        : "独自性の高い受賞作の割合を比較できるスポンサーがまだ揃っていません。",
      basis +
        (tech
          ? " 2つ以上の点数帯で各5作品以上が必要です。"
          : " 2社以上で各5作品以上の採点済み受賞作が必要です。"),
    );
  if (tech) {
    // 受賞作だけを選んで採点した場合、受賞率の比較に使える対照群がない。
    if (usable.every((x) => x.positive === x.sample) || usable.every((x) => x.positive === 0)) {
      return reply("受賞作と未受賞作の両方の採点が必要です。", basis);
    }
    usable.sort((a, b) => Number(a.label) - Number(b.label));
    const low = usable[0],
      high = usable.at(-1);
    if (!low || !high) throw new Error("比較対象が不足しています");
    return reply(
      `技術難易度${high.label}点の受賞率は${pct(high.positive, high.sample)}、${low.label}点は${pct(low.positive, low.sample)}です。`,
      `${basis} 5段階のAI評価です。各5作品以上の点数帯を表示しています。因果関係は示しません。`,
      usable.map((x) =>
        row(
          `難易度 ${x.label} / 5`,
          pct(x.positive, x.sample),
          `${fmt(x.positive)} / ${fmt(x.sample)} 作品が受賞`,
        ),
      ),
    );
  }
  const top = usable
    .sort((a, b) => b.positive / b.sample - a.positive / a.sample || b.sample - a.sample)
    .slice(0, 5);
  return reply(
    "採点済みのスポンサー受賞作のうち、独自性が5点中4点以上の割合が高い順です。",
    `${basis} 各社5作品以上が対象です。受賞作の傾向からスポンサーの審査基準は断定できません。`,
    top.map((x) =>
      row(
        x.label,
        pct(x.positive, x.sample),
        `${fmt(x.positive)} / ${fmt(x.sample)} 作品が4点以上`,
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
): Promise<ChatAnswer> {
  if (!analyst) return statistics(intent(question));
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
        ...row(p.title, p.eventSlug, p.isWinner ? "受賞記録あり" : "受賞記録なし"),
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
      if (!points[0]?.submissions)
        return { message: "対象大会に受賞記録がありません。受賞率は不明です。" };
      // グラフとモデルへの入力に同じ集計を使い、生成文から数値を抽出しない。
      const title = `${eventSlug ?? "全対象大会"} · キーワード別受賞率`;
      addChart({ title, display, points });
      return { title, points: points.map((x) => ({ ...x, rate: pct(x.winners, x.submissions) })) };
    },
    async statistics(topic) {
      const result = await statistics(topic);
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
      evidence.add(
        slug + " " + fmt(summary.submissions) + "作品中" + fmt(summary.winners) + "作品が受賞",
      );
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
  const answer = await analyst(question, history, db, progress);
  return {
    ...reply(
      answer,
      ["AIによる分析です。取得時点のデータで、結果未反映の大会もあります。", ...evidence].join(" "),
      [...sources.values()].slice(0, 10),
    ),
    charts: [...charts.values()],
  };
}

async function statistics(topic: ReturnType<typeof intent>): Promise<ChatAnswer> {
  switch (topic) {
    case "difficulty":
    case "originality":
      return compare(topic);
    case "overall": {
      const d = await queries.dashboard();
      if (!d?.submissions)
        return reply("まだ集計できる作品がありません。", "大会データの投入後にお試しください。");
      return reply(`全${fmt(d.events)}大会の受賞率は${pct(d.winners, d.submissions)}です。`, note, [
        row("提出作品", fmt(d.submissions), "作品"),
        row("受賞作品", fmt(d.winners), "作品"),
        row("ファイナリスト", fmt(d.finalists), "作品"),
      ]);
    }
    case "trends": {
      const years = await queries.trends();
      return {
        ...reply(
          "開催年ごとの受賞率です。",
          note,
          years.map((x) =>
            row(
              x.year === null ? "開催年不明" : `${x.year}年`,
              pct(x.winners, x.submissions),
              `${fmt(x.winners)} / ${fmt(x.submissions)} 作品`,
            ),
          ),
        ),
        charts: [
          {
            title: "開催年別の受賞率",
            display: "bar",
            points: years.map((x) => ({
              label: x.year === null ? "開催年不明" : `${x.year}年`,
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
        "受賞作品数が多い大会の上位5件です。",
        note,
        events.map((x) => row(x.name, `${fmt(x.winners)}作品`, `提出 ${fmt(x.submissions)} 作品`)),
      );
    }
    case "sponsors": {
      const sponsors = (await queries.sponsors())
        .sort((a, b) => b.projects - a.projects)
        .slice(0, 5);
      return reply(
        "受賞作品数が多いスポンサーの上位5社です。",
        "同じ作品への複数の賞は1作品と数え、ファイナリスト枠は除きます。",
        sponsors.map((x) =>
          row(x.name, `${fmt(x.projects)}作品`, `${fmt(x.events)}大会・${fmt(x.prizes)}件の賞`),
        ),
      );
    }
    default:
      return reply(
        "この質問に対応する集計はまだありません。",
        "全体の受賞率、年別の推移、大会やスポンサーの上位、技術難易度、独自性について質問できます。",
      );
  }
}
