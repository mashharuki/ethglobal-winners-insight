import { createServer } from "node:http";
import spec from "../../../packages/openapi/openapi.json" with { type: "json" };
import type { handler } from "./handler.js";

// ローカルでも OpenAPI のパスから API Gateway と同じイベントを組み立てる。
const routes = Object.entries(spec.paths).map(([path, item]) => ({
  method: "post" in item ? "POST" : "GET",
  routeKey: `${"post" in item ? "POST" : "GET"} ${path}`,
  pattern: new RegExp(`^${path.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)")}$`),
}));
export function createApiServer(invoke: typeof handler) {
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
      const result = await invoke({
        body,
        routeKey,
        pathParameters: match.groups,
        queryStringParameters: Object.fromEntries(new URLSearchParams(query)),
      });
      res.writeHead(result.statusCode, result.headers).end(result.body);
      return;
    }
    res.writeHead(404).end();
  });
}
