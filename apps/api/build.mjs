import { copyFileSync, mkdirSync } from "node:fs";
import { build } from "esbuild";

// readQuery はモジュールの一つ上の query ディレクトリを参照する。
mkdirSync("dist/query", { recursive: true });
copyFileSync("../../packages/db/query/event-summary.sql", "dist/query/event-summary.sql");
await build({
  entryPoints: ["src/handler.ts"],
  outfile: "dist/src/index.mjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  minify: true,
  // ESM の配布ファイル内で CommonJS の依存ライブラリが require を呼べるようにする。
  banner: {
    js: 'import {createRequire} from "node:module";const require=createRequire(import.meta.url);',
  },
});
