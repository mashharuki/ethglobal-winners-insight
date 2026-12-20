import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import newman from "newman";

const spec = JSON.parse(readFileSync("openapi.json", "utf8"));
const collection = JSON.parse(readFileSync("postman/dashboard.postman_collection.json", "utf8"));
const route = "/v1/events/{eventSlug}/summary";
const examples = spec.paths[route].get.responses;
const summary = examples[200].content["application/json"].example;

// 通常は OpenAPI の例を返すローカルサーバーだけに接続する。
let baseUrl = process.env.API_BASE_URL?.replace(/\/+$/, "");
let server;
if (!baseUrl) {
  server = createServer((req, res) => {
    const ok = req.method === "GET" && req.url === route.replace("{eventSlug}", summary.eventSlug);
    const status = ok ? 200 : 404;
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(examples[status].content["application/json"].example));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}
try {
  const eventSlug = server ? summary.eventSlug : process.env.API_EVENT_SLUG || "lisbon2026";
  const result = await new Promise((resolve, reject) => {
    newman.run(
      {
        collection,
        envVar: [
          { key: "baseUrl", value: baseUrl },
          { key: "eventSlug", value: eventSlug },
        ],
        reporters: "cli",
        timeoutRequest: 10000,
      },
      (error, run) => (error ? reject(error) : resolve(run)),
    );
  });
  if (result.run.failures.length || !result.run.stats.assertions.total) process.exitCode = 1;
} finally {
  server?.close();
}
