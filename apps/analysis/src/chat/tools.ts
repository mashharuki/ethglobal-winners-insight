import { tool } from "@strands-agents/sdk";
import { z } from "zod";

const metric = z.enum(["overall", "events", "trends", "sponsors", "difficulty", "originality"]);
const keyword = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\0]+$/);
const slug = z
  .string()
  .max(256)
  .regex(/^[a-z0-9][a-z0-9-]*$/);
const search = z.object({
  eventSlug: slug.optional(),
  sponsorId: slug.optional(),
  tag: keyword.optional(),
  keyword: keyword.optional(),
  winner: z.boolean().optional(),
  finalist: z.boolean().optional(),
});

// 作品数はモデルに入力させず、比較したい条件と見せ方だけを受け取る。
const comparison = z.object({
  eventSlug: slug.optional(),
  terms: z
    .array(
      z
        .string()
        .trim()
        .min(2)
        .max(36)
        .regex(/^[a-zA-Z0-9]+( [a-zA-Z0-9]+)*$/),
    )
    .min(1)
    .max(8),
  display: z.enum(["bar", "table"]),
});

// DB接続や任意SQLを渡さず、API側で実装した読み取り操作だけを公開する。
export interface Research {
  rates(options: z.infer<typeof comparison>): Promise<unknown>;
  statistics(topic: z.infer<typeof metric>): Promise<unknown>;
  lookup(kind: "events" | "sponsors" | "tags", keyword?: string): Promise<unknown>;
  event(slug: string): Promise<unknown>;
  projects(params: z.infer<typeof search>): Promise<unknown>;
  project(id: string): Promise<unknown>;
}

// すべての検索を同じ read 経由で実行し、質問ごとの回数制限を適用する。
export function createTools(db: Research, read: (fn: () => Promise<unknown>) => Promise<string>) {
  return [
    tool({
      name: "compare_topics",
      description:
        "受賞記録のある大会の全作品を対象に、タイトル・短い紹介文中の英単語やフレーズ（例 AI, wallet, DeFi）ごとの受賞率を比較。大文字小文字を無視し単語単位で一致、複数テーマの重複あり。eventSlug省略で全対象大会。displayは棒グラフbarまたは比較表table。",
      inputSchema: comparison,
      callback: (params) => read(() => db.rates(params)),
    }),
    tool({
      name: "statistics",
      description: "全体、受賞数上位大会・スポンサー、年別推移、AI難易度・独自性の集計",
      inputSchema: z.object({ metric }),
      callback: ({ metric }) => read(() => db.statistics(metric)),
    }),
    tool({
      name: "lookup",
      description: "大会・スポンサー・タグの名前やIDを部分一致で検索。先頭12件。例 Tokyo",
      inputSchema: z.object({
        kind: z.enum(["events", "sponsors", "tags"]),
        keyword: keyword.optional(),
      }),
      callback: ({ kind, keyword }) => read(() => db.lookup(kind, keyword)),
    }),
    tool({
      name: "event_summary",
      description: "大会別の作品数、受賞数、スポンサー上位を調べる",
      inputSchema: z.object({ eventSlug: slug }),
      callback: ({ eventSlug }) => read(() => db.event(eventSlug)),
    }),
    tool({
      name: "search_projects",
      description:
        "条件をAND検索し総件数と最大5作品を取得。keywordはタイトル・短い紹介文の部分一致。tagは完全一致。winnerはファイナリストを含む",
      inputSchema: search,
      callback: (params) => read(() => db.projects(params)),
    }),
    tool({
      name: "project_detail",
      description: "作品IDで賞と技術・テーマタグを取得",
      inputSchema: z.object({ id: z.string().regex(/^[a-zA-Z0-9]{5}$/) }),
      callback: ({ id }) => read(() => db.project(id)),
    }),
  ];
}
