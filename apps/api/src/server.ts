import { createServer } from "node:http";
import type { handler } from "./handler.js";

/** 開発時はソースのハンドラー、結合テストでは配布用にビルドしたハンドラーを受け取る。 */
export function createApiServer(invoke: typeof handler) {
  return createServer(async (req, res) => {
    const match = /^\/v1\/events\/([^/]+)\/summary$/.exec(req.url?.split("?")[0] ?? "");
    if (req.method !== "GET" || !match?.[1]) {
      res.writeHead(404).end();
      return;
    }
    // API Gateway が渡すイベントのうち、ハンドラーが参照するパスパラメーターを再現する。
    const result = await invoke({ pathParameters: { eventSlug: match[1] } });
    res.writeHead(result.statusCode, result.headers).end(result.body);
  });
}
