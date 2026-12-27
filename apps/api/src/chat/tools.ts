import type { Research } from "@ewi/analysis/chat";
import { reviewEvidence } from "./evidence.js";
import type { Language } from "./messages.js";
import type { EvidenceRequest } from "./request.js";
import { createResearch } from "./service.js";

export type ToolCall =
  | { name: "review"; request: EvidenceRequest }
  | {
      [K in keyof Research]: { name: K; args: Parameters<Research[K]> };
    }[keyof Research];

// この関数に HTTP ルートはない。Agent が検証した引数だけを固定の読み取り操作に渡す。
export async function handler(call: ToolCall & { language: Language }) {
  if (call.name === "review") return { review: await reviewEvidence(call.request, call.language) };
  const { db, artifacts } = createResearch(call.language);
  async function run(call: Exclude<ToolCall, { name: "review" }>) {
    switch (call.name) {
      case "rates":
        return db.rates(...call.args);
      case "statistics":
        return db.statistics(...call.args);
      case "lookup":
        return db.lookup(...call.args);
      case "event":
        return db.event(...call.args);
      case "projects":
        return db.projects(...call.args);
      case "project":
        return db.project(...call.args);
      default:
        throw new Error("未対応の分析操作");
    }
  }
  const result = await run(call);
  return { result, ...artifacts() };
}
