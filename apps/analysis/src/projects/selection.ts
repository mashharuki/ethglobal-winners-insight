import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sponsorId } from "@ewi/db";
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

// 既存の試験採点を優先する。キャッシュの増減で再開時の抽出対象が変わらないよう、
// ファイルの有無ではなく初回のシードから優先枠を再現する。
export function pilotRows(pool: ProjectRecord[]) {
  return sample(pool, 100, "pilot-v1");
}

export function sponsorSample(pool: ProjectRecord[], top: number, per: number) {
  if (
    !Number.isSafeInteger(top) ||
    !Number.isSafeInteger(per) ||
    top < 1 ||
    per < 1 ||
    top * per > 1000
  )
    throw new Error(
      "--top-sponsors と --per-sponsor は正の整数で、積は投入上限の1000以下にしてください",
    );
  const pilot = new Set(pilotRows(pool).map((row) => row.id));
  const groups = new Map<string, Map<string, ProjectRecord>>();
  for (const row of pool) {
    if (!row.isWinner) continue;
    // judge_comparison と同じく、Finalist 枠を除き同一社の複数賞を1作品にまとめる。
    for (const prize of row.detail?.prizes ?? []) {
      if (prize.isFinalist) continue;
      const id = sponsorId(prize.sponsor);
      const group = groups.get(id) ?? new Map<string, ProjectRecord>();
      group.set(row.id, row);
      groups.set(id, group);
    }
  }
  const ranked = [...groups].sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b, "en"));
  if ((ranked[top - 1]?.[1].size ?? 0) < per)
    throw new Error(
      `各社${per}作品を確保できるのは${ranked.filter(([, g]) => g.size >= per).length}社です。社数か作品数を減らしてください`,
    );
  const unique = new Map<string, ProjectRecord>();
  const sponsors = ranked.slice(0, top).map(([id, group]) => {
    // 全員が受賞者なので sample はシード付きの順列になる。社ごとに独立して抽出する。
    const selected = sample([...group.values()], group.size, "sponsor-v1:" + id)
      .sort((a, b) => Number(pilot.has(b.id)) - Number(pilot.has(a.id)))
      .slice(0, per);
    for (const row of selected) unique.set(row.id, row);
    return { id, eligible: group.size, selected: selected.map((row) => row.id) };
  });
  return { sponsors, rows: [...unique.values()] };
}
