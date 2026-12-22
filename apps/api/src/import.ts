import { readdir, readFile } from "node:fs/promises";
import { PublicAnalysis } from "@ewi/analysis/public";
import { type EventDataset, loadEvents, migrate } from "@ewi/db";
import { readQuery } from "@ewi/db/query";
import { ProjectRecordSchema } from "@ewi/shared";
import pg from "pg";
import { connection, credentials } from "./db/connection.js";
import { importAnalysis } from "./db/import-analysis.js";

/** 公開用スナップショットを全件検証してから一括投入する。HTTP ルートには接続しない。 */
export async function handler(event: unknown = {}) {
  // 空オブジェクトのみ従来の全件投入を許可。分析リクエストの誤記で再投入しない。
  if (!event || typeof event !== "object" || Array.isArray(event) || Object.keys(event).length) {
    return importAnalysis(PublicAnalysis.parse(event));
  }
  const root = new URL("../data/", import.meta.url);
  const events: EventDataset[] = [];
  for (const file of (await readdir(root)).sort()) {
    const eventSlug = file.replace(/\.json$/, "");
    const records = ProjectRecordSchema.array().parse(
      JSON.parse(await readFile(new URL(file, root), "utf8")),
    );
    if (
      !records.length ||
      records.some(
        (r) =>
          r.eventSlug !== eventSlug ||
          r.detail?.description != null ||
          r.detail?.howItsMade != null,
      )
    ) {
      throw new Error(`公開データの内容が不正です: ${eventSlug}`);
    }
    events.push({
      eventSlug,
      eventName: records.find((r) => r.detail?.eventName)?.detail?.eventName ?? null,
      records,
    });
  }
  if (!events.length) throw new Error("投入対象がありません");
  const secret = process.env.READER_SECRET_ARN;
  const { user, password } = secret
    ? await credentials(secret)
    : { user: "ewi_reader", password: process.env.LOCAL_READER_PASSWORD };
  if (!password) throw new Error("読み取り専用ユーザーの認証情報が必要です");
  const client = new pg.Client({
    ...(await connection(process.env.ADMIN_SECRET_ARN)),
    connectionTimeoutMillis: 10000,
  });
  await client.connect();
  try {
    await migrate(client);
    await client.query(readQuery("begin"));
    await client.query(readQuery("setup/set-password"), [password, user]);
    await client.query(readQuery("setup/grant-reader"));
    await client.query(readQuery("commit"));
    return { events: events.length, ...(await loadEvents(client, events)) };
  } finally {
    await client.end();
  }
}
