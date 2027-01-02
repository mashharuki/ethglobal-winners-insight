import { z } from "zod";

// ブラウザーに残った旧形式や壊れたデータをそのまま描画・再送しない。
// 保存対象を明示し、認証情報や配信途中のテキストを含めない。
const answer = z.object({
  answer: z.string(),
  note: z.string(),
  rows: z.array(
    z.object({
      label: z.string(),
      value: z.string(),
      detail: z.string(),
      url: z.string().optional(),
      publishedOn: z.string().optional(),
      sourceType: z.enum(["announcement", "code", "presentation", "docs"]).optional(),
    }),
  ),
  charts: z
    .array(
      z.object({
        title: z.string(),
        display: z.enum(["bar", "table"]),
        kind: z.enum(["years", "topics"]).optional(),
        points: z.array(
          z.object({ label: z.string(), winners: z.number(), submissions: z.number() }),
        ),
      }),
    )
    .optional(),
});
export const conversation = z.object({
  id: z.uuid(),
  version: z.number().int().positive().optional(),
  updated: z.number().int().positive().max(8640000000000000),
  turns: z
    .array(
      z.object({
        id: z.number().int(),
        question: z.string().min(1).max(300),
        result: answer.optional(),
        error: z.boolean().optional(),
        stopped: z.boolean().optional(),
      }),
    )
    .min(1)
    .refine((turns) => turns.every((turn, index) => turn.id === index + 1)),
});
export type Conversation = z.infer<typeof conversation>;

// 所有者は認証されたリクエストから決定する。本文からの指定は許可しない。
export const historyRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), cursor: z.uuid().optional() }),
  z.strictObject({
    action: z.literal("save"),
    item: conversation.refine((item) => item.turns.every((t) => t.result || t.error || t.stopped)),
  }),
  z.strictObject({
    action: z.literal("delete"),
    id: z.uuid(),
    version: z.number().int().positive(),
  }),
]);
export type HistoryRequest = z.infer<typeof historyRequest>;
export const historyPage = z.object({ items: z.array(conversation), cursor: z.uuid().optional() });
