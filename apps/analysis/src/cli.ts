import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { connect, migrate } from "@ewi/db";
import { ProjectRecordSchema } from "@ewi/shared";
import { modelId, region } from "./config/bedrock.js";
import { analyze, tagsFor } from "./projects/batch.js";
import { checkProject, save } from "./projects/store.js";

const data = fileURLToPath(new URL("../../../data/", import.meta.url));
const flag = { type: "boolean" } as const;
const str = { type: "string" } as const;

async function main() {
  const { values: v } = parseArgs({
    options: {
      event: str,
      project: str,
      limit: str,
      "all-events": flag,
      judge: flag,
      score: flag,
      public: flag,
      bedrock: flag,
      "save-db": flag,
      "cache-only": flag,
      help: flag,
    },
  });
  if (v.help) {
    console.log(
      "pnpm analyze (--event <slug> | --all-events) [--project <id>] [--limit <件数>] [--public] [--bedrock | --cache-only] [--judge [--score]] [--save-db]",
    );
    return;
  }
  // 料金はモデル・リージョンごとに異なるため、必要に応じて 100 万トークン単価を指定する。
  const rates = [
    process.env.BEDROCK_INPUT_USD_PER_MILLION,
    process.env.BEDROCK_OUTPUT_USD_PER_MILLION,
  ];
  const [inputRate, outputRate] = rates.map(Number);
  if (
    rates.some((v) => v !== undefined) &&
    !rates.every((v) => v?.trim() && Number.isFinite(Number(v)) && Number(v) >= 0)
  )
    throw new Error("入力と出力の単価を両方指定してください");
  const ai = v.bedrock || v["cache-only"];
  // 作品数を省略した場合、辞書分類は全件、モデルを使うモードは 1 件を上限にする。
  const limit = Number(v.limit ?? (ai ? 1 : Number.MAX_SAFE_INTEGER));
  if (
    Boolean(v.event) === Boolean(v["all-events"]) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    (v.project !== undefined && (!v.event || !/^[a-z0-9]{5}$/.test(v.project))) ||
    (v.score && !v.judge) ||
    (v.judge && !ai) ||
    (v.public && ai) ||
    (v.bedrock && v["cache-only"])
  )
    throw new Error("引数が不正です。--help を確認してください");
  const valid = /^[a-z0-9][a-z0-9-]{0,99}$/;
  // 公開データの大会一覧を基準にし、分析結果の保存先を大会として走査しない。
  const events = v.event
    ? [v.event]
    : (await readdir(join(data, "public"))).filter((x) => valid.test(x)).sort();
  if (v["save-db"] && !process.env.DATABASE_URL) throw new Error("DATABASE_URL が未設定です");
  const db = v["save-db"] ? connect(process.env.DATABASE_URL ?? "") : undefined;
  let count = 0,
    calls = 0,
    cached = 0,
    inputTokens = 0,
    outputTokens = 0,
    skipped = 0;
  if (ai) console.log({ modelId, region, limit, judge: Boolean(v.judge) });
  try {
    if (db) {
      await db.connect();
      await migrate(db);
    }
    outer: for (const event of events) {
      if (!valid.test(event)) throw new Error("大会名が不正です");
      const rows = ProjectRecordSchema.array().parse(
        JSON.parse(
          await readFile(join(data, v.public ? "public" : "", event, "projects.json"), "utf8"),
        ),
      );
      for (const record of rows) {
        if (v.project && record.id !== v.project) continue;
        if (record.eventSlug !== event) throw new Error("大会とファイルが一致しません");
        if (ai && !record.detail?.description?.trim() && !record.detail?.howItsMade?.trim()) {
          skipped++;
          continue;
        }
        // 未投入の作品に推論費用をかけないよう、保存先を先に確認する。
        if (db) await checkProject(db, record);
        const result = ai
          ? await analyze(
              record,
              join(data, "analysis"),
              Boolean(v.judge),
              undefined,
              v["cache-only"],
              v.score,
            )
          : undefined;
        if (result) {
          // キャッシュのトークン数は前回の利用分なので、今回の概算料金から除外する。
          if (result.cached) cached++;
          else {
            calls++;
            inputTokens += result.report.inputTokens;
            outputTokens += result.report.outputTokens;
          }
          console.log(result.cached ? "再利用" : "分析完了", result.file);
        }
        if (db) await save(db, record, result?.report);
        if (v.project || count < 3)
          console.log(
            record.id,
            tagsFor(record, result?.report).map((x) => x.tag),
          );
        count++;
        // キャッシュ済みの作品は新規推論の上限を消費しない。
        if ((v.bedrock ? calls : count) >= limit) break outer;
      }
    }
    if (!count)
      throw new Error("対象作品がありません。大会・作品 ID と詳細データを確認してください");
  } finally {
    if (db) await db.end();
    console.log({ count, calls, cached, skipped, inputTokens, outputTokens });
    if (
      calls &&
      inputRate !== undefined &&
      outputRate !== undefined &&
      Number.isFinite(inputRate)
    ) {
      console.log(
        "今回の推定利用額（USD）",
        (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000,
      );
    }
  }
}
main().catch((error) => {
  // SDK のレスポンス本文や未検証の作品データは表示しない。
  console.error(
    "分析を中断しました",
    error instanceof Error && error.name === "Error" ? error.message : error.name,
  );
  process.exitCode = 1;
});
