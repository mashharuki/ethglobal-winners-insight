import { handler } from "./handler.js";
import { createApiServer } from "./server.js";

// ローカル開発用。外部から接続できないようにループバックアドレスでのみ待ち受ける。
const port = Number(process.env.PORT || 3000);
createApiServer(handler).listen(port, "127.0.0.1", () =>
  console.log(`API 起動 http://127.0.0.1:${port}`),
);
