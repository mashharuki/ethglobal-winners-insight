import { readQuery } from "@ewi/db/query";
import { type TrendNews, TrendNewsSchema } from "@ewi/shared";
import { load } from "cheerio";
import { MIN_REQUEST_INTERVAL_MS } from "../config/settings.js";
import { type Clock, systemClock, Throttle } from "../fetch/throttle.js";

const feeds = {
  ef: "https://blog.ethereum.org/en/feed.xml",
  base: "https://www.base.org/blog/rss.xml",
};
const store = readQuery("news/refresh");
const failed = readQuery("news/failed");
const maxBytes = 2_000_000;

async function download(url: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error("RSS の取得に失敗しました");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("RSS の容量が上限を超えました");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function parseFeed(publisher: TrendNews["publisher"], xml: string, now: number) {
  if (!xml.trimEnd().endsWith("</rss>")) throw new Error("RSS が不完全です");
  const $ = load(xml, { xml: true });
  const articles = new Map<string, TrendNews>();
  const seen = new Set<string>();
  for (const item of $("rss > channel > item").toArray()) {
    const field = (key: string) => $(item).children(key).text().trim();
    const rawDate = field("pubDate");
    const timestamp = Date.parse(rawDate);
    if (
      !Number.isFinite(timestamp) ||
      timestamp > now ||
      new Date(timestamp).toUTCString() !== rawDate
    )
      continue;
    const description = load(field("description"));
    description("script,style,template").remove();
    const result = TrendNewsSchema.safeParse({
      publisher,
      url: field("link").replace(/\/$/, ""),
      title: field("title").replace(/\s+/g, " "),
      publishedOn: new Date(timestamp).toISOString().slice(0, 10),
      summary: description.root().text().replace(/\s+/g, " ").trim().slice(0, 480),
    });
    if (!result.success) continue;
    const article = result.data;
    const identity = article.title.toLowerCase();
    if (seen.has(identity) || articles.has(article.url)) continue;
    seen.add(identity);
    articles.set(article.url, article);
  }
  if (!articles.size) throw new Error("対象の記事がありません");
  return [...articles.values()];
}

type Query = (sql: string, params: string[]) => Promise<unknown>;

export async function refreshNews(query: Query, retrieve = download, clock: Clock = systemClock) {
  const throttle = new Throttle(MIN_REQUEST_INTERVAL_MS, clock);
  const errors: string[] = [];
  for (const publisher of Object.keys(feeds) as TrendNews["publisher"][]) {
    try {
      await throttle.wait();
      const xml = await retrieve(feeds[publisher]);
      const articles = parseFeed(publisher, xml, clock.now());
      await query(store, [publisher, JSON.stringify(articles)]);
      console.log(`${publisher} の公式発表を ${articles.length} 件確認しました`);
    } catch {
      await query(failed, [publisher]);
      errors.push(publisher);
    }
  }
  if (errors.length) throw new Error(`公式発表の更新失敗: ${errors.join(", ")}`);
}
