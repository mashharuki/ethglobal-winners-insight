// 依存更新で壊れやすい CSV 入力と Faker の動的変数を、外部 API なしで検証する。
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import newman from "newman";

const dir = await mkdtemp(join(tmpdir(), "ewi-newman-"));
const csv = join(dir, "data.csv");
const requests = [];
const server = createServer((req, res) => {
  requests.push(req.url);
  res.end("ok");
});
try {
  await writeFile(csv, "event\ntokyo\n");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/{{event}}/{{$randomPhoneNumber}}`;
  const result = await new Promise((resolve, reject) => {
    newman.run(
      {
        collection: {
          info: { name: "Dependency compatibility" },
          item: [{ name: "CSV and Faker", request: { method: "GET", url } }],
        },
        iterationData: csv,
        timeoutRequest: 5000,
      },
      (error, run) => (error ? reject(error) : resolve(run)),
    );
  });
  assert.equal(result.run.failures.length, 0);
  assert.equal(requests.length, 1);
  assert.match(requests[0], /^\/tokyo\/\d{10}$/);
} finally {
  server.close();
  await rm(dir, { recursive: true, force: true });
}
