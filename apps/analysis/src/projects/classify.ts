import type { ProjectRecord } from "@ewi/shared";
import { z } from "zod";

// 誤検出を減らすため、部分一致しやすい略語には単語境界を設ける。
const rules = {
  tech: {
    Solidity: /\bsolidity\b/i,
    Rust: /\brust\b/i,
    "Next.js": /\bnext\.?js\b/i,
    React: /\breact(?:\.js)?\b/i,
    Foundry: /\bfoundry\b/i,
    ZK: /\b(?:zk|zkp|zk[- ]?(?:snark|stark|proof)s?|zero[- ]knowledge)\b/i,
    FHE: /\b(?:fhe|fully homomorphic encryption)\b/i,
    MPC: /\b(?:mpc|multi[- ]party computation)\b/i,
    TEE: /\b(?:tee|trusted execution environment)s?\b/i,
    "World Chain": /\bworld chain\b/i,
    Ethereum: /\bethereum\b/i,
    IPFS: /\bipfs\b/i,
    "Account Abstraction": /\b(?:account abstraction|erc[- ]?4337)\b/i,
  },
  theme: {
    DeFi: /\b(?:defi|decentralized finance)\b/i,
    AI: /\b(?:ai|llm|artificial intelligence)\b/i,
    Gaming: /\b(?:games?|gaming)\b/i,
    Privacy: /\bprivacy\b/i,
    Payments: /\bpayments?\b/i,
    Identity: /\bidentity\b/i,
    DAO: /\bdaos?\b/i,
    Infrastructure: /\binfrastructure\b/i,
    NFT: /\bnfts?\b/i,
  },
};
export const kinds = ["tech", "theme"] as const;
// 辞書のキーをモデルへの選択肢と応答の検証に共用し、タグの表記を統一する。
export const vocabulary = { tech: Object.keys(rules.tech), theme: Object.keys(rules.theme) };

const text = z.string().trim().min(1).max(700);
const score = z.number().int().min(1).max(5).nullable();
const Review = z
  .object({
    // 旧形式の文章だけのメモには点数を補わない。根拠不足の項目は null。
    scores: z.object({ technicality: score, originality: score }).strict().optional(),
    technicality: text,
    originality: text,
    practicality: text,
    experience: text,
    wow: text,
    questions: z.array(text).length(2),
  })
  .strict();
export const Analysis = z
  .object({
    summaryJa: text,
    tech: z.array(z.enum(vocabulary.tech)),
    theme: z.array(z.enum(vocabulary.theme)),
    review: Review.nullable(),
  })
  .strict();

/** 受賞情報や識別子、URL はモデルに渡さない。入力上限は作品単位。 */
export function contextFor(
  p: Pick<ProjectRecord, "title" | "tagline"> & Partial<Pick<ProjectRecord, "detail">>,
) {
  const clip = (s: string | null | undefined, n: number) => s?.trim().slice(0, n) ?? "";
  return {
    title: clip(p.title, 180),
    tagline: clip(p.tagline, 500),
    description: clip(p.detail?.description, 3500),
    howItsMade: clip(p.detail?.howItsMade, 4500),
  };
}
export type Context = ReturnType<typeof contextFor>;

/** 作品名・タグライン・説明・実装方法のいずれかで一致したタグを、種類ごとに一度だけ返す。 */
export function classify(context: Context) {
  const source = Object.values(context).join("\n");
  const extract = (kind: (typeof kinds)[number]) =>
    Object.entries(rules[kind])
      .filter(([, pattern]) => pattern.test(source))
      .map(([label]) => label);
  return { tech: extract("tech"), theme: extract("theme") };
}
