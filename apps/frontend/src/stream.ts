import type { ChatAnswer } from "@ewi/openapi";

export async function readAnswer(
  response: Response,
  show: (text: string) => void,
): Promise<ChatAnswer> {
  if (!response.ok) throw new Error("回答の取得に失敗しました");
  if (!response.headers.get("content-type")?.includes("application/x-ndjson"))
    return response.json();
  if (!response.body) throw new Error("配信が空です");
  // ネットワークの分割位置は日本語の文字境界やJSONの改行位置と一致しない。
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("回答が途中で切断されました");
      buffer += value;
      let end = buffer.indexOf("\n");
      while (end >= 0) {
        const frame = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (frame.result) return frame.result;
        if (typeof frame.delta !== "string") throw new Error("分析を完了できませんでした");
        text += frame.delta;
        show(text);
        end = buffer.indexOf("\n");
      }
    }
  } finally {
    await reader.cancel();
  }
}
