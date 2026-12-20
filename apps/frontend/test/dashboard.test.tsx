import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { dashboard } from "../src/api/dashboard";
import { Scores } from "../src/components/dashboard/Events";
import { Sponsors } from "../src/components/dashboard/Sponsors";
import { currentPage } from "../src/utils/navigation";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
afterEach(() => vi.unstubAllGlobals());
it("既存チャットに直接移動でき、未知のハッシュはトップに戻す", () => {
  expect(currentPage("#chat")).toBe("chat");
  expect(currentPage("#unknown")).toBe("overview");
});
it("未反映の大会は受賞率0%とせず、提出数を表示する", () => {
  const row = {
    name: "Test",
    eventSlug: "test",
    startedOn: null,
    submissions: 123,
    winners: 0,
    finalists: 0,
  };
  const html = renderToStaticMarkup(
    <Scores rows={[row, { ...row, eventSlug: "two", winners: 41 }]} full={false} />,
  );
  expect(html).toContain("123");
  expect(html).not.toContain("0.0%");
  expect(html).toContain("33.3%");
});
it("複数受賞を含む賞の数ではなく作品数でスポンサーを並べる", () => {
  const rows = [
    { id: "one", name: "FirstCo", prizes: 22, projects: 3, events: 1 },
    { id: "two", name: "SecondCo", prizes: 10, projects: 10, events: 2 },
  ];
  const html = renderToStaticMarkup(<Sponsors rows={rows} full={false} />);
  expect(html.indexOf("SecondCo")).toBeLessThan(html.indexOf("FirstCo"));
});
it("取得失敗時に保存版とAPIの数値を混ぜない", async () => {
  const saved = { summary: { events: 72 }, events: [], trends: [], sponsors: [] };
  vi.stubGlobal("fetch", async (path: string) =>
    path.endsWith("trends")
      ? new Response(null, { status: 503 })
      : Response.json(path.endsWith("dashboard.json") ? saved : { events: 1 }),
  );
  expect(await dashboard(new AbortController().signal)).toEqual({ data: saved, snapshot: true });
});

import { projectFilters } from "../src/utils/projectFilters";

it("詳細画面とクエリ付き検索でも選択中のメニューを保つ", () => {
  expect(currentPage("#hackathons/tokyo")).toBe("hackathons");
  expect(currentPage("#projects?tag=ai")).toBe("projects");
  expect(currentPage("#partners/ens?offset=12")).toBe("partners");
  expect(currentPage("#insights")).toBe("insights");
});
it("空条件を除き、未受賞・ファイナリスト・技術タグをAPIの条件に変換する", () => {
  const form = new FormData();
  form.set("q", " ");
  form.set("tag", "C++");
  form.set("award", "false");
  expect(projectFilters(form).toString()).toBe("tag=C%2B%2B&isWinner=false");
  form.set("award", "finalist");
  expect(projectFilters(form).toString()).toBe("tag=C%2B%2B&isFinalist=true");
});
