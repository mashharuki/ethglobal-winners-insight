import type { ChatAnswer, ChatQuestion, DashboardSummary } from "@ewi/openapi";
import { useEffect, useRef, useState } from "react";
import type { Language } from "../i18n";
import { readAnswer } from "../utils/stream";

const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
export type Turn = { id: number; question: string; result?: ChatAnswer; error?: boolean };
export function useChat(language: Language) {
  const [summary, setSummary] = useState<DashboardSummary>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [partial, setPartial] = useState("");
  const [draft, setDraft] = useState("");
  const pending = turns.some((t) => !t.result && !t.error);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${base}/v1/dashboard/summary`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : undefined))
      .then(setSummary)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  async function ask(value: string) {
    const question = value.trim();
    if (pending || !question) return;
    const turn: Turn = { id: turns.length + 1, question };
    setTurns((prev) => [...prev, turn]);
    setDraft("");
    input.current?.focus();
    // 送信時の言語を質問ごとに固定する。言語の切り替えだけで過去の回答を再生成しない。
    const body: ChatQuestion = { question, language };
    // 推論に使う履歴は直近の成功分に限定し、追加質問で参照できるよう作品IDも残す。
    if (summary?.agentEnabled) {
      body.history = turns
        .filter((t) => t.result)
        .slice(-2)
        .map(
          (t) =>
            `Q ${t.question.slice(0, 100)}\nA ${t.result?.answer.slice(0, 220)}\nIDs ${t.result?.rows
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
    // 配信中の断片は履歴に残さず、完了した回答かエラーで送信時の項目だけを置き換える。
    setPartial("");
    setTurns((prev) => prev.map((t) => (t === turn ? reply : t)));
  }

  function reset() {
    setTurns([]);
    setDraft("");
    input.current?.focus();
  }
  return {
    summary,
    turns,
    partial,
    draft,
    setDraft,
    input,
    pending,
    ask,
    reset,
    agent: !!summary?.agentEnabled,
  };
}
export type ChatState = ReturnType<typeof useChat>;
