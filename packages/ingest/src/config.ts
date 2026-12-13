/** ETHGlobal のサイト。URL の組み立てにだけ使い、直接は取りにいかない（取得は Context.dev 経由）。 */
export const ETHGLOBAL_ORIGIN = "https://ethglobal.com";

/**
 * リクエスト間隔の下限（ミリ秒）。
 * 第三者データセットの README に「ETHGlobal rate-limits hard. Use 2200ms spacing or slower.」
 * とあるため、これより短い間隔は設定できないようにしている。
 */
export const MIN_REQUEST_INTERVAL_MS = 2200;

/** ファイナリスト賞のバッジに使われる組織 ID（ETHGlobal 自身）。 */
export const FINALIST_ORG_ID = "xdat5";

/** 一覧ページを最大何ページまで進めるか（暴走防止）。 */
export const DEFAULT_MAX_LIST_PAGES = 40;

/** Context.dev のキャッシュをどこまで許すか。既定の 3 日に合わせる。 */
export const DEFAULT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface RuntimeConfig {
  apiKey: string | undefined;
  databaseUrl: string | undefined;
  requestIntervalMs: number;
}

/**
 * 設定を環境変数から読み込むメソッド
 * @param env 
 * @returns 
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const rawInterval = env.REQUEST_INTERVAL_MS?.trim();
  const parsed = rawInterval ? Number(rawInterval) : MIN_REQUEST_INTERVAL_MS;
  if (!Number.isFinite(parsed)) {
    throw new Error(`REQUEST_INTERVAL_MS が数値ではありません: ${rawInterval}`);
  }
  return {
    apiKey: env.CONTEXT_DEV_API_KEY?.trim() || undefined,
    databaseUrl: env.DATABASE_URL?.trim() || undefined,
    requestIntervalMs: Math.max(parsed, MIN_REQUEST_INTERVAL_MS),
  };
}
