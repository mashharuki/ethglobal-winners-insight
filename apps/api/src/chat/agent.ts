import { finished } from "node:stream/promises";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { parseChat } from "../http/validation.js";
import { authorized } from "./auth.js";
import { historyResponse } from "./history.js";
import { analyze } from "./remote.js";

// Function URL は HTTP の入口だけを提供する。Cognito 確認前に有料処理を呼ばない。
export const handler = awslambda.streamifyResponse<APIGatewayProxyEventV2>(async (event, raw) => {
  function open(statusCode: number, stream = false) {
    return awslambda.HttpResponseStream.from(raw, {
      statusCode,
      headers: {
        "Content-Type": stream ? "application/x-ndjson; charset=utf-8" : "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
  async function json(status: number, value: unknown = { error: true }) {
    const out = open(status);
    // 最初の write で Lambda が HTTP ステータスとヘッダーを送信する。
    out.write(JSON.stringify(value));
    out.end();
    await finished(out);
  }
  const history = event.rawPath === "/v1/chat/history";
  if ((!history && event.rawPath !== "/v1/chat") || event.requestContext.http.method !== "POST")
    return json(404);
  const owner = await authorized(event.headers.authorization);
  if (!owner) return json(401);
  // 履歴の操作は推論と分離する。閲覧・保存・削除では Agent を起動しない。
  if (history) {
    if (event.isBase64Encoded) return json(400);
    const response = await historyResponse(owner, event.body);
    return json(response.status, response.body);
  }
  const input = parseChat(event);
  if (!input) return json(400);
  const out = open(200, true);
  const abort = new AbortController();
  out.once("close", () => abort.abort());
  // NDJSON の各行で本文の断片を送り、result が届いたときだけ画面で回答を確定する。
  const send = (value: unknown) => out.write(`${JSON.stringify(value)}\n`);
  try {
    const result = await analyze(input, {
      signal: abort.signal,
      emit: (text) => send({ delta: text }),
    });
    send({ result });
  } catch (error) {
    console.error("Agent failed", error instanceof Error ? error.name : "unknown");
    if (!out.destroyed) send({ error: true });
  } finally {
    out.end();
    await finished(out);
  }
});
