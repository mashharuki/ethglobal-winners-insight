import { finished } from "node:stream/promises";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { parseChat } from "../http/validation.js";
import { authorized } from "./auth.js";
import { analyze } from "./remote.js";

// Function URL は HTTP の入口だけを提供する。Cognito 確認前に有料処理を呼ばない。
export const handler = awslambda.streamifyResponse<APIGatewayProxyEventV2>(async (event, raw) => {
  function open(statusCode: number) {
    return awslambda.HttpResponseStream.from(raw, {
      statusCode,
      headers: {
        "Content-Type":
          statusCode === 200 ? "application/x-ndjson; charset=utf-8" : "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
  async function reject(status: number) {
    const out = open(status);
    // 最初の write で Lambda が HTTP ステータスとヘッダーを送信する。
    out.write(JSON.stringify({ error: true }));
    out.end();
    await finished(out);
  }
  if (event.rawPath !== "/v1/chat" || event.requestContext.http.method !== "POST")
    return reject(404);
  if (!(await authorized(event.headers.authorization))) return reject(401);
  const input = parseChat(event);
  if (!input) return reject(400);
  const out = open(200);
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
