import type { Prize, ProjectRecord } from "@ewi/shared";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEvent, migrate, sponsorId } from "../src/load.js";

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
    await client.query(
      "drop table if exists project_tags, project_prizes, sponsors, projects, events cascade",
    );
    await migrate(client);
  });
  afterAll(() => client.end());

  it("入れ直しても重複しない", async () => {
    const first = await loadEvent(client, "testville2099", "ETHGlobal Testville 2099", records());
    expect(first).toEqual({ projects: 3, prizes: 3, sponsors: 2 });
    await loadEvent(client, "testville2099", null, records());

    const count = async (t: string) =>
      Number((await client.query(`select count(*) from ${t}`)).rows[0].count);
    expect(await count("projects")).toBe(3);
    expect(await count("project_prizes")).toBe(3);
    expect(await count("sponsors")).toBe(2);

    const ev = await client.query("select name from events where slug = 'testville2099'");
    expect(ev.rows[0].name).toBe("ETHGlobal Testville 2099");

    const top = await client.query(
      `select s.name, count(*)::int as n from project_prizes p join sponsors s on s.id = p.sponsor_id
       where not p.is_finalist group by s.name`,
    );
    expect(top.rows).toEqual([{ name: "Sponsor One", n: 2 }]);
  });
});
