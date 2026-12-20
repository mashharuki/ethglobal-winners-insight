import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { EventDataset } from "@ewi/db";
import {
  type IngestReport,
  IngestReportSchema,
  type ProjectRecord,
  ProjectRecordSchema,
} from "@ewi/shared";
import { z } from "zod";

/**
 * 解析済みのデータを data/<大会>/ に書く。説明文の全文を含むので data/ も git 管理外。
 */
export async function writeDataset(
  dataDir: string,
  eventSlug: string,
  records: ProjectRecord[],
  report: IngestReport,
): Promise<string> {
  const dir = path.join(dataDir, eventSlug);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "projects.json"), `${JSON.stringify(records, null, 2)}\n`);
  await writeFile(path.join(dir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  return dir;
}

export async function readDataset(dataDir: string, eventSlug: string): Promise<ProjectRecord[]> {
  const file = path.join(dataDir, eventSlug, "projects.json");
  const json = JSON.parse(await readFile(file, "utf8"));
  return z.array(ProjectRecordSchema).parse(json);
}

export async function readReport(dataDir: string, eventSlug: string): Promise<IngestReport> {
  const file = path.join(dataDir, eventSlug, "report.json");
  return IngestReportSchema.parse(JSON.parse(await readFile(file, "utf8")));
}

/** DB 接続前に対象の全ファイルを検証する。作業用の出力ディレクトリは走査しない。 */
export async function readEventDatasets(
  dataDir: string,
  slugs: readonly string[],
): Promise<EventDataset[]> {
  const datasets: EventDataset[] = [];
  const ids = new Set<string>();
  for (const eventSlug of slugs) {
    if (!/^[a-z0-9-]+$/.test(eventSlug)) throw new Error(`大会 slug が不正です: ${eventSlug}`);
    const records = await readDataset(dataDir, eventSlug).catch((err: unknown) => {
      const reason =
        err instanceof SyntaxError
          ? "JSON の構文エラー"
          : err instanceof z.ZodError
            ? "スキーマ不一致"
            : (err as NodeJS.ErrnoException).code;
      throw new Error(`${eventSlug}/projects.json の読み込みに失敗しました（${reason}）`, {
        cause: err,
      });
    });
    if (!records.length) throw new Error(`${eventSlug}: 作品がありません`);
    for (const r of records) {
      if (r.eventSlug !== eventSlug)
        throw new Error(`${eventSlug}: 作品 ${r.id} の大会が一致しません`);
      if (ids.has(r.id)) throw new Error(`${eventSlug}: 作品 ID が重複しています: ${r.id}`);
      ids.add(r.id);
    }
    const eventName = records.find((r) => r.detail?.eventName)?.detail?.eventName ?? null;
    datasets.push({ eventSlug, eventName, records });
  }
  return datasets;
}
