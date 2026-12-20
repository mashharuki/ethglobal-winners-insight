import { createServer } from "node:http";
import type { Progress } from "@ewi/analysis/chat";
import spec from "../../../../packages/openapi/openapi.json" with { type: "json" };
import type { handler } from "../handler.js";

// ローカルでも OpenAPI のパスから API Gateway と同じイベントを組み立てる。
const routes = Object.entries(spec.paths).map(([path, item]) => ({
  method: "post" in item ? "POST" : "GET",
  routeKey: `${"post" in item ? "POST" : "GET"} ${path}`,
  pattern: new RegExp(`^${path.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)")}$`),
}));
export function createApiServer(
  invoke: (event: Parameters<typeof handler>[0], progress?: Progress) => ReturnType<typeof handler>,
) {
  return createServer(async (req, res) => {
    const [path, query] = (req.url ?? "").split("?");
    for (const { method, routeKey, pattern } of routes) {
      const match = pattern.exec(path ?? "");
      if (req.method !== method || !match) continue;
      let body: string | undefined;
      if (method === "POST") {
        if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
          res.writeHead(415).end();
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        // Content-Length がない場合も、本文全体をメモリに載せる前に受信量を制限する。
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 4096) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
        body = Buffer.concat(chunks).toString("utf8");
      }
      // 最初の本文が届くまでは通常のHTTPエラーを返せるようヘッダー送信を遅らせる。
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      const progress =
        method === "POST" && req.headers.accept?.includes("application/x-ndjson")
          ? {
              signal: controller.signal,
              emit(text: string) {
                if (res.destroyed) return;
                if (!res.headersSent)
                  res.writeHead(200, {
                    "content-type": "application/x-ndjson; charset=utf-8",
                    "cache-control": "no-store",
                  });
                res.write(JSON.stringify({ delta: text }) + "\n");
              },
            }
          : undefined;
      const result = await invoke(
        {
          body,
          routeKey,
          pathParameters: match.groups,
          queryStringParameters: Object.fromEntries(new URLSearchParams(query)),
        },
        progress,
      );
      if (res.destroyed) return;
      if (res.headersSent) {
        // 途中で失敗した場合は断片を確定回答として扱わない。
        res.end(
          JSON.stringify(
            result.statusCode === 200 ? { result: JSON.parse(result.body) } : { error: true },
          ) + "\n",
        );
        return;
      }
      res.writeHead(result.statusCode, result.headers).end(result.body);
      return;
    }
    res.writeHead(404).end();
  });
}
