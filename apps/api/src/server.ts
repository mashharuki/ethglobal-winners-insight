import { createServer } from "node:http";
import spec from "../../../packages/openapi/openapi.json" with { type: "json" };
import type { handler } from "./handler.js";

// ローカルでも OpenAPI のパスから API Gateway と同じイベントを組み立てる。
const routes = Object.keys(spec.paths).map((path) => ({
  routeKey: `GET ${path}`,
  pattern: new RegExp(`^${path.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)")}$`),
}));
export function createApiServer(invoke: typeof handler) {
  return createServer(async (req, res) => {
    const [path, query] = (req.url ?? "").split("?");
    for (const { routeKey, pattern } of routes) {
      const match = pattern.exec(path ?? "");
      if (req.method !== "GET" || !match) continue;
      const result = await invoke({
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
