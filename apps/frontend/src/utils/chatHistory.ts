import type { ChatAnswer } from "@ewi/openapi";
import { type Conversation, conversation } from "@ewi/shared/chat-history";

export type Turn = {
  id: number;
  question: string;
  result?: ChatAnswer;
  error?: boolean;
  stopped?: boolean;
};

export type { Conversation } from "@ewi/shared/chat-history";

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
