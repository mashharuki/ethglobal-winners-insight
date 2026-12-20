import { describe, expect, it, vi } from "vitest";
import { ContextDevFetcher } from "../../src/fetch/fetcher.js";
import { crawlEventList } from "../../src/fetch/listPages.js";
import { Throttle } from "../../src/fetch/throttle.js";
import { FakeClock, fixture } from "../helpers.js";

const scrape = vi.hoisted(() => vi.fn());
vi.mock("context.dev", () => ({
  default: class {
    web = { scrape };
  },
}));

function fetcher() {
  return new ContextDevFetcher("fixture", new Throttle(2200, new FakeClock()));
}

describe("Context.dev の応答形式", () => {
  it("描画結果が先頭ページに戻っても元の HTML から次ページの作品を取り込む", async () => {
    const first = fixture("list-page-1.html");
    for (const page of [first, fixture("list-page-2.html")]) {
      const html = `<html><body><header>不要な情報</header>${page}</body></html>`;
      scrape.mockResolvedValueOnce({
        html: { success: true, data: first },
        bytes: { success: true, data: { base64: Buffer.from(html).toString("base64") } },
      });
    }
    const { cards, pages } = await crawlEventList(fetcher(), "testville2099");
    expect(scrape).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        url: "https://ethglobal.com/showcase?events=testville2099&page=2",
        formats: { bytes: true },
      }),
    );
    expect(cards.map((c) => c.id)).toEqual(["ab1c2", "zz9y8", "qq111", "rr222"]);
    expect(pages[1]?.content).not.toContain("不要な情報");
    expect(pages[0]?.content).toContain("page=2");
  });

  it("元の HTML を取得できなければ描画結果で代用しない", async () => {
    scrape.mockResolvedValueOnce({
      html: { success: true, data: fixture("list-page-1.html") },
      bytes: { success: false, error_code: "BYTES_FAILED" },
    });
    await expect(crawlEventList(fetcher(), "testville2099")).rejects.toThrow("BYTES_FAILED");
  });

  it("詳細は従来の Markdown と本文抽出を使う", async () => {
    const md = fixture("detail-winner.md");
    scrape.mockResolvedValueOnce({ markdown: { success: true, data: md } });
    const result = await fetcher().scrape({
      url: "https://example.com/test",
      format: "markdown",
      mainContentOnly: true,
    });
    expect(result.content).toBe(md);
    expect(scrape).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formats: { markdown: true },
        sharedParams: { mainContentOnly: true },
      }),
    );
  });
});
