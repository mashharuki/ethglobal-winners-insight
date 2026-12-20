import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type ProjectRecord, ProjectRecordSchema } from "@ewi/shared";

/** judge_comparison と同様に、大会全体の受賞記録を確認してから個々の詳細不足を除く。 */
export async function candidates(root: string, events: string[], eligibleOnly: boolean) {
  const records: ProjectRecord[] = [];
  const ids = new Set<string>();
  for (const slug of events) {
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) throw new Error("大会名が不正です");
    const rows = ProjectRecordSchema.array().parse(
      JSON.parse(await readFile(join(root, slug, "projects.json"), "utf8")),
    );
    if (eligibleOnly && !rows.some((r) => r.isWinner)) continue;
    for (const row of rows) {
      if (row.eventSlug !== slug || ids.has(row.id))
        throw new Error("大会の不一致または作品 ID の重複があります");
      ids.add(row.id);
      if (row.detail?.description?.trim() || row.detail?.howItsMade?.trim()) records.push(row);
    }
  }
  return records;
}

// 同じデータとシードなら、ファイル順が変わっても同じ作品を抽出する。
// 受賞情報は抽出だけに使い、モデルに送信する contextFor には含めない。
export function sample<T extends { id: string; isWinner: boolean }>(
  rows: T[],
  limit: number,
  seed: string,
) {
  if (!rows.length) return [];
  const ranked = rows
    .map((row) => ({
      row,
      key: createHash("sha256")
        .update(JSON.stringify([seed, row.id]))
        .digest("hex"),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
  const n = Math.min(limit, rows.length);
  const wins = ranked.filter((x) => x.row.isWinner);
  // 受賞枠だけを四捨五入し、残りを未受賞枠にすると、端数があっても合計は必ず n 件になる。
  const quota = Math.round((n * wins.length) / rows.length);
  return [...wins.slice(0, quota), ...ranked.filter((x) => !x.row.isWinner).slice(0, n - quota)]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((x) => x.row);
}
