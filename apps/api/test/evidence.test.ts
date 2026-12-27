import { afterEach, expect, it, vi } from "vitest";
import { requestEvidence } from "../src/chat/request.js";
import { ask } from "../src/chat/service.js";
import { queries, rows } from "../src/db/queries.js";

vi.mock("../src/db/queries.js", () => ({ queries: { periodRates: vi.fn() }, rows: vi.fn() }));
afterEach(() => vi.resetAllMocks());

function seed(title = "NFT toolkit", hours = 1, submissions = 10, previous = 1) {
  const checked = new Date(Date.now() - hours * 3600000);
  const point = (label: string, winners: number) => ({ label, submissions, winners });
  vi.mocked(queries.periodRates).mockResolvedValue({
    current: [point("全体", 3), point("nft", 2)],
    previous: [point("全体", 3), point("nft", previous)],
  });
  vi.mocked(rows).mockResolvedValue([
    {
      publisher: "ef",
      checked,
      ok: true,
      published: "2026-01-01",
      title,
      summary: "Example release",
      url: "https://blog.ethereum.org/2026/01/01/example",
    },
    { publisher: "base", checked, ok: true, title: null },
  ]);
}
const progress = () => ({ signal: new AbortController().signal, emit: vi.fn() });

it.each([
  ["NFT news", 49, 10, 1],
  ["chain", 1, 10, 1],
  ["NFT sunset", 1, 10, 1],
  ["NFT news", 1, 4, 1],
  ["NFT news", 1, 10, 3],
] as const)(
  "古い根拠・無関係な見出し・少数例・矛盾では保留する %s %s %s %s",
  async (title, hours, n, last) => {
    seed(title, hours, n, last);
    const analyst = vi.fn(),
      stream = progress();
    const result = await ask(
      "じゃあ次は？",
      ["Q NFTの受賞実績は？\nA 過去に多数"],
      analyst,
      stream,
    );
    expect(queries.periodRates).toHaveBeenCalledWith(["NFT"]);
    expect(result.answer).toContain("保留");
    expect(result.charts).toHaveLength(2);
    expect(analyst).not.toHaveBeenCalled();
    expect(stream.emit).not.toHaveBeenCalled();
  },
);

it("英語の追質問で検証済みの出典だけを添える", async () => {
  seed();
  const analyst = vi.fn(async () => "Consider a prototype [N1]");
  const result = await ask("What about NFT?", [], analyst, undefined, "en");
  expect(result.answer).toContain("Consider a prototype");
  expect(result.rows[0]).toMatchObject({ publishedOn: "2026-01-01", sourceType: "announcement" });
  expect(JSON.stringify(analyst.mock.calls)).not.toContain("https:");
  const stream = progress();
  const invalid = await ask(
    "Should I build an NFT app?",
    [],
    async (_q, _h, _db, p) => {
      p?.emit("invalid");
      return "invalid [N2]";
    },
    stream,
    "en",
  );
  expect(stream.emit).not.toHaveBeenCalled();
  expect(invalid.answer).not.toContain("invalid");
});

it("過去の件数は通常検索、作品資料は指定した範囲で調査する", () => {
  expect(requestEvidence({ question: "2023年のNFT受賞作は何件？", history: [] })).toBeUndefined();
  expect(
    requestEvidence({
      question: 'event:trial sponsor:lab prize:"Example" project:abc12 のコード、スライドとREADME',
      history: [],
    }),
  ).toMatchObject({
    event: "trial",
    sponsor: "lab",
    project: "abc12",
    prize: "Example",
    kinds: ["code", "presentation", "docs"],
    terms: [],
  });
});

it("テーマ未指定なら公式発表の見出しから新しい比較語を補う", async () => {
  seed("Security for developers");
  await ask("受賞者の傾向を調査して", [], vi.fn());
  expect(queries.periodRates).toHaveBeenCalledWith(expect.arrayContaining(["security", "NFT"]));
});
