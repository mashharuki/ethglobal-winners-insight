import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const javaHome = process.env.JAVA_HOME || "/opt/homebrew/opt/openjdk@17";
if (existsSync(join(javaHome, "bin", "java"))) {
  process.env.PATH = `${javaHome}/bin${delimiter}${process.env.PATH}`;
}

const out = mkdtempSync(join(tmpdir(), "ewi-openapi-"));
try {
  execFileSync(
    "openapi-generator-cli",
    [
      "generate",
      "-i",
      "openapi.json",
      "-g",
      "typescript-axios",
      "--global-property",
      "models,modelDocs=false,modelTests=false",
      "--additional-properties",
      "withSeparateModelsAndApi=true,modelPackage=models,apiPackage=api,importFileExtension=.js",
      "-o",
      out,
    ],
    { stdio: "inherit" },
  );
  const dir = join(out, "models");
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".ts") && name !== "index.ts")
    // 拡張子を除いたモデル名で並べ、Sponsor を SponsorRow より前に出力する。
    .sort((a, b) => (a.slice(0, -3) < b.slice(0, -3) ? -1 : 1));
  if (!files.length) throw new Error("生成されたモデルがありません");
  mkdirSync("generated", { recursive: true });
  for (const file of readdirSync("generated")) {
    if (file.endsWith(".ts") && !files.includes(file)) rmSync(join("generated", file));
  }
  const exports = [];
  for (const file of files) {
    const source = readFileSync(join(dir, file), "utf8")
      .replace(/[ \t]+$/gm, "")
      .trimEnd();
    writeFileSync(join("generated", file), `${source}\n`);
    exports.push(`export type * from "./generated/${file.replace(/\.ts$/, ".js")}";`);
  }
  writeFileSync(
    "index.ts",
    `// OpenAPI Generator で自動生成。直接編集しないでください。\n${exports.join("\n")}\n`,
  );
} finally {
  rmSync(out, { recursive: true, force: true });
}
