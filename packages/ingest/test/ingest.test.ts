import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sponsorId } from "../src/db.js";
import { runIngest } from "../src/ingest.js";
import { buildListUrl } from "../src/listPages.js";
import { readDataset, readReport, writeDataset } from "../src/output.js";
import { buildRecords, reparse } from "../src/pipeline.js";
import { RawStore } from "../src/rawStore.js";
import { summarize, summaryToMarkdown } from "../src/summary.js";
import { FakeFetcher, fixture } from "./helpers.js";

const EVENT = "testville2099";
const pages = () => ({
  [buildListUrl(EVENT, 1)]: fixture("list-page-1.html"),
  [buildListUrl(EVENT, 2)]: fixture("list-page-2.html"),
  "https://ethglobal.com/showcase/moonbeam-ledger-ab1c2": fixture("detail-winner.md"),
  // pebble-pay の詳細は取れなかったことにする
});
const tmp = () => mkdtemp(path.join(tmpdir(), "ewi-"));

describe("runIngest", () => {
  it("受賞作の詳細だけを取り、生データを保存する", async () => {
    const fetcher = new FakeFetcher(pages());
    const raw = new RawStore(await tmp(), EVENT, "2099-01-01");
    let tick = 0;
    const out = await runIngest({
      eventSlug: EVENT,
      fetcher,
      raw,
      now: () => new Date(Date.UTC(2099, 0, 1, 0, 0, tick++)),
    });

    const detailUrls = fetcher.requests.filter((r) => r.format === "markdown").map((r) => r.url);
    expect(detailUrls).toEqual([
      "https://ethglobal.com/showcase/moonbeam-ledger-ab1c2",
      "https://ethglobal.com/showcase/pebble-pay-zz9y8",
    ]);
    expect(out.failed.map((f) => f.id)).toEqual(["zz9y8"]);

    const byId = Object.fromEntries(out.records.map((r) => [r.id, r]));
    expect(byId.ab1c2?.isWinner).toBe(true);
    expect(byId.ab1c2?.isFinalist).toBe(true);
    expect(byId.zz9y8?.isWinner).toBe(true);
    expect(byId.zz9y8?.detail).toBeNull();
    expect(byId.qq111?.isWinner).toBe(false);

    expect(out.report).toMatchObject({
      listPages: 2,
      cards: 4,
      winnerCards: 2,
      finalistCards: 1,
      detailsRequested: 2,
      detailsFetched: 1,
      detailsFailed: 1,
      prizeLines: 4,
      prizeLinesParsed: 3,
      prizeParseRate: 0.75,
      creditsConsumed: 4,
    });

    expect((await raw.readListPages()).map((p) => p.page)).toEqual([1, 2]);
    expect([...(await raw.readDetails()).keys()]).toEqual(["ab1c2"]);

    // 保存した生データだけから同じ結果を組み立て直せる
    const again = reparse(await raw.readListPages(), await raw.readDetails());
    expect(buildRecords(EVENT, again.cards, again.details, "x").map((r) => r.isWinner)).toEqual(
      out.records.map((r) => r.isWinner),
    );
  });

  it("listOnly なら詳細を取らない", async () => {
    const fetcher = new FakeFetcher(pages());
    const out = await runIngest({
      eventSlug: EVENT,
      fetcher,
      raw: new RawStore(await tmp(), EVENT, "2099-01-01"),
      listOnly: true,
    });
    expect(fetcher.requests.some((r) => r.format === "markdown")).toBe(false);
    expect(out.report.detailsFetched).toBe(0);
  });

  it("limitDetails で詳細の件数を絞る", async () => {
    const fetcher = new FakeFetcher(pages());
    await runIngest({
      eventSlug: EVENT,
      fetcher,
      raw: new RawStore(await tmp(), EVENT, "2099-01-01"),
      limitDetails: 1,
    });
    expect(fetcher.requests.filter((r) => r.format === "markdown")).toHaveLength(1);
  });

  it("データセットを書いて読み戻し、集計できる", async () => {
    const out = await runIngest({
      eventSlug: EVENT,
      fetcher: new FakeFetcher(pages()),
      raw: new RawStore(await tmp(), EVENT, "2099-01-01"),
    });
    const dataDir = await tmp();
    await writeDataset(dataDir, EVENT, out.records, out.report);
    const records = await readDataset(dataDir, EVENT);
    expect(records).toEqual(out.records);
    expect(await readReport(dataDir, EVENT)).toEqual(out.report);

    const s = summarize(EVENT, records);
    expect(s).toMatchObject({ submissions: 4, winners: 2, finalists: 1, multiPrizeWinners: 1 });
    expect(s.sponsors).toEqual([{ sponsor: "Sponsor One", prizes: 2, projects: 1 }]);
    const md = summaryToMarkdown(s);
    expect(md).toContain("| Sponsor One | 2 | 1 |");
    // 集計に説明文が混ざらない
    expect(md).not.toContain("made-up app");
  });
});

describe("RawStore", () => {
  it("不正な日付や slug を拒む", async () => {
    const root = await tmp();
    expect(() => new RawStore(root, EVENT, "2099/01/01")).toThrow();
    expect(() => new RawStore(root, "../etc", "2099-01-01")).toThrow();
  });

  it("詳細がまだなければ空の Map を返す", async () => {
    const raw = new RawStore(await tmp(), EVENT, "2099-01-01");
    expect((await raw.readDetails()).size).toBe(0);
  });
});

describe("sponsorId", () => {
  it("スポンサー名を ID に正規化する", () => {
    expect(sponsorId("The Graph")).toBe("the-graph");
    expect(sponsorId("0G Labs")).toBe("0g-labs");
    expect(sponsorId("Café  Network!")).toBe("cafe-network");
    expect(sponsorId("日本")).toMatch(/^sponsor-[0-9a-f]+$/);
  });
});
