import type { ChatAnswer, ChatQuestion, DashboardSummary } from "@ewi/openapi";
import { useEffect, useRef, useState } from "react";
import { Chart } from "./components/Chart";
import { AnswerText } from "./components/Markdown";
import "./css/App.css";
import { readAnswer } from "./utils/stream";

const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
const examples = [
  ["M4 19V9m6 10V5m6 14v-7m5 7H2", "技術難易度と受賞率の関係は？"],
  ["M12 3l9 6-9 12L3 9zM3 9h18M12 3 8 9l4 12 4-12z", "独自性の高い作品が多いスポンサーは？"],
  ["M3 17l6-6 4 3 8-9m-6 0h6v6", "年ごとの受賞率の推移を教えて"],
  ["M8 4h8v5a4 4 0 0 1-8 0zM8 6H4q0 6 5 6m7-6h4q0 6-5 6m-3 1v6m-4 1h8", "受賞作品数が多い大会は？"],
];
function Icon({ path }: { path: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

function Illustration() {
  return (
    <svg className="chart" viewBox="0 0 232 99" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="bar" x2="0" y2="1">
          <stop stopColor="#7870fc" />
          <stop offset="1" stopColor="#473bd4" />
        </linearGradient>
      </defs>
      <g stroke="#dddafe" strokeWidth=".8">
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            d={`M${31 + i * 20} ${55 - i * 6}l81 38M${204 - i * 20} ${55 - i * 6}l-81 38`}
          />
        ))}
      </g>
      {[
        [68, 71, 16],
        [94, 81, 35],
        [120, 71, 45],
        [146, 60, 50],
      ].map(([x, y, h], i) => (
        <g key={x} transform={`translate(${x} ${y - h})`}>
          <path d={`M0 5l11 5v${h}l-11-5z`} fill={i === 3 ? "#463ad1" : "url(#bar)"} />
          <path d={`M11 10l11-5v${h}l-11 5z`} fill="#302796" />
          <path d="M0 5 11 0l11 5-11 5z" fill="#afaaff" />
        </g>
      ))}
      <path
        d="m61 42 22-17 15 4 30-21m-9 1 9-1-2 9"
        stroke="#5d53ee"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m177 28 2 6 6 2-6 2-2 6-2-6-6-2 6-2zm-125 23 1 4 4 1-4 1-1 4-1-4-4-1 4-1z"
        fill="#8475f9"
      />
    </svg>
  );
}
type Turn = { id: number; question: string; result?: ChatAnswer; error?: boolean };
function App() {
  const [summary, setSummary] = useState<DashboardSummary>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [partial, setPartial] = useState("");
  const [draft, setDraft] = useState("");
  const pending = turns.some((t) => !t.result && !t.error);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = useRef<HTMLElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${base}/v1/dashboard/summary`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : undefined))
      .then(setSummary)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (turns.length) last.current?.scrollIntoView({ block: partial ? "end" : "nearest" });
  }, [turns, partial]);
  async function ask(value: string) {
    const question = value.trim();
    if (pending || !question) return;
    const turn: Turn = { id: turns.length + 1, question };
    setTurns((prev) => [...prev, turn]);
    setDraft("");
    input.current?.focus();
    const body: ChatQuestion = { question };
    // 推論に使う履歴は直近の成功分に限定し、追加質問で参照できるよう作品IDも残す。
    if (summary?.agentEnabled) {
      body.history = turns
        .filter((t) => t.result)
        .slice(-2)
        .map(
          (t) =>
            `質問 ${t.question.slice(0, 100)}\n回答 ${t.result?.answer.slice(0, 220)}\n作品ID ${t.result?.rows
              .slice(0, 5)
              .map((r) => r.url?.slice(-5))
              .join(" ")}`,
        );
    }
    let reply: Turn;
    try {
      const res = await fetch(`${base}/v1/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(55000),
      });
      reply = { ...turn, result: await readAnswer(res, setPartial) };
    } catch {
      reply = { ...turn, error: true };
    }
    setPartial("");
    setTurns((prev) => prev.map((t) => (t === turn ? reply : t)));
  }
  const compose = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void ask(draft);
      }}
    >
      <textarea
        ref={input}
        aria-label="質問"
        rows={2}
        maxLength={300}
        placeholder={
          summary?.agentEnabled
            ? "例：東京の受賞作品を調べて、次回の狙い目を提案して"
            : "例：全大会の受賞率はどれくらい？"
        }
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            void ask(draft);
          }
        }}
      />
      <div className="actions">
        <span>
          <Icon path="M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0" />{" "}
          {summary?.agentEnabled && "Bedrock（有料） · "}
          {summary
            ? `${summary.events}大会・${summary.submissions.toLocaleString("ja-JP")}作品`
            : "ETHGlobal Showcase"}
        </span>
        <button
          className="send"
          disabled={pending || !draft.trim()}
          aria-label="送信"
          type="submit"
        >
          <Icon path="M12 20V4m-7 7 7-7 7 7" />
        </button>
      </div>
    </form>
  );
  return (
    <>
      <header>
        <div className="brand">
          <img src="/insight.svg" alt="" width="36" height="36" />
          ETHGlobal <b>Winners Insight</b>
        </div>
        <button
          className="new"
          type="button"
          disabled={pending}
          onClick={() => {
            setTurns([]);
            setDraft("");
            input.current?.focus();
          }}
        >
          <Icon path="M12 5v14M5 12h14" />
          新しいチャット
        </button>
      </header>
      <main className={turns.length ? "conversation" : "welcome"}>
        {turns.length === 0 ? (
          <>
            <Illustration />
            <h1>受賞データに質問する</h1>
            <p className="intro">
              {summary?.agentEnabled ? (
                <span>
                  作品や大会を指定して、続けて質問できます。直近2往復の抜粋をBedrockに送ります。
                </span>
              ) : (
                <>
                  <span>ETHGlobalの受賞傾向を、</span>
                  <span>大会・スポンサー・AI評価から調べられます。</span>
                </>
              )}
            </p>
            {compose}
            <section className="suggestions">
              <h2>質問の例</h2>
              {(summary?.agentEnabled
                ? [
                    ["M4 19V9m6 10V5m6 14v-7m5 7H2", "東京のAI・DeFi・Walletの受賞率を比較して"],
                    ...examples.slice(1),
                  ]
                : examples
              ).map(([icon, q]) => (
                <button type="button" key={q} onClick={() => void ask(q)}>
                  <Icon path={icon} />
                  {q}
                  <Icon path="M5 19 19 5M6 5h13v13" />
                </button>
              ))}
            </section>
          </>
        ) : (
          <>
            <section aria-live="polite" className="thread">
              {turns.map(({ id, question, result, error }, index) => (
                <article ref={index === turns.length - 1 ? last : null} key={id}>
                  <p className="question">{question}</p>
                  <div className="answer">
                    <img src="/insight.svg" alt="" width="30" height="30" />
                    <div>
                      {result ? (
                        <>
                          <AnswerText text={result.answer} />
                          {result.charts?.map((chart) => (
                            <Chart key={JSON.stringify(chart)} chart={chart} />
                          ))}
                          {result.rows.some((x) => x.url) && <p>検索した作品</p>}
                          {result.rows.length > 0 &&
                            (!result.charts?.length || result.rows.some((x) => x.url)) && (
                              <dl>
                                {result.rows.map((x) => (
                                  <div key={x.url ?? x.label}>
                                    <dt>
                                      {x.url?.startsWith("https://ethglobal.com/showcase/") ? (
                                        <a href={x.url} target="_blank" rel="noreferrer">
                                          {x.label} ↗
                                        </a>
                                      ) : (
                                        x.label
                                      )}
                                    </dt>
                                    <dd>
                                      {x.value}
                                      <small>{x.detail}</small>
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            )}
                          <p>{result.note}</p>
                        </>
                      ) : error ? (
                        <>
                          <strong>回答を取得できませんでした。</strong>
                          <p>
                            {summary?.agentEnabled
                              ? "Bedrockの認証や接続を確認してください。再試行には料金がかかる場合があります。"
                              : "APIとデータベースの接続を確認してください。"}
                          </p>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => void ask(question)}
                          >
                            再試行
                          </button>
                        </>
                      ) : partial ? (
                        <AnswerText text={partial} />
                      ) : summary?.agentEnabled ? (
                        "作品や受賞記録を調べています…"
                      ) : (
                        "集計しています…"
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </section>
            <div className="bottom">{compose}</div>
          </>
        )}
      </main>
    </>
  );
}
export default App;
