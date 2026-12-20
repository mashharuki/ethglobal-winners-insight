import { readQuery } from "@ewi/db/query";
import type { ProjectRecord } from "@ewi/shared";
import type pg from "pg";
import { type Report, tagsFor } from "./batch.js";

const sql = {
  project: readQuery("analysis/project"),
  clear: readQuery("analysis/clear"),
  tags: readQuery("analysis/tags"),
  insight: readQuery("analysis/insight"),
  begin: readQuery("begin"),
  commit: readQuery("commit"),
  rollback: readQuery("rollback"),
};

/** 作品 ID に加えて大会も照合し、誤った大会のデータへの紐付けを防ぐ。 */
export async function checkProject(db: pg.Client, record: ProjectRecord) {
  if (!(await db.query(sql.project, [record.id, record.eventSlug])).rowCount)
    throw new Error("対象の作品を先に ingest load で投入してください");
}

/** 作品ごとに更新し、途中で中断しても完了した作品の結果は残す。 */
export async function save(db: pg.Client, record: ProjectRecord, report?: Report) {
  await db.query(sql.begin);
  try {
    // レポートがないときは辞書由来のタグだけを入れ替え、過去のモデル判定を残す。
    await db.query(sql.clear, [record.id, Boolean(report)]);
    await db.query(sql.tags, [record.id, JSON.stringify(tagsFor(record, report))]);
    if (report)
      await db.query(sql.insight, [
        record.id,
        report.insight.review?.scores ? "score" : report.insight.review ? "judge" : "summary",
        report.fingerprint,
        report.modelId,
        report.insight.summaryJa,
        report.insight.review,
        report.inputTokens,
        report.outputTokens,
        report.analyzedAt,
      ]);
    await db.query(sql.commit);
  } catch (error) {
    // タグと分析結果のどちらかが失敗した場合も、更新前の状態に戻す。
    await db.query(sql.rollback);
    throw error;
  }
}
