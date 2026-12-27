import { readQuery } from "@ewi/db/query";
import type {
  AnnualTrend,
  ChatPoint,
  DashboardSummary,
  EventRow,
  EventSummary,
  ProjectDetail,
  ProjectPage,
  Sponsor,
  SponsorSummary,
  TagCount,
} from "@ewi/openapi";
import pg from "pg";
import { connection } from "./connection.js";

// ファイル名は固定し、リクエストの値はプレースホルダーにだけ渡す。
const sql = {
  topicRates: readQuery("api/topic-rates"),
  comparison: readQuery("api/comparison"),
  dashboard: readQuery("api/dashboard"),
  events: readQuery("api/events"),
  summary: readQuery("api/event-summary"),
  projects: readQuery("api/projects"),
  project: readQuery("api/project"),
  sponsors: readQuery("api/sponsors"),
  sponsor: readQuery("api/sponsor"),
  trends: readQuery("api/trends"),
  tags: readQuery("api/tags"),
};
let pool: pg.Pool | undefined;

export async function rows<T extends pg.QueryResultRow>(
  query: string,
  params: unknown[] = [],
): Promise<T[]> {
  // Lambda の実行環境ごとに接続を再利用する。
  if (!pool) {
    pool = new pg.Pool({
      ...(await connection(process.env.DATABASE_SECRET_ARN)),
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
    return (await db.query<T>(query, params)).rows;
  } catch (error) {
    // 失敗したプールだけを破棄し、次の接続時に認証情報を取得し直す。
    if (pool === db) {
      pool = undefined;
      void db.end().catch(() => {});
    }
    throw error;
  }
}

export async function getSummary(eventSlug: string) {
  const [summary] = await rows<EventSummary>(sql.summary, [eventSlug]);
  // CLI と同じ順序にし、DB ごとの照合順序の違いを避ける。
  summary?.sponsors.sort((a, b) => b.prizes - a.prizes || a.sponsor.localeCompare(b.sponsor));
  return summary;
}

async function rates(event: string | undefined, terms: string[], compare: boolean) {
  const result = {
    all: [] as ChatPoint[],
    current: [] as ChatPoint[],
    previous: [] as ChatPoint[],
  };
  const points = await rows<ChatPoint & { period: keyof typeof result }>(sql.topicRates, [
    event,
    terms,
    compare,
  ]);
  for (const { period, ...point } of points) result[period].push(point);
  return result;
}

export const queries = {
  topicRates: async (event: string | undefined, terms: string[]) =>
    (await rates(event, terms, false)).all,
  periodRates: async (terms: string[]) => {
    const { current, previous } = await rates(undefined, terms, true);
    return { current, previous };
  },
  comparison: () =>
    rows<{ metric: string; label: string; sample: number; positive: number }>(sql.comparison),
  dashboard: async () => (await rows<DashboardSummary>(sql.dashboard))[0],
  events: () => rows<EventRow>(sql.events),
  projects: async (params: unknown[]) => (await rows<ProjectPage>(sql.projects, params))[0],
  project: async (id: string) => (await rows<ProjectDetail>(sql.project, [id]))[0],
  sponsors: () => rows<Sponsor>(sql.sponsors),
  sponsor: async (id: string) => (await rows<SponsorSummary>(sql.sponsor, [id]))[0],
  trends: () => rows<AnnualTrend>(sql.trends),
  tags: () => rows<TagCount>(sql.tags),
};
