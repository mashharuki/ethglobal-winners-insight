import type { ChatQuestion } from "@ewi/openapi";
export type Language = NonNullable<ChatQuestion["language"]>;

// リクエストごとに文言を選び、同時に届いた別言語の質問に影響させない。
export function messages(language: Language) {
  const en = language === "en";
  const fmt = (n: number) => n.toLocaleString(en ? "en-US" : "ja-JP");
  // 対象作品がゼロの場合は、受賞者ゼロの 0% と区別する。
  const pct = (n: number, d: number) =>
    d ? `${((100 * n) / d).toFixed(1)}%` : en ? "No data" : "集計対象なし";
  return {
    fmt,
    pct,
    note: en
      ? "Winners include finalists. Results were missing for some events at collection time."
      : "取得時点の記録です。受賞作にはファイナリストを含み、結果未反映の大会もあります。",
    basis: (n: number, reviewed: number, scored: number, tech: boolean) =>
      en
        ? `Of ${fmt(n)} projects at events with recorded awards, ${fmt(reviewed)} were reviewed and ${fmt(scored)} scored for ${tech ? "technical difficulty" : "originality"}.`
        : `受賞記録のある大会で、対象 ${fmt(n)} 作品中、レビュー済み ${fmt(reviewed)} 件、${tech ? "技術難易度" : "独自性"}の採点済み ${fmt(scored)} 件。`,
    needDifficulty: en
      ? "Not enough scored projects to compare technical difficulty with win rates."
      : "技術難易度と受賞率の関係を比較するには、採点済みの作品が足りません。",
    needOriginality: en
      ? "Not enough sponsors to compare originality scores among winners."
      : "独自性の高い受賞作の割合を比較できるスポンサーがまだ揃っていません。",
    needGroups: en
      ? " At least two score groups with five projects each are required."
      : " 2つ以上の点数帯で各5作品以上が必要です。",
    needSponsors: en
      ? " At least two sponsors with five scored winners each are required."
      : " 2社以上で各5作品以上の採点済み受賞作が必要です。",
    needBoth: en
      ? "Both winners and non-winners need scores."
      : "受賞作と未受賞作の両方の採点が必要です。",
    difficulty: (high: string, highRate: string, low: string, lowRate: string) =>
      en
        ? `Win rates were ${highRate} at difficulty ${high} and ${lowRate} at difficulty ${low}.`
        : `技術難易度${high}点の受賞率は${highRate}、${low}点は${lowRate}です。`,
    difficultyNote: en
      ? " AI scores use a five-point scale. Groups with fewer than five projects are excluded. This does not establish causation."
      : " 5段階のAI評価です。各5作品以上の点数帯を表示しています。因果関係は示しません。",
    level: en ? "Difficulty" : "難易度",
    won: en ? "won" : "作品が受賞",
    originality: en
      ? "Sponsors ranked by the share of scored winners with an originality score of 4 or 5."
      : "採点済みのスポンサー受賞作のうち、独自性が5点中4点以上の割合が高い順です。",
    originalityNote: en
      ? " Each sponsor has at least five scored projects. These results do not establish judging criteria."
      : " 各社5作品以上が対象です。受賞作の傾向からスポンサーの審査基準は断定できません。",
    scoredHigh: en ? "scored at least 4" : "作品が4点以上",
    winner: en ? "Award recorded" : "受賞記録あり",
    other: en ? "No award recorded" : "受賞記録なし",
    unavailable: en
      ? "No awards recorded. The win rate is unknown."
      : "対象大会に受賞記録がありません。受賞率は不明です。",
    overall: en ? "Overall" : "全体",
    all: en ? "All eligible events" : "全対象大会",
    topics: en ? "Win rate by keyword" : "キーワード別受賞率",
    ai: en
      ? "AI analysis. Some event results were unavailable when collected."
      : "AIによる分析です。取得時点のデータで、結果未反映の大会もあります。",
    empty: en ? "No projects available yet." : "まだ集計できる作品がありません。",
    importFirst: en ? "Import event data and try again." : "大会データの投入後にお試しください。",
    rate: (events: number, rate: string) =>
      en
        ? `The win rate across ${fmt(events)} events was ${rate}.`
        : `全${fmt(events)}大会の受賞率は${rate}です。`,
    submitted: en ? "Submissions" : "提出作品",
    winners: en ? "Winners" : "受賞作品",
    finalists: en ? "Finalists" : "ファイナリスト",
    projects: en ? "projects" : "作品",
    missingRate: en
      ? "Results unavailable. Exclude from rate comparisons."
      : "結果未反映。受賞率の比較対象外です。",
    yearly: en ? "Win rates by event year." : "開催年ごとの受賞率です。",
    year: (year: number | null) =>
      year === null ? (en ? "Unknown year" : "開催年不明") : en ? String(year) : `${year}年`,
    years: en ? "Win rate by year" : "開催年別の受賞率",
    events: en ? "Top five events by number of winners." : "受賞作品数が多い大会の上位5件です。",
    sponsors: en
      ? "Top five sponsors by number of winning projects."
      : "受賞作品数が多いスポンサーの上位5社です。",
    sponsorNote: en
      ? "Each project counts once per sponsor. Finalist slots are excluded."
      : "同じ作品への複数の賞は1作品と数え、ファイナリスト枠は除きます。",
    prizes: (events: number, prizes: number) =>
      en
        ? `${fmt(events)} events · ${fmt(prizes)} awards`
        : `${fmt(events)}大会・${fmt(prizes)}件の賞`,
    unsupported: en
      ? "This question is not supported yet."
      : "この質問に対応する集計はまだありません。",
    help: en
      ? "Ask about overall win rates, annual trends, top events or sponsors, technical difficulty, or originality."
      : "全体の受賞率、年別の推移、大会やスポンサーの上位、技術難易度、独自性について質問できます。",
  };
}
