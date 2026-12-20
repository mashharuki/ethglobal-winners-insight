import { describe, expect, it } from "vitest";
import { parseDetailMarkdown, parsePrizeLine } from "../../src/parse/parseDetail.js";
import { fixture } from "../helpers.js";

describe("parsePrizeLine", () => {
  it("スポンサー・賞名・順位に分ける", () => {
    expect(parsePrizeLine("#### Sponsor One - Best Use of Widgets 1st place")).toEqual({
      sponsor: "Sponsor One",
      prizeName: "Best Use of Widgets",
      placement: "1st place",
      isFinalist: false,
      raw: "Sponsor One - Best Use of Widgets 1st place",
    });
  });

  it("順位がない賞は placement が null", () => {
    expect(parsePrizeLine("Acme - Pool Prize")?.placement).toBeNull();
  });

  it("賞名に ' - ' を含んでも、最初の区切りでスポンサーを切る", () => {
    const p = parsePrizeLine("Acme - Best App - Mobile 2nd place");
    expect(p?.sponsor).toBe("Acme");
    expect(p?.prizeName).toBe("Best App - Mobile");
    expect(p?.placement).toBe("2nd place");
  });

  it("ETHGlobal のファイナリストを見分け、絵文字を落とす", () => {
    const p = parsePrizeLine("- ETHGlobal - 🏆 ETHGlobal Testville 2099 Finalist");
    expect(p?.isFinalist).toBe(true);
    expect(p?.prizeName).toBe("ETHGlobal Testville 2099 Finalist");
  });

  it("区切りのない行は null", () => {
    expect(parsePrizeLine("Mystery prize without separator")).toBeNull();
    expect(parsePrizeLine("   ")).toBeNull();
  });
});

describe("parseDetailMarkdown", () => {
  it("受賞作の詳細を分解する", () => {
    const d = parseDetailMarkdown(fixture("detail-winner.md"));
    expect(d.title).toBe("Moonbeam Ledger");
    expect(d.eventName).toBe("ETHGlobal Testville 2099");
    expect(d.eventSlug).toBe("testville2099");
    expect(d.prizes.map((p) => [p.sponsor, p.prizeName, p.placement, p.isFinalist])).toEqual([
      ["Sponsor One", "Best Use of Widgets", "1st place", false],
      ["Sponsor One", "Most Creative Widget", "3rd place", false],
      ["ETHGlobal", "ETHGlobal Testville 2099 Finalist", null, true],
    ]);
    expect(d.unparsedPrizeLines).toEqual(["Mystery prize without separator"]);
    expect(d.description).toBe(
      "Moonbeam Ledger is a made-up app for this test.\n\nIt has two paragraphs.",
    );
    // 曲がったアポストロフィの見出しも拾い、背景画像の手前で切る
    expect(d.howItsMade).toBe("Built with imaginary tools.\nStill part of the text.");
  });

  it("受賞していない作品は賞が空", () => {
    const d = parseDetailMarkdown(fixture("detail-nonwinner.md"));
    expect(d.title).toBe("Quiet Garden");
    expect(d.prizes).toEqual([]);
    expect(d.unparsedPrizeLines).toEqual([]);
    expect(d.howItsMade).toBe("Nothing real.");
  });

  it("改行が CRLF でも同じ結果になる", () => {
    const md = fixture("detail-winner.md");
    expect(parseDetailMarkdown(md.replace(/\n/g, "\r\n"))).toEqual(parseDetailMarkdown(md));
  });

  it("箇条書きの Winner of にも対応する", () => {
    const d = parseDetailMarkdown(
      "## X\n\n### Created At\n\n[E](/events/e1)\n\n### Winner of\n\n- Acme - Prize 1st place\n\n### Project Description\n\nhi\n",
    );
    expect(d.eventSlug).toBe("e1");
    expect(d.prizes).toHaveLength(1);
    expect(d.prizes[0]?.sponsor).toBe("Acme");
  });

  it("見出しがなければ空の結果を返す（例外にしない）", () => {
    const d = parseDetailMarkdown("nothing here");
    expect(d.title).toBeNull();
    expect(d.prizes).toEqual([]);
  });
});
