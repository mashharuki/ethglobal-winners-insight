import { type AnalysisInput, publicTags } from "@ewi/analysis/public";
import { readQuery } from "@ewi/db/query";
import pg from "pg";
import { connection } from "./connection.js";

// 分析データの追加では作品本体・マイグレーション・閲覧用パスワードに触れない。
export async function importAnalysis({ scores }: AnalysisInput) {
  const db = new pg.Client({
    ...(await connection(process.env.ADMIN_SECRET_ARN)),
    connectionTimeoutMillis: 10000,
  });
  await db.connect();
  try {
    await db.query(readQuery("begin"));
    // タグは RDS の全作品を対象とし、点数だけをリクエストに含まれる作品に限定する。
    const projects = await db.query<{ id: string; title: string; tagline: string | null }>(
      readQuery("setup/tag-inputs"),
    );
    const tags = projects.rows.flatMap(publicTags);
    const added = await db.query(readQuery("setup/add-public-tags"), [JSON.stringify(tags)]);
    const result = await db.query<{ inserted: number; existing: number }>(
      readQuery("setup/add-public-scores"),
      [JSON.stringify(scores)],
    );
    const counts = result.rows[0];
    // 再実行時は同じ採点済みデータも成功に含める。1件でも不一致ならタグも含めて取り消す。
    if (!counts || counts.inserted + counts.existing !== scores.length)
      throw new Error("大会・作品または既存の採点結果が一致しません");
    await db.query(readQuery("commit"));
    return {
      projects: projects.rowCount,
      tagged: new Set(tags.map((t) => t.id)).size,
      tags: tags.length,
      addedTags: added.rowCount,
      addedScores: counts.inserted,
      existingScores: counts.existing,
    };
  } catch (err) {
    await db.query(readQuery("rollback"));
    throw err;
  } finally {
    await db.end();
  }
}
