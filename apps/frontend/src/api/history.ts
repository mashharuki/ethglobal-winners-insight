import { type HistoryRequest, historyPage } from "@ewi/shared/chat-history";
import { chatUrl } from "../hooks/useChatLogin";
import type { Conversation, Turn } from "../utils/chatHistory";

export class HistoryError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Chat history request failed");
    this.status = status;
  }
}

// 認証済みの会話だけを専用 Lambda に送る。履歴の所有者はサーバーが決める。
async function request(token: string, body: HistoryRequest) {
  const response = await fetch(`${chatUrl}/v1/chat/history`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  if (!response.ok) throw new HistoryError(response.status);
  return response.json();
}

export async function listCloud(token: string) {
  const items: Conversation[] = [];
  let cursor: string | undefined;
  // DynamoDB の読み取りページをまたぐ場合も、全件を揃えてから本文検索する。
  do {
    const page = historyPage.parse(await request(token, { action: "list", cursor }));
    items.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return items;
}
export async function saveCloud(
  token: string,
  id: string,
  turns: Turn[],
  version?: number,
): Promise<number> {
  const data = await request(token, {
    action: "save",
    item: { id, turns, version, updated: Date.now() },
  });
  if (!Number.isSafeInteger(data.version) || data.version < 1)
    throw new Error("Invalid history version");
  return data.version;
}
export async function removeCloud(token: string, id: string, version: number) {
  await request(token, { action: "delete", id, version });
}
