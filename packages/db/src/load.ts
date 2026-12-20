import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ProjectRecord } from "@ewi/shared";
import pg from "pg";
import { eventDates } from "./event-dates.js";
import { sql } from "./load-queries.js";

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
  return loadEvents(client, [{ eventSlug, eventName, records }]);
}

export interface EventDataset {
  eventSlug: string;
  eventName: string | null;
  records: ProjectRecord[];
}

/** 全大会を同じ接続・同じトランザクションで投入する。 */
export async function loadEvents(
  client: pg.ClientBase,
  events: EventDataset[],
  onProgress?: (slug: string, index: number) => void,
): Promise<LoadResult> {
  const sponsors = new Set<string>();
  let projects = 0;
  let prizes = 0;
  await client.query(sql.begin);
  try {
    for (const [index, event] of events.entries()) {
      onProgress?.(event.eventSlug, index);
      prizes += await writeEvent(client, event, sponsors);
      projects += event.records.length;
    }
    await client.query(sql.commit);
  } catch (err) {
    await client.query(sql.rollback);
    throw err;
  }
  return { projects, prizes, sponsors: sponsors.size };
}

async function writeEvent(
  client: pg.ClientBase,
  { eventSlug, eventName, records }: EventDataset,
  sponsors: Set<string>,
): Promise<number> {
  let prizes = 0;
  await client.query(sql.upsertEvent, [eventSlug, eventName, eventDates.get(eventSlug) ?? null]);

  for (const r of records) {
    const project = await client.query(sql.upsertProject, [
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
    ]);

    if (project.rowCount === 0) {
      throw new Error(`作品 ID ${r.id} は別の大会に登録されています`);
    }
    if (!r.detail) continue;
    // 詳細を取り直した作品は、賞を入れ替える
    await client.query(sql.deleteProjectPrizes, [r.id]);
    for (const p of r.detail.prizes) {
      const sid = sponsorId(p.sponsor);
      if (!sponsors.has(sid)) {
        sponsors.add(sid);
        await client.query(sql.upsertSponsor, [sid, p.sponsor]);
      }
      const inserted = await client.query(sql.insertProjectPrize, [
        r.id,
        sid,
        p.prizeName,
        p.placement,
        p.isFinalist,
        p.raw,
      ]);
      prizes += inserted.rowCount ?? 0;
    }
  }
  return prizes;
}

export function connect(databaseUrl: string): pg.Client {
  return new pg.Client({ connectionString: databaseUrl });
}
