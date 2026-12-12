import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * 取得した生データ（HTML・Markdown）を raw/<日付>/<大会>/ に保存する。
 * raw/ は .gitignore 済みで、公開リポジトリには入れない。
 */
export class RawStore {
  readonly dir: string;

  constructor(rootDir: string, eventSlug: string, runDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(runDate)) {
      throw new Error(`runDate は YYYY-MM-DD で指定してください: ${runDate}`);
    }
    if (!/^[a-z0-9-]+$/.test(eventSlug)) {
      throw new Error(`大会 slug が不正です: ${eventSlug}`);
    }
    this.dir = path.join(rootDir, runDate, eventSlug);
  }

  private async write(sub: string, name: string, content: string): Promise<void> {
    const dir = path.join(this.dir, sub);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), content, "utf8");
  }

  saveListPage(page: number, html: string): Promise<void> {
    return this.write("list", `page-${String(page).padStart(3, "0")}.html`, html);
  }

  saveDetail(projectId: string, markdown: string): Promise<void> {
    return this.write("detail", `${projectId}.md`, markdown);
  }

  async readListPages(): Promise<{ page: number; html: string }[]> {
    const dir = path.join(this.dir, "list");
    const files = (await readdir(dir)).filter((f) => /^page-\d+\.html$/.test(f)).sort();
    return Promise.all(
      files.map(async (f) => ({
        page: Number(/\d+/.exec(f)?.[0]),
        html: await readFile(path.join(dir, f), "utf8"),
      })),
    );
  }

  async readDetails(): Promise<Map<string, string>> {
    const dir = path.join(this.dir, "detail");
    const out = new Map<string, string>();
    let files: string[] = [];
    try {
      files = await readdir(dir);
    } catch {
      return out;
    }
    for (const f of files.filter((f) => f.endsWith(".md"))) {
      out.set(f.replace(/\.md$/, ""), await readFile(path.join(dir, f), "utf8"));
    }
    return out;
  }
}
