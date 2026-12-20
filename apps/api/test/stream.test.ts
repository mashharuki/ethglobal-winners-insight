import { once } from "node:events";
import { expect, it } from "vitest";
import { readAnswer } from "../../frontend/src/utils/stream.js";
import { createApiServer } from "../src/http/server.js";

it("日本語を逐次表示し、配信後のエラーを確定回答にしない", async () => {
  const answer = { answer: "受賞作品", note: "テスト", rows: [] };
  const server = createApiServer(async (event, progress) => {
    progress?.emit("受賞");
    progress?.emit("作品");
    return {
      statusCode: event.body === "{}" ? 500 : 200,
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(answer),
    };
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error();
    const post = (body: string) =>
      fetch(`http://127.0.0.1:${addr.port}/v1/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
        body,
      });
    const chunks: string[] = [];
    expect(await readAnswer(await post('{"question":"東京"}'), (t) => chunks.push(t))).toEqual(
      answer,
    );
    expect(chunks).toEqual(["受賞", "受賞作品"]);
    await expect(readAnswer(await post("{}"), () => {})).rejects.toThrow();
  } finally {
    server.close();
  }
});
