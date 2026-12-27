import { createRequire } from "node:module";
import { type Progress, type Research, research } from "@ewi/analysis/chat";
import type { ChatAnswer, ChatChart, ChatQuestion, ChatRow } from "@ewi/openapi";
import { messages } from "./messages.js";
import { explain, requestEvidence } from "./request.js";
import type { handler, ToolCall } from "./tools.js";

type ToolResult = Awaited<ReturnType<typeof handler>>;

// Node.js Lambda ランタイムに同梱された AWS SDK v3 を使う。DB 接続情報はこの関数に渡さない。
const { LambdaClient, InvokeCommand } = createRequire(import.meta.url)("@aws-sdk/client-lambda");
const client = new LambdaClient({ maxAttempts: 1 });

export async function analyze(
  { question, history, language }: Required<ChatQuestion>,
  progress: Progress,
): Promise<ChatAnswer> {
  // 同じ質問で複数のツールが返したグラフと出典をまとめ、重複を除いて画面に返す。
  const charts = new Map<string, ChatChart>();
  const rows = new Map<string, ChatRow>();
  const evidence = new Set<string>();
  async function send(call: ToolCall): Promise<ToolResult> {
    const response = await client.send(
      new InvokeCommand({
        FunctionName: process.env.TOOLS_FUNCTION,
        Payload: Buffer.from(JSON.stringify({ ...call, language })),
      }),
      { abortSignal: progress.signal },
    );
    if (response.FunctionError || !response.Payload) throw new Error("分析データ取得失敗");
    return JSON.parse(Buffer.from(response.Payload).toString("utf8"));
  }
  async function invoke(call: Exclude<ToolCall, { name: "review" }>) {
    const data = await send(call);
    if (!("charts" in data)) throw new Error("分析データが不正です");
    // 集計値・出典はモデルの生成文を経由せず、ツールの実行結果から直接表示する。
    for (const chart of data.charts) charts.set(JSON.stringify([chart.title, chart.points]), chart);
    for (const row of data.rows) if (row.url) rows.set(row.url, row);
    for (const line of data.evidence) evidence.add(line);
    return data.result;
  }
  const db: Research = {
    rates: (...args) => invoke({ name: "rates", args }),
    statistics: (...args) => invoke({ name: "statistics", args }),
    lookup: (...args) => invoke({ name: "lookup", args }),
    event: (...args) => invoke({ name: "event", args }),
    projects: (...args) => invoke({ name: "projects", args }),
    project: (...args) => invoke({ name: "project", args }),
  };
  const input = { question, history, language };
  const request = requestEvidence(input);
  if (request) {
    const { review } = await send({ name: "review", request });
    if (!review) throw new Error("根拠データがありません");
    return explain(review, input, research, db, progress);
  }
  const answer = await research(question, history, db, progress, language);
  return {
    answer,
    note: [messages(language).ai, ...evidence].join(" "),
    rows: [...rows.values()].slice(0, 10),
    charts: [...charts.values()],
  };
}
