import type { ChatAnswer, ChatQuestion } from "@ewi/openapi";
import type { Analyst } from "./service.js";

const topics: Record<string, RegExp> = {
  NFT: /\bnfts?\b|非代替性/i,
  AI: /\b(ai|agents?|agentic|llms?)\b|人工知能|エージェント/i,
  DeFi: /\bdefi\b|分散型金融/i,
  wallet: /\bwallets?\b|ウォレット/i,
  stablecoin: /\bstablecoins?\b|ステーブルコイン/i,
  payment: /\bpayments?\b|決済/i,
  privacy: /\bprivacy\b|プライバシー/i,
  ZK: /\bzk\b|zero.knowledge|ゼロ知識/i,
  DAO: /\bdaos?\b/i,
  gaming: /\bgam(es?|ing)\b|ゲーム/i,
  RWA: /\brwa\b|現実資産/i,
  L2: /\bl2\b|layer 2|レイヤー2/i,
  x402: /\bx402\b/i,
  Ethereum: /\bethereum\b|イーサリアム/i,
  Solana: /\bsolana\b|ソラナ/i,
  rollup: /\brollups?\b|ロールアップ/i,
  Bitcoin: /\bbitcoin\b|ビットコイン/i,
  security: /\bsecurity\b|セキュリティ/i,
  identity: /\bidentity\b|アイデンティティ/i,
  interoperability: /\binteroperability\b|相互運用/i,
  "account abstraction": /account abstraction|アカウント抽象化/i,
};
const kinds = {
  code: /コード|実装|リポジトリ|\b(code|github|implementation|repositories|repo)\b/i,
  presentation:
    /発表資料|プレゼン|ピッチ|スライド|デモ|動画|\b(presentations?|pitch(es)?|slides?|demos?|video)\b/i,
  docs: /ドキュメント|設計書|(?<!発表)資料|readme|\bdocs?\b|documentation/i,
};
type Kind = keyof typeof kinds;
export type EvidenceRequest = {
  overview?: boolean;
  terms: string[];
  kinds: Kind[];
  event?: string;
  sponsor?: string;
  project?: string;
  prize?: string;
};
export type Review = { mode: "hold" | "explain"; report: ChatAnswer };

export function mentions(title: string, term: string) {
  return /^[a-z0-9 ]+$/i.test(term) && new RegExp(`\\b${term}s?\\b`, "i").test(title);
}

// 大まかな質問では既定の比較対象に公式見出しの新しいテーマを加える。
export function headlineTerms(headlines: string[], existing: string[]) {
  const result = new Set(existing);
  for (const title of headlines) {
    for (const term of Object.keys(topics)) {
      if (term !== "Ethereum" && mentions(title, term)) result.add(term);
      if (result.size >= 8) return [...result];
    }
  }
  return [...result];
}

export function requestEvidence({
  question,
  history,
}: Pick<Required<ChatQuestion>, "question" | "history">): EvidenceRequest | undefined {
  const q = question.normalize("NFKC");
  const prior = history.at(-1)?.split("\n")[0] ?? "";
  const follow =
    /次は|それなら|じゃあ|ではどう|what (about|next)|and (then|now)|which should|then what|次に|次のハッカソン|how about|which one/i.test(
      q,
    );
  const selected = (Object.keys(kinds) as Kind[]).filter((k) => kinds[k].test(q));
  const strategy =
    /戦略|狙い|狙う|おすすめ|オススメ|お勧め|推奨|勝ち|勝つ|勝て|入賞し|受賞しやす|人気|注目|ホット|今なら|作るなら|有利|伸びて|今熱い|これから|what works|worth building|what wins|most successful|hot topics|winning patterns|勝率|べき|有望|今後|流行|動向|トレンド|傾向|最新|最近|次の大会|次回|何を作|何をつく|テーマ|アイデア|比較|どっち|どちら|どう思|が良い|がいい|recommend|strateg|trending|trends?\b|latest|recent|current|promising|should|best|compare|versus|\bvs\b|chances|likely to win|how to win|what to build|next hackathon|ideas?\b/i.test(
      q,
    ) || follow;
  const match = (text: string) => Object.keys(topics).filter((k) => topics[k]?.test(text));
  let terms = match(q);
  if (!terms.length && follow) terms = match(prior);
  const trends = strategy || (terms.length > 0 && /どう|worth|viable|あり[?？]|アリ[?？]/i.test(q));

  if (!selected.length && !trends) return;
  const context =
    follow || /その作品|同じ大会|that project|same event/i.test(q) ? `${q} ${prior}` : q;
  const city = context.match(/(東京|リスボン|\btokyo|\blisbon)\s*(20\d\d)?/i);
  const slug =
    city &&
    (city[1] === "東京" ? "tokyo" : city[1] === "リスボン" ? "lisbon" : city[1]?.toLowerCase());
  return {
    overview: trends && !terms.length,
    terms: trends
      ? (terms.length ? terms : ["AI", "DeFi", "wallet", "NFT", "privacy", "payment"]).slice(0, 8)
      : [],
    kinds: selected,
    event:
      context.match(/(?:event|大会)[:=]\s*([a-z0-9-]+)/i)?.[1]?.toLowerCase() ??
      context.match(/\b[a-z]+20\d\d\b/i)?.[0]?.toLowerCase() ??
      (slug ? slug + (city?.[2] === "2023" ? "" : (city?.[2] ?? "")) : undefined),
    sponsor: context.match(/(?:sponsor|スポンサー)[:=]\s*([a-z0-9-]+)/i)?.[1]?.toLowerCase(),
    project: context.match(/(?:project|作品|id)[:=]\s*([a-z0-9]{5})\b/i)?.[1],
    prize: context.match(/(?:prize|賞)[:=]\s*"([^"]{1,100})"/i)?.[1],
  };
}

// 根拠が揃わない場合はモデルを呼ばず、途中の文章も送らない。
export async function explain(
  review: Review,
  input: Required<ChatQuestion>,
  analyst: Analyst,
  db: Parameters<Analyst>[2],
  progress?: Parameters<Analyst>[3],
) {
  const { report } = review;
  if (review.mode === "hold") return report;
  const context = JSON.stringify({
    ...report,
    rows: report.rows.map(({ label, value, detail, publishedOn }) => ({
      label,
      value,
      detail,
      publishedOn,
    })),
  });
  // 出典番号を検証してから表示するため、推論中の文章は転送しない。
  const analysis = await analyst(
    input.question,
    input.history,
    db,
    progress && { ...progress, emit: () => {} },
    input.language,
    context,
  );
  const references = analysis.match(/\[[NM]\d+\]/g) ?? [];
  if (
    !references.length ||
    references.some((id) => !report.rows.some((row) => row.label.startsWith(id + " ")))
  )
    return report;
  return { ...report, answer: report.answer + "\n\n" + analysis };
}
