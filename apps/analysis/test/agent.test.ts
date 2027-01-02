import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { connect, loadEvent, migrate } from "@ewi/db";
import { readQuery } from "@ewi/db/query";
import type { ProjectRecord } from "@ewi/shared";
import { expect, it, vi } from "vitest";
import { instructions, parseOutput } from "../src/projects/agent.js";
import { analyze, tagsFor } from "../src/projects/batch.js";
import { contextFor } from "../src/projects/classify.js";
import { scoreBatch, throttled } from "../src/projects/scoring.js";
import { candidates, sample, sponsorSample } from "../src/projects/selection.js";
import { checkProject, save } from "../src/projects/store.js";

const record: ProjectRecord = {
  id: "ab123",
  title: "A",
  slug: "example",
  eventSlug: "test2099",
  url: "https://example.org",
  tagline: null,
  isWinner: true,
  isFinalist: true,
  prizeOrgIds: ["hidden-prize"],
  scrapedAt: "2026-01-01T00:00:00Z",
  detail: {
    title: null,
    eventSlug: null,
    eventName: null,
    description: "AI payments",
    howItsMade: "Solidity and Next.js",
    prizes: [],
    unparsedPrizeLines: [],
  },
};
const review = {
  technicality: "設計",
  originality: "発想",
  practicality: "実用性",
  experience: "手順",
  wow: "動作",
  questions: ["質問1", "質問2"],
};
const output = { summaryJa: "テスト作品", tech: ["Solidity"], theme: ["AI", "DeFi"], review };
it("受賞情報を隠し、技術とテーマを重複なしで分類する", () => {
  expect(Object.keys(contextFor(record))).toEqual([
    "title",
    "tagline",
    "description",
    "howItsMade",
  ]);
  expect(tagsFor(record).map((x) => x.tag)).toEqual(["Solidity", "Next.js", "AI", "Payments"]);
  expect(instructions(true)).toContain("未検証");
  expect(instructions(false)).not.toContain("未検証");
});
it("辞書外のタグや指定していない審査結果を受け入れない", () => {
  expect(() => parseOutput(JSON.stringify({ ...output, theme: ["invalid"] }), true)).toThrow();
  expect(() => parseOutput(JSON.stringify(output), false)).toThrow();
});
it("実際の Strands で模擬ストリームを1回処理し、中断後は保存済みの結果を使う", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ewi-judge-"));
  // Bedrock への送信だけを差し替え、Strands のストリーム処理とトークン集計は実際に通す。
  const send = vi.spyOn(BedrockRuntimeClient.prototype, "send").mockImplementation(async () => ({
    stream: (async function* () {
      yield { messageStart: { role: "assistant" } };
      yield {
        contentBlockDelta: { contentBlockIndex: 0, delta: { text: JSON.stringify(output) } },
      };
      yield { contentBlockStop: { contentBlockIndex: 0 } };
      yield { messageStop: { stopReason: "end_turn" } };
      yield { metadata: { usage: { inputTokens: 321, outputTokens: 123, totalTokens: 444 } } };
    })(),
  }));
  try {
    const { report } = await analyze(record, dir, true);
    expect(report).toMatchObject({ insight: output, inputTokens: 321, outputTokens: 123 });
    expect(tagsFor(record, report).filter((t) => t.source === "llm")).toEqual([
      { kind: "theme", tag: "DeFi", source: "llm" },
    ]);
    expect((await analyze(record, dir, true)).cached).toBe(true);
    await expect(
      analyze({ ...record, title: "changed" }, dir, true, undefined, true),
    ).rejects.toThrow();
    await expect(analyze({ ...record, detail: null }, dir, true)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    send.mockRestore();
    await rm(dir, { recursive: true, force: true });
  }
});

const url = process.env.DATABASE_URL_TEST;
it.skipIf(!url)(
  "DBへの再保存でタグや要約が重複せず、辞書更新後にもモデル由来のタグが残る",
  async () => {
    if (!url) throw new Error("テスト用DBが必要です");
    const client = connect(url);
    await client.connect();
    try {
      await migrate(client);
      await loadEvent(client, record.eventSlug, null, [record]);
      await checkProject(client, record);
      const report = {
        eventSlug: record.eventSlug,
        projectId: record.id,
        modelId: "mock",
        region: "local",
        fingerprint: "fixture",
        analyzedAt: new Date().toISOString(),
        insight: output,
        inputTokens: 42,
        outputTokens: 12,
      };
      await save(client, record, report);
      await save(client, record, report);
      // モデルの集計を再保存した後、辞書だけで更新する運用を再現する。
      await save(client, record);
      const { rows } = await client.query(readQuery("test/analysis"), [record.id]);
      expect(rows[0]).toMatchObject({
        reviews: 1,
        tags: { AI: "dict", Solidity: "dict", DeFi: "llm" },
      });
    } finally {
      await client.end();
    }
  },
);

it("比較用の採点は明示した場合だけ受け入れ、資料不足の項目は null のまま残す", () => {
  const scored = (n: number) =>
    JSON.stringify({
      ...output,
      review: { ...review, scores: { technicality: n, originality: null } },
    });
  expect(parseOutput(scored(4), true, true).review?.scores?.originality).toBeNull();
  expect(() => parseOutput(scored(0), true, true)).toThrow();
  expect(() => parseOutput(scored(4), true)).toThrow();
  expect(() => parseOutput(JSON.stringify(output), true, true)).toThrow();
  expect(instructions(true, true)).toContain("scores");
});

const trialRows = Array.from({ length: 10 }, (_, i) => ({
  ...record,
  id: "test" + i,
  isWinner: i < 4,
  isFinalist: false,
}));
const trialInsight = {
  ...output,
  review: { ...review, scores: { technicality: 3, originality: 4 } },
};
const fakeResponse = { insight: trialInsight, inputTokens: 1000, outputTokens: 500 };

it("母集団の受賞比率に合わせ、ファイル順によらず同じ作品を選ぶ", () => {
  const first = sample(trialRows, 5, "pilot");
  expect(first).toHaveLength(5);
  expect(first.filter((r) => r.isWinner)).toHaveLength(2);
  expect(sample([...trialRows].reverse(), 5, "pilot")).toEqual(first);
});
it("受賞記録のない大会と詳細のない作品を比較対象から除く", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ewi-selection-"));
  try {
    for (const slug of ["a", "b"]) {
      await mkdir(join(dir, slug));
      await writeFile(
        join(dir, slug, "projects.json"),
        JSON.stringify(
          trialRows.map((row, i) => ({
            ...row,
            eventSlug: slug,
            isWinner: slug === "a" && i === 0,
            detail: i === 0 ? null : row.detail,
          })),
        ),
      );
    }
    expect(await candidates(dir, ["a", "b"], true)).toHaveLength(9);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it("採点時に辞書外タグを保存せず、範囲外の採点は拒否する", () => {
  expect(
    parseOutput(JSON.stringify({ ...trialInsight, tech: ["unknown", "Solidity"] }), true, true),
  ).toEqual(trialInsight);
  expect(
    throttled(
      new Error("sdk", { cause: Object.assign(new Error(), { name: "ThrottlingException" }) }),
    ),
  ).toBe(true);
  expect(throttled(new Error("timeout"))).toBe(false);
});
it("並列数と予算を守り、再開時は成功分をキャッシュからDBに戻す", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ewi-scoring-"));
  const save = vi.fn(async () => {});
  const options = {
    dir,
    save,
    concurrency: 2,
    resume: true,
    limit: 5,
    retries: 0,
    inputRate: 0.396,
    outputRate: 3.311,
  };
  let active = 0,
    peak = 0;
  const run = vi.fn(async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active--;
    return fakeResponse;
  });
  try {
    await expect(scoreBatch(trialRows, { ...options, budget: 0.001 }, run)).rejects.toThrow("予算");
    expect(run).not.toHaveBeenCalled();
    await expect(scoreBatch(trialRows, { ...options, budget: 0.01 }, run)).rejects.toThrow("予算");
    expect(run).toHaveBeenCalledTimes(1);
    expect(await scoreBatch(trialRows, options, run)).toMatchObject({
      completed: 5,
      calls: 4,
      cached: 1,
      inputTokens: 4000,
    });
    expect(peak).toBe(2);
    expect(await scoreBatch(trialRows, options, run)).toMatchObject({
      completed: 5,
      calls: 0,
      cached: 5,
    });
    expect(run).toHaveBeenCalledTimes(5);
    expect(save).toHaveBeenCalledTimes(11);
    expect(await scoreBatch(trialRows, { ...options, resume: false, limit: 1 }, run)).toMatchObject(
      { calls: 1, cached: 5 },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("スポンサーごとの抽出枠は独立し、同じ作品の推論は1回だけ", () => {
  const detail = record.detail;
  if (!detail) throw new Error("テスト用詳細がありません");
  const winner = (id: string, ...names: string[]): ProjectRecord => ({
    ...record,
    id,
    detail: {
      ...detail,
      prizes: names.map((sponsor) => ({
        sponsor,
        prizeName: "Prize",
        raw: "Prize",
        placement: null,
        isFinalist: sponsor === "Finalist",
      })),
    },
  });
  const pool = [
    winner("aaaaa", "A", "a", "B", "Finalist"),
    winner("bbbbb", "A", "Finalist"),
    winner("ccccc", "B"),
  ];
  const plan = sponsorSample(pool, 2, 2);
  expect(plan.sponsors.map((s) => [s.id, s.eligible, s.selected.length])).toEqual([
    ["a", 2, 2],
    ["b", 2, 2],
  ]);
  expect(plan.rows).toHaveLength(3);
  expect(sponsorSample([...pool].reverse(), 2, 2)).toEqual(plan);
  expect(() => sponsorSample(pool, 3, 1)).toThrow("2社");
  expect(() => sponsorSample(pool, 1, 3)).toThrow("0社");
  expect(() => sponsorSample(pool, 20, 51)).toThrow("1000");
});

it("採点時だけ最上位の追加項目を除き、外側の scores を review に戻す", () => {
  const scores = trialInsight.review.scores;
  const parse = (value: unknown) => parseOutput(JSON.stringify(value), true, true);
  expect(parse({ ...trialInsight, extra: "保存しない" })).toEqual(trialInsight);
  expect(parse({ ...output, scores })).toEqual(trialInsight);
  expect(() => parse({ ...trialInsight, scores: { ...scores, originality: 1 } })).toThrow("二重");
  // 位置を補正しても、欠損したキーを「評価不能」を表す null で埋めない。
  expect(() => parse({ ...output, scores: { technicality: 4 } })).toThrow();
  expect(() => parse({ ...output, scores: { ...scores, technicality: 6 } })).toThrow();
  expect(() => parse({ ...output, scores: { ...scores, extra: 1 } })).toThrow();
  expect(() => parse({ ...output, review: { ...review, extra: true }, scores })).toThrow();
  expect(() => parseOutput(JSON.stringify({ ...output, extra: true }), true)).toThrow();
});
