import { z } from "zod";
import { classify, contextFor, kinds } from "./classify.js";

// 採点できなかった項目は null のまま保存し、指標ごとの採点済み件数から除外する。
const rating = z.int().min(1).max(5).nullable();
// 出力時と Lambda 受信時に同じ形式を検証し、要約や審査文などの余分な項目を拒否する。
export const PublicAnalysis = z.strictObject({
  action: z.literal("analysis"),
  scores: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9]{5}$/),
        event: z.string().regex(/^[a-z0-9-]{1,100}$/),
        fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
        model: z.string().regex(/^[a-zA-Z0-9.:-]{1,128}$/),
        analyzed: z.iso.datetime(),
        input: z.int().nonnegative(),
        output: z.int().nonnegative(),
        technicality: rating,
        originality: rating,
      }),
    )
    .min(1)
    .max(1000)
    .refine(
      (rows) => new Set(rows.map((row) => row.id)).size === rows.length,
      "採点対象が重複しています",
    ),
});
export type AnalysisInput = z.infer<typeof PublicAnalysis>;

// RDS の公開項目だけで、ローカルの --public と同じ辞書を適用する。
export function publicTags(row: { id: string; title: string; tagline: string | null }) {
  // 呼び出し元が詳細付きの作品を渡しても、公開するタグの判定には使わない。
  const tags = classify(contextFor({ title: row.title, tagline: row.tagline }));
  return kinds.flatMap((kind) => tags[kind].map((tag) => ({ id: row.id, kind, tag })));
}
