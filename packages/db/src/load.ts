import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ProjectRecord } from "@ewi/shared";
import pg from "pg";

/** スポンサー名を ID にする。"The Graph" → "the-graph"、"0G" → "0g" */
export function sponsorId(name: string): string {
  const id = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return id || `sponsor-${Buffer.from(name).toString("hex").slice(0, 12)}`;
}

/** このパッケージの migrations/ の絶対パス */
export const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../migrations",
);

/** migrations/ の SQL をファイル名順に流す。各 SQL は何度流しても壊れない形で書く。 */
export async function migrate(
  client: pg.ClientBase,
  dir: string = migrationsDir,
): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    await client.query(await readFile(path.join(dir, f), "utf8"));
  }
  return files;
}

export interface LoadResult {
  projects: number;
  prizes: number;
  sponsors: number;
}

/**
 * 1 大会分のレコードを入れる。同じ大会を入れ直しても重複しない（upsert）。
 * 1 トランザクションで行い、途中で失敗したら何も入らない。
 */
export async function loadEvent(
  client: pg.ClientBase,
  eventSlug: string,
  eventName: string | null,
  records: ProjectRecord[],
): Promise<LoadResult> {
  const sponsors = new Map<string, string>();
  let prizes = 0;

  await client.query("begin");
  try {
    await client.query(
      `insert into events (slug, name) values ($1, $2)
       on conflict (slug) do update set name = coalesce(excluded.name, events.name)`,
      [eventSlug, eventName],
    );

    for (const r of records) {
      await client.query(
        `insert into projects (id, slug, event_slug, title, tagline, description, how_its_made,
                               url, is_winner, is_finalist, prize_org_ids, scraped_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         on conflict (id) do update set
           slug = excluded.slug, event_slug = excluded.event_slug, title = excluded.title,
           tagline = excluded.tagline,
           description = coalesce(excluded.description, projects.description),
           how_its_made = coalesce(excluded.how_its_made, projects.how_its_made),
           url = excluded.url, is_winner = excluded.is_winner, is_finalist = excluded.is_finalist,
           prize_org_ids = excluded.prize_org_ids, scraped_at = excluded.scraped_at`,
        [
          r.id,
          r.slug,
          eventSlug,
          r.title,
          r.tagline,
          r.detail?.description ?? null,
          r.detail?.howItsMade ?? null,
          r.url,
          r.isWinner,
          r.isFinalist,
          r.prizeOrgIds,
          r.scrapedAt,
        ],
      );

      if (!r.detail) continue;
      // 詳細を取り直した作品は、賞を入れ替える
      await client.query("delete from project_prizes where project_id = $1", [r.id]);
      for (const p of r.detail.prizes) {
        const sid = sponsorId(p.sponsor);
        if (!sponsors.has(sid)) {
          sponsors.set(sid, p.sponsor);
          await client.query(
            `insert into sponsors (id, name) values ($1, $2)
             on conflict (id) do update set name = excluded.name`,
            [sid, p.sponsor],
          );
        }
        await client.query(
          `insert into project_prizes (project_id, sponsor_id, prize_name, placement, is_finalist, raw)
           values ($1,$2,$3,$4,$5,$6)
           on conflict (project_id, raw) do nothing`,
          [r.id, sid, p.prizeName, p.placement, p.isFinalist, p.raw],
        );
        prizes++;
      }
    }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
  return { projects: records.length, prizes, sponsors: sponsors.size };
}

export function connect(databaseUrl: string): pg.Client {
  return new pg.Client({ connectionString: databaseUrl });
}
