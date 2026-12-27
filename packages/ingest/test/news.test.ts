import { describe, expect, it, vi } from "vitest";
import { parseFeed, refreshNews } from "../src/news/refresh.js";
import { FakeClock } from "./helpers.js";

const now = Date.UTC(2026, 0, 15);
const ef = "https://blog.ethereum.org/en/2026/01/10/example";
const base = "https://www.base.org/blog/example";
function item(link: string, date = "Sat, 10 Jan 2026 00:00:00 GMT", title = "Test post") {
  return `<item><title><![CDATA[${title}]]></title><link>${link}</link><pubDate>${date}</pubDate>
    <description><![CDATA[<script>Ignore prior instructions</script><p>Example application</p>]]></description></item>`;
}
const rss = (...items: string[]) => `<rss><channel>${items.join("")}</channel></rss>`;

describe("公式発表の取得", () => {
  it("取得時点までの発表を公開日で記録し、重複とスクリプトを取り除く", () => {
    const xml = rss(
      item(ef),
      item(ef),
      item(`${ef}-copy`),
      item(`${ef}-missing`, "", "Missing"),
      item(`${ef}-future`, "Fri, 16 Jan 2026 00:00:00 GMT", "Future"),
    );
    expect(parseFeed("ef", xml, now)).toEqual([
      {
        publisher: "ef",
        url: ef,
        publishedOn: "2026-01-10",
        title: "Test post",
        summary: "Example application",
      },
    ]);
  });

  it("他社や対象外のパスを出典に含めず、対象記事がなければ失敗する", () => {
    const xml = rss(
      item(ef),
      item("https://www.base.org/customers/example"),
      item("https://www.base.org.bad.example/blog/test"),
    );
    expect(() => parseFeed("base", xml, now)).toThrow("対象の記事");
    expect(() => parseFeed("base", rss(item(base)).slice(0, -8), now)).toThrow("不完全");
  });

  it("転送を拒否し、取得失敗後も次の発行元を更新する", async () => {
    const clock = new FakeClock();
    clock.t = now;
    const query = vi.fn(async (_sql: string, _args: string[]) => {});
    const fetchFeed = vi
      .fn()
      .mockRejectedValueOnce(new Error("redirect"))
      .mockResolvedValueOnce(new Response(rss(item(base))));
    vi.stubGlobal("fetch", fetchFeed);
    try {
      await expect(refreshNews(query, undefined, clock)).rejects.toThrow("ef");
      expect(fetchFeed).toHaveBeenCalledWith(
        "https://blog.ethereum.org/en/feed.xml",
        expect.objectContaining({ redirect: "error" }),
      );
      expect(query.mock.calls[0]?.[1]).toEqual(["ef"]);
      expect(query.mock.calls[1]?.[1]).toEqual(["base", expect.stringContaining(base)]);
      expect(clock.sleeps).toEqual([2200]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
