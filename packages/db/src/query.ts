import { readFileSync } from "node:fs";

/** 実行ディレクトリに依存せず、モジュール初期化時に各 SQL を一度だけ読む。 */
export function readQuery(file: string): string {
  return readFileSync(new URL(`../query/${file}.sql`, import.meta.url), "utf8");
}

export const sql = {
  begin: readQuery("begin"),
  commit: readQuery("commit"),
  rollback: readQuery("rollback"),
  upsertEvent: readQuery("upsert-event"),
  upsertProject: readQuery("upsert-project"),
  deleteProjectPrizes: readQuery("delete-project-prizes"),
  upsertSponsor: readQuery("upsert-sponsor"),
  insertProjectPrize: readQuery("insert-project-prize"),
};
