import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectRecord } from "@ewi/shared";
import { z } from "zod";
import { modelId, region } from "../config/bedrock.js";
import { infer, instructions } from "./agent.js";
import { Analysis, classify, contextFor, kinds } from "./classify.js";

const Result = z.object({
  fingerprint: z.string(),
  modelId: z.string(),
  region: z.string(),
  projectId: z.string(),
  eventSlug: z.string(),
  analyzedAt: z.iso.datetime(),
  insight: Analysis,
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
});
export type Report = z.infer<typeof Result>;

/** 同じ種類のタグが両方で見つかった場合は、再現可能な辞書判定を出典として残す。 */
export function tagsFor(record: ProjectRecord, report?: Report) {
  const dict = classify(contextFor(record));
  return kinds.flatMap((kind) =>
    [...new Set([...dict[kind], ...(report?.insight[kind] ?? [])])].map((tag) => ({
      kind,
      tag,
      source: dict[kind].includes(tag) ? "dict" : "llm",
    })),
  );
}

export class CacheMiss extends Error {}

/** 入力、モデル、スキルのいずれかが変わった場合はキャッシュを共有しない。 */
export async function analyze(
  record: ProjectRecord,
  dir: string,
  judge: boolean,
  run = infer,
  cacheOnly = false,
  score = false,
) {
  const context = contextFor(record);
  if (!context.description && !context.howItsMade)
    throw new Error("作品の詳細がありません。公開版ではなく詳細取得済みのデータが必要です");
  const { id: projectId, eventSlug } = record;
  // 取得日時や受賞情報だけの変更で再推論しないよう、実際にモデルへ渡す内容を使う。
  const key = JSON.stringify([modelId, region, instructions(judge, score), context]);
  const fingerprint = createHash("sha256").update(key).digest("hex");
  const folder = join(dir, eventSlug);
  // 採点付きの再実行で、以前の定性レビューを上書きしない。
  const file = join(folder, `${projectId}-${score ? "score" : judge ? "judge" : "summary"}.json`);
  try {
    const saved = Result.parse(JSON.parse(await readFile(file, "utf8")));
    if (
      saved.projectId === projectId &&
      saved.eventSlug === eventSlug &&
      saved.modelId === modelId &&
      saved.region === region &&
      (!score || saved.insight.review?.scores) &&
      saved.fingerprint === fingerprint &&
      Boolean(saved.insight.review) === judge
    )
      return { report: saved, file, cached: true };
  } catch (error) {
    // ファイルが存在しない場合だけ新規扱いにする。破損や権限エラーは上書きせず通知する。
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      throw new Error("保存済みの結果を読み取れません。再課金防止のため停止します");
  }
  if (cacheOnly)
    throw new CacheMiss(`一致する保存済みの分析がありません: ${eventSlug}/${projectId}`);
  await mkdir(folder, { recursive: true });
  const result = await run(context, judge, score);
  const report = Result.parse({
    projectId,
    eventSlug,
    modelId,
    region,
    fingerprint,
    analyzedAt: new Date().toISOString(),
    ...result,
  });
  // DB 書き込み前に退避し、保存処理に失敗しても再推論しない。
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  // 書き込み中に停止しても、不完全な JSON が次回のキャッシュとして読まれないようにする。
  await rename(temp, file);
  return { report, file, cached: false };
}
