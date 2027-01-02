import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { connect, migrate } from "@ewi/db";
import { ProjectRecordSchema } from "@ewi/shared";
import { modelId, region } from "./config/bedrock.js";
import { analyze, CacheMiss, tagsFor } from "./projects/batch.js";
import { scoreBatch } from "./projects/scoring.js";
import { candidates, sample, sponsorSample } from "./projects/selection.js";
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
      "eligible-only": flag,
      "sample-seed": str,
      "top-sponsors": str,
      "per-sponsor": str,
      "max-cost-usd": str,
      "dry-run": flag,
      concurrency: str,
      retries: str,
      resume: flag,
      help: flag,
    },
  });
  if (v.help) {
    console.log(
      "pnpm analyze (--event <slug> | --all-events) [--project <id>] [--limit <件数>] [--public] [--bedrock | --cache-only] [--judge [--score]] [--save-db]\n一括採点 (--bedrock --judge --score): [--eligible-only] [--sample-seed <文字列>] [--resume] [--concurrency 1..20] [--retries 0..5] [--max-cost-usd <USD>] [--dry-run]\nスポンサー別採点: --all-events --bedrock --judge --score --top-sponsors <社数> --per-sponsor <作品数> (積は1000以下、--limit・--sample-seed 併用不可)",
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
  const batch = v.bedrock && v.score && v.judge;
  const concurrency = Number(v.concurrency ?? 1);
  const retries = Number(v.retries ?? 0);
  const budget = v["max-cost-usd"] === undefined ? undefined : Number(v["max-cost-usd"]);
  const seed = v["sample-seed"];
  const balanced = v["top-sponsors"] !== undefined || v["per-sponsor"] !== undefined;
  if (
    balanced &&
    (!batch ||
      !v["all-events"] ||
      v.limit !== undefined ||
      seed !== undefined ||
      !/^[1-9][0-9]*$/.test(v["top-sponsors"] ?? "") ||
      !/^[1-9][0-9]*$/.test(v["per-sponsor"] ?? ""))
  )
    throw new Error("スポンサー別採点の引数が不正です。--help を確認してください");
  const options = [
    v["top-sponsors"],
    v.concurrency,
    v.retries,
    budget,
    seed,
    v["eligible-only"],
    v.resume,
    v["dry-run"],
  ];
  if (
    (options.some((x) => x !== undefined) && (!batch || v.project)) ||
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 20 ||
    !Number.isInteger(retries) ||
    retries < 0 ||
    retries > 5 ||
    (seed !== undefined && (!seed.trim() || !v.limit)) ||
    (budget !== undefined && (!Number.isFinite(budget) || budget <= 0))
  )
    throw new Error("一括採点の引数が不正です。--help を確認してください");
  // 標準単価は東京発の JP Nova 2 Lite 専用。別モデルには流用しない。
  if (batch && options.some((x) => x !== undefined)) {
    const standard = modelId === "jp.amazon.nova-2-lite-v1:0" && region === "ap-northeast-1";
    const input = rates[0] === undefined && standard ? 0.396 : inputRate;
    const output = rates[1] === undefined && standard ? 3.311 : outputRate;
    if (!input || !output) throw new Error("一括採点には正の入力・出力単価を指定してください");
    const pool = await candidates(data, events, Boolean(balanced || v["eligible-only"]));
    // シード指定時は抽出した作品に対象を固定し、キャッシュの件数分だけ別の作品を追加しない。
    const plan = balanced
      ? sponsorSample(pool, Number(v["top-sponsors"]), Number(v["per-sponsor"]))
      : undefined;
    const resume = Boolean(plan || v.resume || seed);
    const rows =
      plan?.rows ?? (seed ? sample(pool, limit, seed) : resume ? pool.slice(0, limit) : pool);
    if (plan) {
      // キャッシュ専用モードで見積もり、破損など単なる未採点以外のエラーは実行前に止める。
      const cached = new Set<string>();
      for (const row of rows) {
        try {
          await analyze(row, join(data, "analysis"), true, undefined, true, true);
          cached.add(row.id);
        } catch (error) {
          if (!(error instanceof CacheMiss)) throw error;
        }
      }
      console.table(
        plan.sponsors.map(({ id, eligible, selected }) => ({
          sponsor: id,
          eligible,
          selected: selected.length,
          cached: selected.filter((key) => cached.has(key)).length,
        })),
      );
      const newCalls = rows.length - cached.size;
      console.log({
        unique: rows.length,
        cached: cached.size,
        newCalls,
        estimatedNewUsd: (newCalls * (1250 * input + 500 * output)) / 1e6,
      });
    }
    if (!rows.length) throw new Error("対象作品がありません");
    const size = plan ? rows.length : Math.min(rows.length, limit);
    const target = rows.slice(0, size);
    console.log({
      modelId,
      region,
      eligible: pool.length,
      limit: size,
      seed,
      concurrency,
      resume,
      retries,
      budget,
      events: new Set(target.map((r) => r.eventSlug)).size,
      winners: target.filter((r) => r.isWinner).length,
      inputRate: input,
      outputRate: output,
      // 事前見積もりは1作品あたり入力1,250・出力500トークンと仮定する。実行中の予算判定は別に行う。
      estimatedUsdBeforeCache: (size * (1250 * input + 500 * output)) / 1e6,
    });
    if (v["dry-run"]) return;
    if (v["save-db"] && !process.env.DATABASE_URL) throw new Error("DATABASE_URL が未設定です");
    const db = v["save-db"] ? connect(process.env.DATABASE_URL ?? "") : undefined;
    try {
      if (db) {
        await db.connect();
        await migrate(db);
      }
      await scoreBatch(rows, {
        dir: join(data, "analysis"),
        limit: plan ? size : limit,
        concurrency,
        resume,
        retries,
        budget,
        inputRate: input,
        outputRate: output,
        check: db ? (r) => checkProject(db, r) : undefined,
        save: db ? (r, report) => save(db, r, report) : undefined,
      });
    } finally {
      await db?.end();
    }
    return;
  }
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
