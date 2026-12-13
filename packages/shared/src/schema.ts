import { z } from "zod";

/** ETHGlobal の大会。slug は URL の `/events/<slug>` の部分。 */
export const EventSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1).nullable(),
});
export type Event = z.infer<typeof EventSchema>;

/**
 * 一覧ページ（/showcase?events=<slug>&page=N）のカード 1 枚。
 * 受賞作にはスポンサーのロゴ画像（alt="prize"）が付くので、その組織 ID を持つ。
 */
export const ListCardSchema = z.object({
  /** 詳細 URL 末尾の 5 文字 ID（例: twp2a） */
  id: z.string().regex(/^[a-z0-9]{5}$/),
  /** 詳細 URL のパスから ID を除いた部分（例: arcbook） */
  slug: z.string(),
  url: z.url(),
  title: z.string().min(1),
  tagline: z.string().nullable(),
  eventName: z.string().nullable(),
  /** 賞ロゴの組織 ID（cdn.ethglobal.com/organizations/<id>/square-logo/...） */
  prizeOrgIds: z.array(z.string()),
});
export type ListCard = z.infer<typeof ListCardSchema>;

/** 
 * 詳細ページの「Winner of」の 1 行を分解したもの。
 */
export const PrizeSchema = z.object({
  /** 最初の " - " より前。例: 1inch */
  sponsor: z.string().min(1),
  /** スポンサーの後ろから順位を除いた部分。例: Build an Aqua App */
  prizeName: z.string().min(1),
  /** 例: 1st place。書かれていなければ null */
  placement: z.string().nullable(),
  /** ETHGlobal のファイナリスト枠か */
  isFinalist: z.boolean(),
  /** 原文（分解をやり直せるように必ず残す） */
  raw: z.string().min(1),
});
export type Prize = z.infer<typeof PrizeSchema>;

/** 
 * 詳細ページ（/showcase/<slug>-<id>）を解析した結果。
 */
export const ProjectDetailSchema = z.object({
  title: z.string().nullable(),
  eventName: z.string().nullable(),
  eventSlug: z.string().nullable(),
  prizes: z.array(PrizeSchema),
  /** 「Winner of」の行のうち分解できなかったもの */
  unparsedPrizeLines: z.array(z.string()),
  description: z.string().nullable(),
  howItsMade: z.string().nullable(),
});
export type ProjectDetail = z.infer<typeof ProjectDetailSchema>;

/** 
 * 一覧と詳細を合わせた、DB に入れる単位の作品。
 */
export const ProjectRecordSchema = z.object({
  id: z.string(),
  slug: z.string(),
  url: z.url(),
  eventSlug: z.string(),
  title: z.string(),
  tagline: z.string().nullable(),
  isWinner: z.boolean(),
  isFinalist: z.boolean(),
  prizeOrgIds: z.array(z.string()),
  /** 詳細を取得した作品だけ埋まる */
  detail: ProjectDetailSchema.nullable(),
  scrapedAt: z.iso.datetime(),
});
export type ProjectRecord = z.infer<typeof ProjectRecordSchema>;

/** 
 * 1 回の取り込みの実測値（M0 の「クレジット消費」と「分解率」）。
 */
export const IngestReportSchema = z.object({
  eventSlug: z.string(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  listPages: z.number().int(),
  cards: z.number().int(),
  winnerCards: z.number().int(),
  finalistCards: z.number().int(),
  detailsRequested: z.number().int(),
  detailsFetched: z.number().int(),
  detailsFailed: z.number().int(),
  prizeLines: z.number().int(),
  prizeLinesParsed: z.number().int(),
  /** prizeLinesParsed / prizeLines。行がなければ null */
  prizeParseRate: z.number().nullable(),
  creditsConsumed: z.number(),
  creditsRemaining: z.number().nullable(),
  cacheHits: z.number().int(),
});
export type IngestReport = z.infer<typeof IngestReportSchema>;
