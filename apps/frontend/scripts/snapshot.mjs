// ローカルの公開 API から集計値だけを保存する。チャットの有効・無効は実行時に取得する。
import { writeFile } from "node:fs/promises";

async function get(route) {
  const response = await fetch(`http://127.0.0.1:3000/v1/${route}`);
  if (!response.ok) throw new Error(`${route} HTTP ${response.status}`);
  return response.json();
}
const [summary, events, trends, sponsors] = await Promise.all(
  ["dashboard/summary", "events", "trends", "sponsors"].map(get),
);
delete summary.agentEnabled;
await writeFile(
  new URL("../public/dashboard.json", import.meta.url),
  JSON.stringify({ summary, events, trends, sponsors }),
);
