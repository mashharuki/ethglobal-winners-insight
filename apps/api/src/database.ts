import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { readQuery } from "@ewi/db/query";
import type { EventSummary } from "@ewi/openapi";
import pg from "pg";

const query = readQuery("event-summary");
let pool: pg.Pool | undefined;

/** ARN 指定時は SecretString 全体を接続 URL として扱う。未指定時はローカル用の環境変数を使う。 */
async function connectionString() {
  const secretId = process.env.DATABASE_SECRET_ARN;
  if (secretId) {
    const result = await new SecretsManagerClient({ maxAttempts: 2 }).send(
      new GetSecretValueCommand({ SecretId: secretId }),
      { abortSignal: AbortSignal.timeout(3500) },
    );
    if (result.SecretString) return result.SecretString;
  } else if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  throw new Error("DB接続先が設定されていません");
}

/** 大会ごとの集計を取得する。未登録の場合のみ undefined を返し、DB 障害は呼び出し元に伝える。 */
export async function getSummary(eventSlug: string) {
  // Lambda の実行環境ごとに接続を再利用する。
  if (!pool) {
    pool = new pg.Pool({
      connectionString: await connectionString(),
      // 1 回の呼び出しで実行する SQL は 1 文なので、実行環境あたりの接続を 1 本に絞る。
      max: 1,
      connectionTimeoutMillis: 3000,
      // クライアントの待機期限より先に、PostgreSQL 側で長時間のクエリを打ち切る。
      statement_timeout: 5000,
      query_timeout: 6000,
      allowExitOnIdle: true,
    });
    pool.on("error", () => console.error("待機中のDB接続が切断されました"));
  }
  const db = pool;
  try {
    const { rows } = await db.query<EventSummary>(query, [eventSlug]);
    // 集計 CLI と同じ順序にし、DB ごとの照合順序の違いを避ける。
    rows[0]?.sponsors.sort((a, b) => b.prizes - a.prizes || a.sponsor.localeCompare(b.sponsor));
    return rows[0];
  } catch (error) {
    // 失敗したプールだけを破棄し、次の接続時に認証情報を取得し直す。
    if (pool === db) {
      pool = undefined;
      void db.end().catch(() => {});
    }
    throw error;
  }
}
