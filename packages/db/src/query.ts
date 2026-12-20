import { readFileSync } from "node:fs";

/** 実行ディレクトリに依存せず、モジュール初期化時に各 SQL を一度だけ読む。 */
export function readQuery(file: string): string {
  return readFileSync(new URL(`../query/${file}.sql`, import.meta.url), "utf8");
}
