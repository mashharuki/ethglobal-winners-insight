import type { Prize, ProjectRecord } from "@ewi/shared";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEvent, loadEvents, migrate, sponsorId } from "../src/load.js";
import { readQuery } from "../src/query.js";

const reset = readQuery("test/reset");
const countRecords = readQuery("test/count-records");
const eventName = readQuery("test/event-name");
const sponsorCounts = readQuery("test/sponsor-counts");

// テスト用の架空の作品
const prize = (sponsor: string, prizeName: string, placement: string | null): Prize => ({
  sponsor,
  prizeName,
  placement,
  isFinalist: sponsor === "ETHGlobal",
  raw: `${sponsor} - ${prizeName}${placement ? ` ${placement}` : ""}`,
});

const record = (id: string, prizes: Prize[] | null): ProjectRecord => ({
  id,
  slug: `project-${id}`,
  url: `https://ethglobal.com/showcase/project-${id}-${id}`,
  eventSlug: "testville2099",
  title: `Project ${id}`,
  tagline: null,
  isWinner: (prizes?.length ?? 0) > 0,
  isFinalist: prizes?.some((p) => p.isFinalist) ?? false,
  prizeOrgIds: [],
  detail:
    prizes === null
      ? null
      : {
          title: `Project ${id}`,
          eventName: "ETHGlobal Testville 2099",
          eventSlug: "testville2099",
          prizes,
          unparsedPrizeLines: [],
          description: "made up",
          howItsMade: null,
        },
  scrapedAt: "2099-01-01T00:00:00.000Z",
});

const records = () => [
  record("ab1c2", [
    prize("Sponsor One", "Best Use of Widgets", "1st place"),
    prize("Sponsor One", "Most Creative Widget", "3rd place"),
    prize("ETHGlobal", "ETHGlobal Testville 2099 Finalist", null),
  ]),
  record("zz9y8", null),
  record("qq111", []),
];

describe("sponsorId", () => {
  it("スポンサー名を ID に正規化する", () => {
    expect(sponsorId("The Graph")).toBe("the-graph");
    expect(sponsorId("0G Labs")).toBe("0g-labs");
    expect(sponsorId("Café  Network!")).toBe("cafe-network");
    expect(sponsorId("日本")).toMatch(/^sponsor-[0-9a-f]+$/);
  });
});

// 使い捨ての Postgres を DATABASE_URL_TEST で渡したときだけ動く（中のテーブルを作り直す）
const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)("loadEvent（Postgres）", () => {
  const client = new pg.Client({ connectionString: url });

  beforeAll(async () => {
    await client.connect();
    await client.query(reset);
    await migrate(client);
  });
  afterAll(() => client.end());

  it("入れ直しても重複しない", async () => {
    const first = await loadEvent(client, "testville2099", "ETHGlobal Testville 2099", records());
    expect(first).toEqual({ projects: 3, prizes: 3, sponsors: 2 });
    await loadEvent(client, "testville2099", null, records());

    const counts = await client.query(countRecords);
    expect(counts.rows).toEqual([{ projects: 3, prizes: 3, sponsors: 2 }]);

    const ev = await client.query(eventName, ["testville2099"]);
    expect(ev.rows[0].name).toBe("ETHGlobal Testville 2099");

    const top = await client.query(sponsorCounts);
    expect(top.rows).toEqual([{ name: "Sponsor One", n: 2 }]);
  });

  it("作品の投入で失敗したら大会の登録もロールバックする", async () => {
    const invalid = { ...record("bad01", []), scrapedAt: "invalid" };
    await expect(loadEvent(client, "rollback2099", null, [invalid])).rejects.toMatchObject({
      code: "22007",
    });
    const ev = await client.query(eventName, ["rollback2099"]);
    expect(ev.rows).toEqual([]);
  });

  it("複数大会を再投入しても同じスポンサーは1社として数える", async () => {
    const events = ["alpha", "beta"].map((eventSlug, i) => ({
      eventSlug,
      eventName: null,
      records: [{ ...record(`dup0${i}`, [prize("Shared Lab", "Best Demo", null)]), eventSlug }],
    }));
    for (let n = 0; n < 2; n++) {
      expect(await loadEvents(client, events)).toEqual({ projects: 2, prizes: 2, sponsors: 1 });
    }
  });

  it("後続大会の作品 ID が別大会と衝突したら先行大会も取り消す", async () => {
    const input = ["earlier", "later"].map((eventSlug) => ({
      eventSlug,
      eventName: null,
      records: [{ ...record("same1", null), eventSlug }],
    }));
    await expect(loadEvents(client, input)).rejects.toThrow(/別の大会/);
    for (const event of input) {
      expect((await client.query(eventName, [event.eventSlug])).rows).toEqual([]);
    }
  });
});
