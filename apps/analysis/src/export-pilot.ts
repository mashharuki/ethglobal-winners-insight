import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { analyze } from "./projects/batch.js";
import { PublicAnalysis } from "./projects/public.js";
import { candidates, pilotRows, sponsorSample } from "./projects/selection.js";

const [path, top, per, ...extra] = process.argv.slice(2);
if (extra.length || (top === undefined) !== (per === undefined))
  throw new Error("社数と作品数を指定してください");
if (!path) throw new Error("出力先を指定してください");
const data = fileURLToPath(new URL("../../../data/", import.meta.url));
const events = (await readdir(join(data, "public"), { withFileTypes: true }))
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
// 試験時と同じ母集団・件数・シードで対象を再現し、別の試行のキャッシュが混ざるのを防ぐ。
const pool = await candidates(data, events, true);
const plan = top === undefined ? undefined : sponsorSample(pool, Number(top), Number(per));
const rows = plan?.rows ?? pilotRows(pool);
if (!plan && rows.length !== 100) throw new Error("試験採点の対象が100件に達していません");
const scores = [];
for (const row of rows) {
  // 試験時の作品・モデル・採点指示と一致するキャッシュだけを使用し、再推論しない。
  const { report: r } = await analyze(row, join(data, "analysis"), true, undefined, true, true);
  const points = r.insight.review?.scores;
  if (!points) throw new Error(`採点データがありません: ${row.id}`);
  // 要約や審査コメントをローカルに留めるため、AWS に渡す項目を明示する。
  scores.push({
    id: r.projectId,
    event: r.eventSlug,
    model: r.modelId,
    fingerprint: r.fingerprint,
    analyzed: r.analyzedAt,
    input: r.inputTokens,
    output: r.outputTokens,
    ...points,
  });
}
// 全件の検証後に所有者だけが読めるファイルを新規作成する。既存の出力は上書きしない。
const payload = PublicAnalysis.parse({ action: "analysis", scores });
if (plan) {
  // 独自性の欠損は集計に入らないため、各社の抽出枠内で比較条件を満たすか確認する。
  const rated = new Set(scores.filter((s) => s.originality !== null).map((s) => s.id));
  const coverage = plan.sponsors.map(({ id, selected }) => ({
    sponsor: id,
    originality: selected.filter((key) => rated.has(key)).length,
  }));
  console.table(coverage);
  if (coverage.filter((s) => s.originality >= 5).length < 2)
    console.warn("この抽出分だけでは比較に必要な5作品以上のスポンサーが2社に達しません");
}
await writeFile(path, JSON.stringify(payload), { flag: "wx", mode: 0o600 });
console.log({
  events: new Set(rows.map((r) => r.eventSlug)).size,
  projects: scores.length,
  winners: rows.filter((r) => r.isWinner).length,
  technicality: scores.filter((r) => r.technicality !== null).length,
  originality: scores.filter((r) => r.originality !== null).length,
});
