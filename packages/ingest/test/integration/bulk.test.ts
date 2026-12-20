import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "../../src/cli.js";
import { ContextDevFetcher } from "../../src/fetch/fetcher.js";
import { buildListUrl } from "../../src/fetch/listPages.js";
import { runIngest } from "../../src/pipeline/ingest.js";
import { readDataset, readEventDatasets, readReport } from "../../src/storage/output.js";
import { RawStore } from "../../src/storage/rawStore.js";
import { FakeFetcher, fixture } from "../helpers.js";

vi.mock("../../src/config/events.js", () => ({ EVENTS: ["first", "second"] }));
const root = () => mkdtemp(path.join(tmpdir(), "ewi-bulk-"));
const html = fixture("list-page-2.html");
const detail = "https://ethglobal.com/showcase/tidy-dao-rr222";
const md = "## Tidy DAO\n### Project Description\nTest only";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function mockCli(pages: Record<string, string>) {
  vi.stubEnv("CONTEXT_DEV_API_KEY", "fixture");
  const fetcher = new FakeFetcher(pages);
  vi.spyOn(ContextDevFetcher.prototype, "scrape").mockImplementation((req) => fetcher.scrape(req));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  return fetcher.requests;
}

describe("全大会の CLI", () => {
  it("一覧のみ、受賞作のみ、全作品と再開を区別する", async () => {
    const raw = await root();
    const data = await root();
    const args = ["ingest", "--all-events", "--raw", raw, "--out", data];
    const requests = mockCli({
      [buildListUrl("first", 1)]: html,
      [buildListUrl("second", 1)]: html.replace("tidy-dao-rr222", "demo-cc333"),
      [detail]: md,
      "https://ethglobal.com/showcase/demo-cc333": "## Demo",
    });
    expect(await main([...args, "--list-only"])).toBe(0);
    expect(await main(args)).toBe(0);
    expect(requests.map((r) => r.format)).toEqual(Array(4).fill("html"));
    expect(await main([...args, "--all-projects"])).toBe(0);
    expect(requests.slice(4).map((r) => r.format)).toEqual([
      "html",
      "markdown",
      "html",
      "markdown",
    ]);
    expect((await readDataset(data, "first"))[0]).toMatchObject({
      isWinner: false,
      detail: { description: "Test only" },
    });
    expect(await readReport(data, "second")).toMatchObject({ detailsRequested: 1, winnerCards: 0 });
    expect(await main([...args, "--all-projects", "--resume"])).toBe(0);
    expect(requests).toHaveLength(8);
    const datasets = await readEventDatasets(data, ["first", "second"]);
    expect(datasets.map((d) => d.records[0]?.id)).toEqual(["rr222", "cc333"]);
    await expect(readEventDatasets(data, ["first", "missing"])).rejects.toThrow(
      "missing/projects.json",
    );
    await expect(readEventDatasets(data, ["first", "first"])).rejects.toThrow(/重複/);
    expect((await readDataset(data, "first"))[0]?.detail?.description).toBe("Test only");
  });

  it("重複したページは保存せず、次の大会を取得して未完了を返す", async () => {
    const raw = await root();
    const data = await root();
    const requests = mockCli({
      [buildListUrl("first", 1)]: fixture("list-page-1.html"),
      [buildListUrl("first", 2)]: fixture("list-page-1.html"),
      [buildListUrl("second", 1)]: html,
    });
    expect(await main(["ingest", "--all-events", "--list-only", "--raw", raw, "--out", data])).toBe(
      3,
    );
    expect(requests[2]?.fresh).toBe(true);
    expect(await (await RawStore.latest(raw, "first", "2099-01-01")).readPage(2)).toBeUndefined();
    expect(await readReport(data, "second")).toMatchObject({ cards: 1, detailsRequested: 0 });
  });

  it.each([
    ["ingest", "--event", "demo", "--all-events"],
    ["ingest", "--list-only", "--all-projects"],
    ["load", "--event", "first", "--all-events"],
    ["load", "--all-events", "--all-projects"],
    ["summary", "--all-events"],
  ])("不正な組み合わせは通信前に拒否する %s", async (...args) => {
    await expect(main(args)).rejects.toThrow(/併用|専用/);
  });
});

it("過去の日付の重複ページを修復し、保存済みの詳細を再利用して失敗分だけ再開する", async () => {
  const dir = await root();
  const raw = new RawStore(dir, "first", "2098-12-31");
  await raw.saveListPage(1, fixture("list-page-1.html"));
  await raw.saveListPage(2, fixture("list-page-1.html"));
  await raw.saveDetail("ab1c2", fixture("detail-winner.md"));
  const fetcher = new FakeFetcher({
    [buildListUrl("first", 2)]: html,
    [detail]: md,
    "https://ethglobal.com/showcase/quiet-garden-qq111": "## Quiet",
  });
  const opts = {
    eventSlug: "first",
    raw: await RawStore.latest(dir, "first", "2099-01-01"),
    resume: true,
    allProjects: true,
  };
  const out = await runIngest({ ...opts, fetcher });
  expect(fetcher.requests[0]).toMatchObject({ fresh: true, url: buildListUrl("first", 2) });
  expect(out.report).toMatchObject({
    cards: 4,
    detailsRequested: 3,
    detailsFetched: 3,
    detailsFailed: 1,
    creditsConsumed: 4,
  });
  const url = "https://ethglobal.com/showcase/pebble-pay-zz9y8";
  const retry = new FakeFetcher({ [url]: "## Pebble" });
  const resumed = await runIngest({ ...opts, fetcher: retry });
  expect(retry.requests.map((r) => r.url)).toEqual([url]);
  expect(resumed.report).toMatchObject({
    detailsRequested: 1,
    detailsFetched: 4,
    detailsFailed: 0,
    creditsConsumed: 1,
  });
});
