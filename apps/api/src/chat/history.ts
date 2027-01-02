import {
  DeleteItemCommand,
  DynamoDBClient,
  PutItemCommand,
  QueryCommand,
} from "@aws-sdk/client-dynamodb";
import { conversation, historyRequest } from "@ewi/shared/chat-history";

const db = new DynamoDBClient({ maxAttempts: 1 });
const failure = (status: number) => ({ status, body: { error: true } });

// 1会話分の JSON を1回で更新する。属性名やキーの領域を残し、上限超過時も既存履歴を壊さない。
export async function historyResponse(owner: string, body?: string, client = db) {
  const TableName = process.env.CHAT_HISTORY_TABLE;
  if (!TableName) return failure(503);
  if (!body || Buffer.byteLength(body) > 380 * 1024) return failure(413);
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return failure(400);
  }
  const parsed = historyRequest.safeParse(value);
  if (!parsed.success) return failure(400);
  const request = parsed.data;
  const key = (id: string) => ({ owner: { S: owner }, id: { S: id } });
  try {
    if (request.action === "list") {
      // ページ境界にも認証済みの所有者を使い、他人のパーティションは参照しない。
      const page = await client.send(
        new QueryCommand({
          TableName,
          ConsistentRead: true,
          KeyConditionExpression: "#owner = :owner",
          ExpressionAttributeNames: { "#owner": "owner" },
          ExpressionAttributeValues: { ":owner": { S: owner } },
          ExclusiveStartKey: request.cursor ? key(request.cursor) : undefined,
        }),
      );
      const items = (page.Items ?? []).map((item) =>
        conversation.parse(JSON.parse(item.payload?.S ?? "")),
      );
      return { status: 200, body: { items, cursor: page.LastEvaluatedKey?.id?.S } };
    }
    // 編集・削除は読み込んだ版と一致する場合に限定し、別端末の更新や削除を巻き戻さない。
    const version = request.action === "save" ? request.item.version : request.version;
    const condition =
      version === undefined
        ? { ConditionExpression: "attribute_not_exists(id)" }
        : {
            ConditionExpression: "#v = :v",
            ExpressionAttributeNames: { "#v": "version" },
            ExpressionAttributeValues: { ":v": { N: String(version) } },
          };
    if (request.action === "delete") {
      await client.send(new DeleteItemCommand({ TableName, Key: key(request.id), ...condition }));
      return { status: 200, body: { deleted: true } };
    }
    const item = { ...request.item, updated: Date.now(), version: (version ?? 0) + 1 };
    await client.send(
      new PutItemCommand({
        TableName,
        ...condition,
        Item: {
          ...key(item.id),
          version: { N: String(item.version) },
          payload: { S: JSON.stringify(item) },
        },
      }),
    );
    return { status: 200, body: { version: item.version } };
  } catch (err) {
    if (err instanceof Error && err.name === "ConditionalCheckFailedException") return failure(409);
    console.error("Chat history failed", err instanceof Error ? err.name : "unknown");
    return failure(503);
  }
}
