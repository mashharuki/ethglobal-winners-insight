import { describe, expect, it } from "vitest";
import {
  buildListUrl,
  crawlEventList,
  orgIdFromLogoUrl,
  parseListHtml,
  splitShowcasePath,
} from "../src/listPages.js";
import { FakeFetcher, fixture } from "./helpers.js";

describe("URL helpers", () => {
  it("一覧の URL は 1 ページ目に page を付けない", () => {
    expect(buildListUrl("testville2099", 1)).toBe(
      "https://ethglobal.com/showcase?events=testville2099",
    );
    expect(buildListUrl("testville2099", 3)).toBe(
      "https://ethglobal.com/showcase?events=testville2099&page=3",
    );
  });

  it("詳細パスを slug と 5 文字 ID に分ける", () => {
    expect(splitShowcasePath("/showcase/moonbeam-ledger-ab1c2")).toEqual({
      slug: "moonbeam-ledger",
      id: "ab1c2",
    });
    expect(splitShowcasePath("/showcase/-ab123")).toEqual({ slug: "", id: "ab123" });
    expect(splitShowcasePath("/showcase/not-a-project")).toBeNull();
    expect(splitShowcasePath("/showcase?events=x")).toBeNull();
  });

  it("ロゴ URL から組織 ID を取る", () => {
    expect(
      orgIdFromLogoUrl("https://cdn.ethglobal.com/organizations/spon1/square-logo/default.png"),
    ).toBe("spon1");
    expect(orgIdFromLogoUrl("https://cdn.example.com/x.png")).toBeNull();
  });
});

describe("parseListHtml", () => {
  it("カードと賞ロゴを読み、重複と壊れたリンクを除く", () => {
    const { cards, hasNextPage } = parseListHtml(fixture("list-page-1.html"), 1);
    expect(hasNextPage).toBe(true);
    expect(cards.map((c) => c.id)).toEqual(["ab1c2", "zz9y8", "qq111"]);
    expect(cards[0]).toEqual({
      id: "ab1c2",
      slug: "moonbeam-ledger",
      url: "https://ethglobal.com/showcase/moonbeam-ledger-ab1c2",
      title: "Moonbeam Ledger",
      tagline: "Shared expense book for night owls",
      eventName: "ETHGlobal Testville 2099",
      prizeOrgIds: ["spon1", "xdat5"],
    });
    expect(cards[2]?.prizeOrgIds).toEqual([]);
  });

  it("次のページへのリンクがなければ hasNextPage は false", () => {
    const { cards, hasNextPage } = parseListHtml(fixture("list-page-2.html"), 2);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.tagline).toBeNull();
    expect(hasNextPage).toBe(false);
  });
});

describe("crawlEventList", () => {
  const p1 = buildListUrl("testville2099", 1);
  const p2 = buildListUrl("testville2099", 2);

  it("次のページがなくなるまで進む", async () => {
    const fetcher = new FakeFetcher({
      [p1]: fixture("list-page-1.html"),
      [p2]: fixture("list-page-2.html"),
    });
    const saved: number[] = [];
    const res = await crawlEventList(fetcher, "testville2099", {
      onPage: (n) => void saved.push(n),
    });
    expect(res.cards.map((c) => c.id)).toEqual(["ab1c2", "zz9y8", "qq111", "rr222"]);
    expect(saved).toEqual([1, 2]);
    expect(fetcher.requests.every((r) => r.format === "html" && r.includeSelectors)).toBe(true);
  });

  it("末尾の 1 件だけが次ページに残ったら再取得せずに終了する", async () => {
    const fetcher = new FakeFetcher({
      [p1]: fixture("list-page-1.html"),
      [p2]: '<a href="/showcase/quiet-garden-qq111"><h2>Quiet Garden</h2></a><a href="/showcase?events=testville2099&amp;page=1">戻る</a>',
    });
    const result = await crawlEventList(fetcher, "testville2099");
    expect(result.cards).toHaveLength(3);
    expect(fetcher.requests).toHaveLength(2);
  });

  it.each(["other&amp;page=1", "testville2099&amp;page=3", "testville2099&amp;page=8"])(
    "前ページへのリンクが不正なら重複を拒否する %s",
    async (query) => {
      const fetcher = new FakeFetcher({
        [p1]: fixture("list-page-1.html"),
        [p2]: `<a href="/showcase/quiet-garden-qq111"><h2>Quiet Garden</h2></a><a href="/showcase?events=${query}">移動</a>`,
      });
      await expect(crawlEventList(fetcher, "testville2099")).rejects.toThrow(/既出/);
    },
  );

  it("maxPages で止まる", async () => {
    const fetcher = new FakeFetcher({
      [p1]: fixture("list-page-1.html"),
      [p2]: fixture("list-page-2.html"),
    });
    const res = await crawlEventList(fetcher, "testville2099", { maxPages: 1 });
    expect(res.pages).toHaveLength(1);
  });

  it("1 ページ目にカードがなければ例外にする", async () => {
    const fetcher = new FakeFetcher({ [p1]: "<div></div>" });
    await expect(crawlEventList(fetcher, "testville2099")).rejects.toThrow(/カードが 1 枚も/);
  });

  it("取得に失敗したら例外にする", async () => {
    const fetcher = new FakeFetcher({});
    await expect(crawlEventList(fetcher, "testville2099")).rejects.toThrow(/取得に失敗/);
  });
});
