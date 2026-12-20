import { handleRequest } from "./handler.js";
import { createApiServer } from "./http/server.js";

// ローカル開発用。外部から接続できないようにループバックアドレスでのみ待ち受ける。
const port = Number(process.env.PORT || 3000);
// 課金を伴う分析Agentはローカルの明示的な設定に限定する。
const research =
  process.env.CHAT_BEDROCK === "1" ? (await import("@ewi/analysis/chat")).research : undefined;
createApiServer((event, progress) => handleRequest(event, research, progress)).listen(
  port,
  "127.0.0.1",
  () => console.log(`API 起動 http://127.0.0.1:${port}`),
);
