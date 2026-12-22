import { handleRequest } from "./handler.js";
import { createApiServer } from "./http/server.js";

// ローカル開発用。外部から接続できないようにループバックアドレスでのみ待ち受ける。
const port = Number(process.env.PORT || 3000);
// ローカルでは明示的に有効化した場合だけ課金対象の推論を行う。AWS では専用 Lambda が認証を担う。
const research =
  process.env.CHAT_BEDROCK === "1" ? (await import("@ewi/analysis/chat")).research : undefined;
createApiServer((event, progress) => handleRequest(event, research, progress)).listen(
  port,
  "127.0.0.1",
  () => console.log(`API 起動 http://127.0.0.1:${port}`),
);
