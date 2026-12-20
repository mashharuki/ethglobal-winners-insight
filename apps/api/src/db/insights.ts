import type { Insights } from "@ewi/openapi";
import { queries } from "./queries.js";

type Comparison = Awaited<ReturnType<typeof queries.comparison>>;

// 画面とチャットで比較対象を揃える。少数のグループは集計値も公開しない。
export function comparisonGroups(rows: Comparison, metric: "difficulty" | "originality") {
  return rows
    .filter((r) => r.metric === metric && r.sample >= 5)
    .map(({ label, sample, positive }) => ({ label, sample, positive }));
}

export async function insights(): Promise<Insights> {
  const rows = await queries.comparison();
  const coverage = rows.find((r) => r.metric === "coverage");
  const difficulty = comparisonGroups(rows, "difficulty").sort(
    (a, b) => Number(a.label) - Number(b.label),
  );
  const originality = comparisonGroups(rows, "originality").sort(
    (a, b) => b.positive / b.sample - a.positive / a.sample || b.sample - a.sample,
  );
  // 受賞作だけを採点した場合など、対照群がない比較は表示しない。
  const both =
    difficulty.some((g) => g.positive > 0) && difficulty.some((g) => g.positive < g.sample);
  return {
    eligible: coverage?.sample ?? 0,
    reviewed: coverage?.positive ?? 0,
    // 採点済みの総数には、件数が少なく比較グラフから除外した評価段階も含める。
    technicalityScored: rows.reduce(
      (sum, r) => (r.metric === "difficulty" ? sum + r.sample : sum),
      0,
    ),
    originalityScored: rows.find((r) => r.metric === "originalityCoverage")?.sample ?? 0,
    difficulty: difficulty.length >= 2 && both ? difficulty : [],
    originality: originality.length >= 2 ? originality : [],
  };
}
