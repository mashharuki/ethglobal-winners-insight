import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEvent, migrate } from "../src/db.js";
import { parseListHtml } from "../src/listPages.js";
import { parseDetailMarkdown } from "../src/parseDetail.js";
import { buildRecords } from "../src/pipeline.js";
import { fixture } from "./helpers.js";

// 使い捨ての Postgres を DATABASE_URL_TEST で渡したときだけ動く（中のテーブルを作り直す）
const url = process.env.DATABASE_URL_TEST;
const migrations = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../db/migrations",
);

describe.skipIf(!url)("loadEvent（Postgres）", () => {
  const client = new pg.Client({ connectionString: url });

  beforeAll(async () => {
    await client.connect();
    await client.query(
      "drop table if exists project_tags, project_prizes, sponsors, projects, events cascade",
    );
    await migrate(client, migrations);
  });
  afterAll(() => client.end());

  const records = () => {
    const cards = parseListHtml(fixture("list-page-1.html"), 1).cards;
    const details = new Map([["ab1c2", parseDetailMarkdown(fixture("detail-winner.md"))]]);
    return buildRecords("testville2099", cards, details, "2099-01-01T00:00:00.000Z");
  };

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
