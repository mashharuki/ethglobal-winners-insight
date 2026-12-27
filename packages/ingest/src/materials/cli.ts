import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { connect, migrate } from "@ewi/db";
import { readQuery } from "@ewi/db/query";
import { readConfig } from "../config/settings.js";
import { Throttle } from "../fetch/throttle.js";
import { RawStore } from "../storage/rawStore.js";
import { inspectMaterials } from "./extract.js";

const { values } = parseArgs({
  options: {
    event: { type: "string" },
    project: { type: "string" },
    raw: { type: "string" },
    refresh: { type: "boolean" },
  },
});
const { databaseUrl, requestIntervalMs } = readConfig();
if (!values.event || !/^[a-z0-9-]+$/.test(values.event) || !databaseUrl)
  throw new Error("--event と DATABASE_URL が必要です。");
if (values.project !== undefined && !/^[a-z0-9]{5}$/.test(values.project))
  throw new Error("--project は5文字の作品IDで指定してください。");
const root = fileURLToPath(new URL("../../../../raw/", import.meta.url));
const store = await RawStore.latest(
  resolve(values.raw ?? root),
  values.event,
  new Date().toISOString().slice(0, 10),
);
const details = await store.readDetails();
if (!details.size || (values.project && !details.has(values.project)))
  throw new Error("保存済みの詳細 Markdown が見つかりません。");

const throttle = new Throttle(requestIntervalMs);
async function get(address: string) {
  const url = new URL(address);
  if (
    ![
      "https://api.github.com",
      "https://raw.githubusercontent.com",
      "https://docs.google.com",
    ].includes(url.origin)
  )
    throw new Error("対象外のURLです。");
  await throttle.wait();
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!res.ok || !res.body) throw new Error("資料を取得できませんでした。");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of res.body) {
    bytes += chunk.length;
    if (bytes > 2_000_000) throw new Error("資料が大きすぎます。");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
const client = connect(databaseUrl);
await client.connect();
try {
  await migrate(client);
  const winners = await client.query<{ id: string; title: string; input_hash: string | null }>(
    readQuery("materials/winners"),
    [values.event, values.project ?? null],
  );
  if (!winners.rowCount) throw new Error("受賞作のある大会を先に投入してください。");
  let updated = 0,
    verified = 0,
    failed = 0;
  for (const winner of winners.rows) {
    const input = details.get(winner.id);
    if (!input) continue;
    const hash = createHash("sha256")
      .update(JSON.stringify([1, winner.title, input]))
      .digest("hex");
    if (!values.refresh && hash === winner.input_hash) continue;
    const records = await inspectMaterials(input, winner.title, get);
    if (records.some((r) => r.status === "unavailable")) {
      failed++;
      if (winner.input_hash && hash === winner.input_hash) continue;
    }
    await client.query(readQuery("begin"));
    try {
      await client.query(readQuery("materials/delete"), [winner.id]);
      await client.query(readQuery("materials/save"), [winner.id, hash, JSON.stringify(records)]);
      await client.query(readQuery("commit"));
    } catch (err) {
      await client.query(readQuery("rollback"));
      throw err;
    }
    updated++;
    verified += records.filter((row) => row.status === "verified").length;
  }
  console.log(
    `受賞作 ${winners.rowCount} 件、更新 ${updated} 件、確認した特徴 ${verified} 件、取得失敗を含む作品 ${failed} 件`,
  );
  if (failed) process.exitCode = 1;
} finally {
  await client.end();
}
