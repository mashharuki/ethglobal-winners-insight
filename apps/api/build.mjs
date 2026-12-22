import { copyFileSync, cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { build } from "esbuild";

// 4つの Lambda を個別にビルドする。読み取り SQL は API と分析ツールに、公開データと移行 SQL は投入関数にだけ同梱する。
for (const [name, entry] of [
  ["api", "handler"],
  ["import", "import"],
  ["tools", "chat/tools"],
  ["agent", "chat/agent"],
]) {
  const out = `dist/${name}`;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(`${out}/query`, { recursive: true });
  if (name === "api" || name === "tools") {
    cpSync("../../packages/db/query/api", `${out}/query/api`, { recursive: true });
  } else if (name === "import") {
    cpSync("../../packages/db/migrations", `${out}/migrations`, { recursive: true });
    cpSync("../../packages/db/query/setup", `${out}/query/setup`, { recursive: true });
    for (const file of readdirSync("../../packages/db/query").filter((f) => f.endsWith(".sql"))) {
      copyFileSync(`../../packages/db/query/${file}`, `${out}/query/${file}`);
    }
    mkdirSync(`${out}/data`);
    for (const event of readdirSync("../../data/public", { withFileTypes: true }).filter((item) =>
      item.isDirectory(),
    )) {
      copyFileSync(
        `../../data/public/${event.name}/projects.json`,
        `${out}/data/${event.name}.json`,
      );
    }
  }
  // readQuery はモジュールの一つ上の query ディレクトリを参照する。
  await build({
    entryPoints: [`src/${entry}.ts`],
    outfile: `${out}/src/index.mjs`,
    bundle: true,
    platform: "node",
    target: "node26",
    format: "esm",
    minify: true,
    // ESM 内で CommonJS の依存ライブラリから require を使えるようにする。
    banner: {
      js: 'import {createRequire} from "node:module";const require=createRequire(import.meta.url);',
    },
  });
}
