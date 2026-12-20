import { fileURLToPath } from "node:url";
import { EVENTS } from "../config/events.js";
import { readDataset, readReport, writeDataset } from "./output.js";

const data = fileURLToPath(new URL("../../../../data/", import.meta.url));
for (const slug of EVENTS) {
  const records = await readDataset(data, slug);
  const report = await readReport(data, slug);
  if (
    report.eventSlug !== slug ||
    report.cards !== records.length ||
    records.some((r) => r.eventSlug !== slug)
  ) {
    throw new Error(`${slug}: 作品データとレポートが一致しません`);
  }

  // 公開版も既存の load / summary で読める形式にする。
  for (const record of records) {
    if (record.detail) {
      record.detail.description = null;
      record.detail.howItsMade = null;
    }
  }
  report.creditsRemaining = null;
  await writeDataset(`${data}public`, slug, records, report);
}
console.log(`${EVENTS.length} 大会を data/public/ に出力しました`);
