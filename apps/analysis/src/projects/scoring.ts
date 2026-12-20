import { setTimeout as sleep } from "node:timers/promises";
import type { ProjectRecord } from "@ewi/shared";
import { InvalidResponse, infer, instructions, maxOutputTokens } from "./agent.js";
import { analyze, type Report } from "./batch.js";

type Settings = {
  dir: string;
  limit: number;
  concurrency: number;
  resume: boolean;
  retries: number;
  inputRate: number;
  outputRate: number;
  budget?: number;
  save?: (row: ProjectRecord, report: Report) => Promise<void>;
  check?: (row: ProjectRecord) => Promise<void>;
};

// 不明な通信切断や応答形式エラーは課金済みの可能性があるため、自動再送しない。
export function throttled(error: unknown): boolean {
  for (let depth = 0; depth < 5 && error instanceof Error; depth++) {
    if (error.name === "ThrottlingException" || error.name === "TooManyRequestsException")
      return true;
    error = error.cause;
  }
  return false;
}

export async function scoreBatch(rows: ProjectRecord[], opts: Settings, run = infer) {
  const started = Date.now();
  const price = (input: number, output: number) =>
    (input * opts.inputRate + output * opts.outputRate) / 1e6;
  const stats = { completed: 0, cached: 0, calls: 0, retries: 0, inputTokens: 0, outputTokens: 0 };
  let reserved = 0;
  const spent = () => price(stats.inputTokens, stats.outputTokens);
  const systemBytes = Buffer.byteLength(instructions(true, true));
  // analyze はキャッシュが一致しない場合にだけこの関数を呼ぶ。
  const request: typeof infer = async (context, judge, score) => {
    // 送信前に入力の UTF-8 バイト数＋書式分と最大出力で多めに見積もる。
    // 最初の await より前に予約し、他のワーカーが同じ予算を使うのを防ぐ。
    const upper = price(
      systemBytes + Buffer.byteLength(JSON.stringify(context)) + 256,
      maxOutputTokens,
    );
    if (opts.budget !== undefined && spent() + reserved + upper > opts.budget)
      throw new Error("予算の残額が不足しています。並列数または上限額を確認してください");
    reserved += upper;
    function account(result: { inputTokens: number; outputTokens: number }) {
      stats.calls++;
      stats.inputTokens += result.inputTokens;
      stats.outputTokens += result.outputTokens;
      // 利用量を取得できなかった応答は、予算を過小に見積もらないよう予約額を残す。
      if (result.inputTokens && result.outputTokens) reserved -= upper;
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await run(context, judge, score);
        account(result);
        return result;
      } catch (error) {
        if (error instanceof InvalidResponse) account(error);
        if (!throttled(error) || attempt >= opts.retries) throw error;
        stats.retries++;
        // 待ち時間を倍増し、同時に制限されたリクエストが一斉に再試行しないよう少しずらす。
        await sleep(500 * 2 ** attempt + Math.random() * 250);
      }
    }
  };
  let index = 0;
  const total = Math.min(opts.limit, rows.length);
  const progress = () => {
    const elapsed = (Date.now() - started) / 1000;
    const done = opts.resume ? stats.completed : stats.calls;
    return {
      ...stats,
      progressPercent: total ? Math.floor((100 * done) / total) : 0,
      elapsedSeconds: +elapsed.toFixed(2),
      etaSeconds: done
        ? Math.ceil((elapsed * Math.max(0, Math.min(total - done, rows.length - index))) / done)
        : null,
      estimatedUsd: +spent().toFixed(6),
      unsettledUsd: Math.max(0, +reserved.toFixed(6)),
    };
  };
  try {
    while (index < rows.length) {
      // 再開時はキャッシュも対象件数に含める。通常時は従来どおり新規呼び出し数を制限する。
      const remaining = opts.limit - (opts.resume ? stats.completed : stats.calls);
      if (remaining <= 0) break;
      const group = rows.slice(index, index + Math.min(opts.concurrency, remaining));
      index += group.length;
      if (opts.check) for (const row of group) await opts.check(row);
      // 一部の推論が失敗しても、同時に処理した他の作品の成功分を保存してから停止する。
      const results = await Promise.allSettled(
        group.map((row) => analyze(row, opts.dir, true, request, false, true)),
      );
      // 同一 DB 接続で BEGIN と COMMIT が交錯しないよう、保存のみ直列化する。
      for (const [i, result] of results.entries()) {
        if (result.status === "rejected") continue;
        if (result.value.cached) stats.cached++;
        const row = group[i];
        if (row && opts.save) await opts.save(row, result.value.report);
        stats.completed++;
      }
      const failed = results.find((r) => r.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
      if (stats.completed % 10 === 0 || stats.completed === total) console.log(progress());
    }
    return stats;
  } finally {
    console.log("採点結果", progress());
  }
}
