import { describe, expect, it } from "vitest";
import { orgIdFromLogoUrl, parseListHtml, splitShowcasePath } from "../../src/parse/parseList.js";
import { fixture } from "../helpers.js";

describe("一覧のリンク解析", () => {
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
