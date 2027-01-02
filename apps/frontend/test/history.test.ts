import { expect, it, vi } from "vitest";
import { deleteConversation, readConversations, saveConversation } from "../src/utils/chatHistory";

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
    clear: () => data.clear(),
  };
}
const question = { id: 1, question: "Show winners" };
const result = {
  answer: "**Answer**",
  rows: [
    {
      label: "Title",
      value: "Value",
      detail: "Detail",
      url: "https://ethglobal.com/showcase/test-12345",
    },
  ],
  note: "note",
  charts: [
    {
      title: "Winners",
      display: "bar" as const,
      points: [{ label: "2025", submissions: 4, winners: 2 }],
    },
  ],
};

it("保存したグラフや出典を再開し、同じ会話だけを更新日時順に並べ直す", () => {
  const storage = memory();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  const clock = vi
    .spyOn(Date, "now")
    .mockReturnValueOnce(1)
    .mockReturnValueOnce(2)
    .mockReturnValueOnce(3);
  try {
    saveConversation(storage, "guest", a, [{ ...question, result }]);
    saveConversation(storage, "guest", b, [{ ...question, error: true }]);
    const list = readConversations(storage, "guest");
    expect(list.map((x) => x.id)).toEqual([b, a]);
    expect(list[1].turns[0].result).toEqual(result);
    saveConversation(storage, "guest", a, [...list[1].turns, { id: 2, question: "Why?", result }]);
    expect(readConversations(storage, "guest").map((x) => [x.id, x.turns.length])).toEqual([
      [a, 2],
      [b, 1],
    ]);
  } finally {
    clock.mockRestore();
  }
});

it("未完了の質問を停止済みとして復元し、余分なフィールドを保存しない", () => {
  const storage = memory();
  const pending = { ...question, token: "secret", partial: "fragment" };
  saveConversation(storage, "guest", crypto.randomUUID(), [pending]);
  expect(readConversations(storage, "guest")[0].turns).toEqual([{ ...question, stopped: true }]);
  expect(storage.getItem(storage.key(0) ?? "")).not.toMatch(/secret|fragment/);
  expect(pending).not.toHaveProperty("stopped");
});

it("壊れた会話を無視し、別の利用者の履歴を表示・削除しない", () => {
  const storage = memory(),
    id = crypto.randomUUID();
  storage.setItem("ewi.chat.v1:guest:bad", "{");
  saveConversation(storage, "guest", id, [question]);
  saveConversation(storage, "cognito:a", id, [{ ...question, result }]);
  expect(readConversations(storage, "cognito:b")).toEqual([]);
  expect(readConversations(storage, "guest")).toHaveLength(1);
  deleteConversation(storage, "guest", id);
  expect(readConversations(storage, "guest")).toEqual([]);
  expect(readConversations(storage, "cognito:a")).toHaveLength(1);
});
