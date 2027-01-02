import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { afterEach, expect, test, vi } from "vitest";
import { historyResponse } from "../src/chat/history.js";

const id = crypto.randomUUID();
const item = { id, updated: 1, turns: [{ id: 1, question: "test", stopped: true }] };
function setup() {
  vi.stubEnv("CHAT_HISTORY_TABLE", "test");
  const db = new DynamoDBClient({});
  const send = vi.spyOn(db, "send").mockResolvedValue(undefined);
  return { send, run: (input: unknown) => historyResponse("alice", JSON.stringify(input), db) };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
test("所有者を本文から指定できず、破損した会話や過大な書き込みはDBに送らない", async () => {
  const { run, send } = setup();
  expect((await run({ action: "list", owner: "bob" })).status).toBe(400);
  expect((await run({ action: "save", item: { ...item, turns: [] } })).status).toBe(400);
  expect((await run({ action: "save", item: { ...item, extra: "a".repeat(400000) } })).status).toBe(
    413,
  );
  expect(send).not.toHaveBeenCalled();
});
test("本人の会話だけをページ送りし、書き込みと削除には版を照合する", async () => {
  const { run, send } = setup();
  expect((await run({ action: "save", item })).body).toEqual({ version: 1 });
  expect(send.mock.calls[0]?.[0].input).toMatchObject({
    Item: { owner: { S: "alice" }, id: { S: id } },
    ConditionExpression: "attribute_not_exists(id)",
  });
  await run({ action: "list", cursor: id });
  expect(send.mock.calls[1]?.[0].input).toMatchObject({
    ExclusiveStartKey: { owner: { S: "alice" }, id: { S: id } },
    ExpressionAttributeValues: { ":owner": { S: "alice" } },
  });
  expect((await run({ action: "save", item: { ...item, version: 1 } })).body).toEqual({
    version: 2,
  });
  send.mockRejectedValueOnce(
    Object.assign(new Error(), { name: "ConditionalCheckFailedException" }),
  );
  expect((await run({ action: "delete", id, version: 1 })).status).toBe(409);
  expect(send.mock.calls[3]?.[0].input).toMatchObject({
    Key: { owner: { S: "alice" }, id: { S: id } },
    ConditionExpression: "#v = :v",
  });
});
