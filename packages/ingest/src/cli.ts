import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readConfig } from "./config.js";
import { connect, loadEvent, migrate } from "./db.js";
import { fetchDetailsBatch } from "./details.js";
import { ContextDevFetcher } from "./fetcher.js";
import { runIngest } from "./ingest.js";
import { readDataset, writeDataset } from "./output.js";
import { buildRecords, buildReport, isWinnerCard, reparse } from "./pipeline.js";
import { RawStore } from "./rawStore.js";
import { summarize, summaryToMarkdown } from "./summary.js";
import { Throttle } from "./throttle.js";

/** 既定の対象大会。受賞の印が一覧に出ている直近の大会（2026-12 時点）。 */
const DEFAULT_EVENT = "lisbon2026";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const USAGE = `使い方: pnpm ingest <command> [options]

commands:
  ingest    一覧と受賞作の詳細を取り、raw/ と data/ に保存する
  reparse   raw/ に保存済みの生データから data/ を作り直す（通信しない）
  load      data/ の内容を Postgres（DATABASE_URL）に入れる
  summary   data/ から集計（スポンサー別の受賞数など）を Markdown で出す

options:
  --event <slug>          大会 slug（既定: ${DEFAULT_EVENT}）
  --date <YYYY-MM-DD>     reparse で使う raw/ の日付（既定: 今日）
  --detail-mode <mode>    sequential（既定・2.2 秒間隔）| batch
  --max-pages <n>         一覧を最大何ページまで取るか
  --limit-details <n>     詳細を取る件数の上限（試し取り用）
  --list-only             一覧だけ取る
  --raw <dir>             生データの保存先（既定: raw）
  --out <dir>             解析結果の保存先（既定: data）
`;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function positiveInt(name: string, v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1)
    throw new Error(`--${name} は 1 以上の整数で指定してください: ${v}`);
  return n;
}

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      event: { type: "string", default: DEFAULT_EVENT },
      date: { type: "string" },
      "detail-mode": { type: "string", default: "sequential" },
      "max-pages": { type: "string" },
      "limit-details": { type: "string" },
      "list-only": { type: "boolean", default: false },
      raw: { type: "string", default: "raw" },
      out: { type: "string", default: "data" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const command = positionals[0];
  if (values.help || !command) {
    console.log(USAGE);
    return command || values.help ? 0 : 1;
  }

  // リポジトリ直下の .env があれば読む（キーはここにだけ置く）
  const envFile = path.join(ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const config = readConfig();
  const eventSlug = values.event;
  const rawRoot = path.resolve(ROOT, values.raw);
  const dataDir = path.resolve(ROOT, values.out);

  switch (command) {
    case "ingest": {
      if (!config.apiKey) {
        console.error(
          "CONTEXT_DEV_API_KEY が設定されていません。.env.example を .env にコピーしてキーを入れてください。",
        );
        return 2;
      }
      const mode = values["detail-mode"];
      if (mode !== "sequential" && mode !== "batch") {
        throw new Error(`--detail-mode は sequential か batch です: ${mode}`);
      }
      const apiKey = config.apiKey;
      const raw = new RawStore(rawRoot, eventSlug, today());
      const fetcher = new ContextDevFetcher(apiKey, new Throttle(config.requestIntervalMs));
      console.log(`対象: ${eventSlug}（間隔 ${config.requestIntervalMs}ms、詳細 ${mode}）`);
      const out = await runIngest({
        eventSlug,
        fetcher,
        raw,
        maxPages: positiveInt("max-pages", values["max-pages"]),
        limitDetails: positiveInt("limit-details", values["limit-details"]),
        listOnly: values["list-only"],
        fetchDetails:
          mode === "batch"
            ? (cards) =>
                fetchDetailsBatch(apiKey, cards, {
                  onDetail: (id, md) => raw.saveDetail(id, md),
                  onProgress: (done, total) => console.log(`詳細 ${done}/${total}`),
                })
            : undefined,
        log: (m) => console.log(m),
      });
      const dir = await writeDataset(dataDir, eventSlug, out.records, out.report);
      for (const f of out.failed) console.warn(`詳細の取得に失敗: ${f.url}（${f.error}）`);
      console.log(JSON.stringify(out.report, null, 2));
      console.log(`保存先: ${path.relative(ROOT, raw.dir)} / ${path.relative(ROOT, dir)}`);
      return out.failed.length > 0 ? 3 : 0;
    }

    case "reparse": {
      const raw = new RawStore(rawRoot, eventSlug, values.date ?? today());
      const listPages = await raw.readListPages();
      const { cards, details } = reparse(listPages, await raw.readDetails());
      const at = new Date().toISOString();
      const records = buildRecords(eventSlug, cards, details, at);
      const winners = cards.filter(isWinnerCard);
      const report = buildReport({
        eventSlug,
        startedAt: at,
        finishedAt: at,
        listPages: [],
        cards,
        winners,
        details,
        detailFetch: null,
      });
      report.listPages = listPages.length;
      report.detailsFetched = details.size;
      await writeDataset(dataDir, eventSlug, records, report);
      console.log(JSON.stringify(report, null, 2));
      return 0;
    }

    case "load": {
      if (!config.databaseUrl) {
        console.error("DATABASE_URL が設定されていません。");
        return 2;
      }
      const records = await readDataset(dataDir, eventSlug);
      const eventName = records.find((r) => r.detail?.eventName)?.detail?.eventName ?? null;
      const client = connect(config.databaseUrl);
      await client.connect();
      try {
        await migrate(client, path.join(ROOT, "db/migrations"));
        const res = await loadEvent(client, eventSlug, eventName, records);
        console.log(
          `投入: 作品 ${res.projects} 件、賞 ${res.prizes} 件、スポンサー ${res.sponsors} 社`,
        );
      } finally {
        await client.end();
      }
      return 0;
    }

    case "summary": {
      const records = await readDataset(dataDir, eventSlug);
      console.log(summaryToMarkdown(summarize(eventSlug, records)));
      return 0;
    }

    default:
      console.error(`不明なコマンド: ${command}\n\n${USAGE}`);
      return 1;
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
