import type { ChatAnswer } from "@ewi/openapi";
import { z } from "zod";

export type Turn = {
  id: number;
  question: string;
  result?: ChatAnswer;
  error?: boolean;
  stopped?: boolean;
};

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
const conversation = z.object({
  id: z.uuid(),
  updated: z.number().int().positive().max(8640000000000000),
  turns: z
    .array(
      z.object({
        id: z.number().int(),
        question: z.string().min(1),
        result: answer.optional(),
        error: z.boolean().optional(),
        stopped: z.boolean().optional(),
      }),
    )
    .min(1)
    .refine((turns) => turns.every((turn, index) => turn.id === index + 1)),
});
export type Conversation = z.infer<typeof conversation>;

// 1会話1キーにして、別タブで作成した別の会話を一括上書きしない。
function prefix(owner: string) {
  return `ewi.chat.v1:${encodeURIComponent(owner)}:`;
}
export function saveConversation(storage: Storage, owner: string, id: string, turns: Turn[]) {
  // parse が作るコピーだけを停止済みに変更し、画面では引き続き配信中として扱う。
  const data = conversation.parse({ id, updated: Date.now(), turns });
  // 送信直後にも質問を保存。再読み込みで未完了のリクエストを自動再送しない。
  for (const turn of data.turns) {
    if (!turn.result && !turn.error) turn.stopped = true;
  }
  storage.setItem(prefix(owner) + id, JSON.stringify(data));
}

export function readConversations(storage: Storage, owner: string) {
  const items: Conversation[] = [];
  const start = prefix(owner);
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(start)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    try {
      const data = conversation.parse(JSON.parse(raw));
      // 別の会話を上書きしないようキーと本文の ID を照合し、送信中のままの履歴は除く。
      if (key === start + data.id && data.turns.every((t) => t.result || t.error || t.stopped))
        items.push(data);
    } catch {
      // 1件が破損してもほかの履歴は開けるようにする。
    }
  }
  return items.sort((a, b) => b.updated - a.updated);
}

export function deleteConversation(storage: Storage, owner: string, id: string) {
  storage.removeItem(prefix(owner) + id);
}
