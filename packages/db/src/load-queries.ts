import { readQuery } from "./query.js";

// 読み取り専用の Lambda に投入用 SQL が不要なため、共通の読み込み関数と分けて初期化する。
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
