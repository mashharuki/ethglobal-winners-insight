import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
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
