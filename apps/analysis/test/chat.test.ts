import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { afterEach, expect, it, vi } from "vitest";
import { research } from "../src/chat/agent.js";

afterEach(() => {
  vi.restoreAllMocks();
});
const db = {
  rates: vi.fn(),
  statistics: vi.fn(),
  lookup: vi.fn(),
  event: vi.fn(),
  projects: vi.fn(),
  project: vi.fn(),
};

// Bedrockの通信のみ差し替え、StrandsのTool呼び出しと結果の返送を通す。
function simulate(names: string[]) {
  const inputs: string[] = [];
  vi.spyOn(BedrockRuntimeClient.prototype, "send").mockImplementation(async (command) => {
    inputs.push(JSON.stringify(command.input));
    const name = names.shift();
    return {
      stream: (async function* () {
        yield { messageStart: { role: "assistant" } };
        if (name) {
          yield {
            contentBlockStart: {
              contentBlockIndex: 0,
              start: { toolUse: { toolUseId: "call" + inputs.length, name } },
            },
          };
          const args =
            name === "compare_topics"
              ? { terms: ["AI", "DeFi"], eventSlug: "tokyo", display: "table" }
              : name === "lookup"
                ? { kind: "events", keyword: "Tokyo" }
                : { eventSlug: "tokyo", winner: true };
          yield {
            contentBlockDelta: {
              contentBlockIndex: 0,
              delta: { toolUse: { input: JSON.stringify(args) } },
            },
          };
        } else
          yield {
            contentBlockDelta: {
              contentBlockIndex: 0,
              delta: { text: "東京の受賞作はExampleです。" },
            },
          };
        yield { contentBlockStop: { contentBlockIndex: 0 } };
        yield { messageStop: { stopReason: name ? "tool_use" : "end_turn" } };
        yield { metadata: { usage: { inputTokens: 100, outputTokens: 30, totalTokens: 130 } } };
      })(),
    };
  });
  return inputs;
}

it("追加質問で大会を調べ、作品検索結果をモデルに返す", async () => {
  const requests = simulate(["lookup", "search_projects"]);
  db.lookup.mockResolvedValue([{ eventSlug: "tokyo", winners: 32 }]);
  db.projects.mockResolvedValue({ items: [{ title: "Example" }] });
  const chunks: string[] = [];
  const answer = await research("受賞作は？", ["東京について"], db, {
    signal: new AbortController().signal,
    emit: (text) => chunks.push(text),
  });
  expect(answer).toContain("Example");
  expect(chunks.join("")).toBe(answer);
  expect(requests[0]).toContain("東京について");
  expect(requests[1]).toContain("winners");
  expect(requests[2]).toContain("Example");
  expect(db.projects).toHaveBeenCalledWith({ eventSlug: "tokyo", winner: true });
});
it("検索せずに生成した回答を表示しない", async () => {
  simulate([]);
  expect(await research("受賞作は？", [], db)).toContain("裏付け");
});

it("テーマ比較の条件と表の指定を渡し、全件集計を回答に使う", async () => {
  const requests = simulate(["compare_topics"]);
  db.rates.mockResolvedValue({ points: [{ label: "全体", submissions: 310, winners: 201 }] });
  await research("東京のAIとDeFiを表で比較して", [], db);
  expect(db.rates).toHaveBeenCalledWith({
    terms: ["AI", "DeFi"],
    eventSlug: "tokyo",
    display: "table",
  });
  expect(requests[1]).toContain("310");
});

it("英語の指定をモデルに伝え、根拠がない場合も英語で案内する", async () => {
  const requests = simulate([]);
  expect(await research("Winners?", [], db, undefined, "en")).toContain("supporting data");
  expect(requests[0]).toContain("Always answer in English");
});

it("確認済みの根拠がある場合だけ追加検索なしで解釈する", async () => {
  const requests = simulate([]);
  const result = await research("発表の工夫は？", [], db, undefined, "ja", "[M1] Slide 3");
  expect(requests[0]).toContain("[M1] Slide 3");
  expect(requests[0]).not.toContain('"toolSpec"');
  expect(result).toContain("Example");
});
