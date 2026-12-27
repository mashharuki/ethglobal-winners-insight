import { readQuery } from "@ewi/db/query";
import type { ChatAnswer, ChatPoint } from "@ewi/openapi";
import { type Material, TrendNewsSchema } from "@ewi/shared";
import { queries, rows } from "../db/queries.js";
import { type Language, messages } from "./messages.js";
import { type EvidenceRequest, headlineTerms, mentions, type Review } from "./request.js";

const announcements = readQuery("api/announcements");
const materials = readQuery("api/materials");
type Article = {
  publisher: string;
  checked: Date | null;
  ok: boolean;
  url: string | null;
  title: string | null;
  summary: string | null;
  published: string | null;
};
const features: Record<Exclude<Material["feature"], "">, [string, string]> = {
  sdk_call: ["SDK 呼び出し", "SDK calls"],
  contract_call: ["コントラクト呼び出し", "Contract calls"],
  test_assertion: ["テストの検証式", "Test assertions"],
  setup: ["セットアップ", "Setup instructions"],
  run_command: ["実行コマンド", "Run commands"],
  architecture: ["構成の説明", "Architecture"],
  limitations: ["制約の記載", "Limitations"],
  problem: ["課題の提示", "Problem statement"],
  demo: ["デモ", "Demo"],
  results: ["結果の提示", "Results"],
};
type Finding = {
  kind: Material["kind"];
  total: number;
  reviewed: number;
  feature: keyof typeof features | null;
  hits: number | null;
  example: {
    title: string;
    event: string;
    url: string;
    locator: string;
    revision: string | null;
  } | null;
};

async function inspectMaterials(request: EvidenceRequest, en: boolean, report: ChatAnswer) {
  const { kinds, event, sponsor, project, prize } = request;
  const results = await rows<Finding>(materials, [kinds, event, sponsor, project, prize]);
  const labels = en
    ? { code: "Code", presentation: "Presentations", docs: "Documentation" }
    : { code: "コード", presentation: "プレゼン", docs: "ドキュメント" };
  const lines: string[] = [];
  for (const kind of kinds) {
    const group = results.filter((x) => x.kind === kind);
    if (kind === "presentation" && project) {
      group.sort((a, b) =>
        (a.example?.locator ?? "").localeCompare(b.example?.locator ?? "", "en", { numeric: true }),
      );
    }
    if (!group[0]) continue;
    if (lines.length) lines.push("");
    const { reviewed, total } = group[0];
    lines.push(
      en
        ? `**${labels[kind]}** · inspected ${reviewed} of ${total} winners`
        : `**${labels[kind]}** · 受賞作 ${total} 件中 ${reviewed} 件を確認`,
    );
    for (const { feature, hits, example } of group) {
      if (!feature || !example) continue;
      const name = features[feature][en ? 1 : 0];
      const id = `[M${report.rows.length + 1}]`;
      lines.push(`- ${name} · ${hits} / ${reviewed} ${id}`);
      report.rows.push({
        sourceType: kind,
        label: `${id} ${example.title} · ${example.event}`,
        value: name,
        detail: example.locator,
        url: example.url,
      });
    }
  }
  report.answer =
    lines.join("\n") +
    "\n\n" +
    (en
      ? "These patterns describe the inspected versions. Unchecked sources are unknown. Submission versions and reasons for winning are unconfirmed."
      : "確認できた版での特徴です。未確認の資料は集計から除きました。提出時点の版や受賞理由は特定できません。");
  return results.some((r) => r.feature);
}

function recommendationIssue(
  en: boolean,
  stale: boolean,
  relevant: boolean,
  enough: boolean,
  conflict: boolean,
) {
  if (stale) return en ? "update unavailable" : "更新未確認";
  if (!relevant) return en ? "no matching headline in 90 days" : "90日以内の関連見出しなし";
  if (!enough) return en ? "fewer than five entries" : "提出5件未満の期間または大会あり";
  if (conflict)
    return en ? "insufficient or conflicting evidence" : "実績または発表から推奨を裏付けられません";
  return "";
}

async function inspectTrends(
  { terms, event, overview }: EvidenceRequest,
  language: Language,
  report: ChatAnswer,
) {
  const en = language === "en",
    m = messages(language);
  const records = await rows<Article>(announcements);
  const headlines = records.flatMap((row) => (row.title ? [row.title] : []));
  const selected = overview ? headlineTerms(headlines, terms) : terms;
  const { current, previous } = await queries.periodRates(selected);
  function chart(title: string, points: ChatPoint[]) {
    if (points[0]) points[0].label = m.overall;
    report.charts?.push({ title, points, kind: "topics", display: "table" });
  }
  chart(en ? "Last 12 months (UTC)" : "直近12か月（UTC）", current);
  chart(en ? "Prior 12 months (UTC)" : "その前の12か月（UTC）", previous);
  const local = event ? await queries.topicRates(event, selected) : undefined;
  if (event && local) chart(event, local);
  const now = Date.now();
  const clocks: string[] = [];
  let stale = false;
  for (const publisher of ["ef", "base"]) {
    const state = records.find((r) => r.publisher === publisher);
    const time = state?.checked;
    const fresh = !!(time && state.ok && +time <= now && now - +time <= 48 * 3600000);
    if (!fresh) stale = true;
    clocks.push(
      `${publisher === "ef" ? "Ethereum Foundation" : "Base"} · ${time?.toISOString().slice(0, 16).replace("T", " ") ?? "—"}${fresh ? "" : en ? " (unavailable)" : "（更新未確認）"}`,
    );
  }
  report.note +=
    (en ? " Last successful update (UTC) · " : " 最終取得成功（UTC）· ") + clocks.join(" / ");
  const lines: string[] = [];
  let supported = 0;
  const cited = new Map<string, string>();
  for (const point of current.slice(1)) {
    const term = point.label;
    const earlier = previous.find((p) => p.label === term);
    const specific = local?.find((p) => p.label === term);
    const enough =
      point.submissions >= 5 &&
      earlier &&
      earlier.submissions >= 5 &&
      (!local || (specific && specific.submissions >= 5));
    const decreasing =
      earlier && point.winners * earlier.submissions < earlier.winners * point.submissions;
    // テーマは固定の辞書から選ぶ。部分文字列で AI と chain などを混同しない。

    // 本文での付随的な言及だけでは対象技術の動向と判断しない。
    const matches = records.filter((a) => a.title && mentions(a.title, term));
    const warning = matches.find((a) =>
      /\b(deprecat\w*|sunset\w*|discontinu\w*|shutdown|closing|retir\w*|end of support)\b/i.test(
        `${a.title} ${a.summary}`,
      ),
    );
    const match = warning ?? matches[0];
    const parsed = match && TrendNewsSchema.safeParse({ ...match, publishedOn: match.published });
    const article = parsed?.success ? parsed.data : undefined;
    let ref = "";
    if (article) {
      ref = cited.get(article.url) ?? `[N${cited.size + 1}]`;
      if (!cited.has(article.url)) {
        cited.set(article.url, ref);
        report.rows.push({
          sourceType: "announcement",
          url: article.url,
          label: `${ref} ${article.title}`,
          publishedOn: article.publishedOn,
          value: article.publisher === "ef" ? "Ethereum Foundation" : "Base",
          detail: article.summary,
        });
      }
    }
    const reason = recommendationIssue(
      en,
      stale,
      !!article,
      !!enough,
      !!(decreasing || warning || !point.winners || (specific && !specific.winners)),
    );
    if (!reason) supported++;
    const name = selected.find((t) => t.toLowerCase() === term) ?? term;
    const before = earlier ? m.pct(earlier.winners, earlier.submissions) : m.pct(0, 0);
    const previousRate = en ? `prior year ${before}` : `前期 ${before}`;
    lines.push(
      [
        `- ${name} · ${point.winners}/${point.submissions} (${m.pct(point.winners, point.submissions)}, ${previousRate})`,
        ref,
        reason,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  const ready = supported > 0 && (supported === selected.length || overview === true);
  const heading = en
    ? "**Last 12 months · winners / submissions**"
    : "**直近12か月の受賞作数 / 提出数**";
  const hold = en
    ? "I’m withholding a recommendation. Keyword matches and announcements alone do not predict awards."
    : "テーマの推奨は保留します。単語の出現や公式発表だけでは受賞の見込みを判断できません。";
  report.answer = [report.answer, heading + "\n" + lines.join("\n"), ready ? "" : hold]
    .filter(Boolean)
    .join("\n\n");
  return ready;
}

export async function reviewEvidence(
  request: EvidenceRequest,
  language: Language,
): Promise<Review> {
  const report: ChatAnswer = { answer: "", note: messages(language).note, rows: [], charts: [] };
  const found =
    !request.kinds.length || (await inspectMaterials(request, language === "en", report));
  const ready = !request.terms.length || (await inspectTrends(request, language, report));
  return { mode: found && ready ? "explain" : "hold", report };
}
