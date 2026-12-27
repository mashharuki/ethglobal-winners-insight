import type { ChatAnswer, ChatQuestion, DashboardSummary } from "@ewi/openapi";
import { useRef, useState } from "react";
import { base } from "../api/dashboard";
import type { Language } from "../i18n";
import { readAnswer } from "../utils/stream";
import { chatUrl, useChatLogin } from "./useChatLogin";
export type Turn = {
  id: number;
  question: string;
  result?: ChatAnswer;
  error?: boolean;
  stopped?: boolean;
};
export function useChat(language: Language, summary?: DashboardSummary) {
  const auth = useChatLogin();
  if (auth.token && summary) summary = { ...summary, agentEnabled: true };
  const [turns, setTurns] = useState<Turn[]>([]);
  const [partial, setPartial] = useState("");
  const [draft, setDraft] = useState("");
  const pending = turns.some((t) => !t.result && !t.error && !t.stopped);
  // 再描画を待たずに送信中か判定し、Enter とボタンの連続操作による二重送信を防ぐ。
  const active = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  async function ask(value: string, retryId?: number) {
    const question = value.trim();
    if (active.current || !question) return;
    // 再試行では元の質問を置き換え、書きかけの次の質問は消さない。
    const previous = turns.findIndex((t) => t.id === retryId);
    // 以前の質問を再試行するときは、その質問より後のやり取りを文脈に含めない。
    const history = previous < 0 ? turns : turns.slice(0, previous);
    const controller = new AbortController();
    active.current = controller;
    const turn: Turn = { id: retryId ?? turns.length + 1, question };
    setTurns((prev) =>
      previous < 0 ? [...prev, turn] : prev.map((t) => (t.id === retryId ? turn : t)),
    );
    if (previous < 0) setDraft("");
    if (matchMedia("(pointer: fine)").matches)
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    // 送信時の言語を質問ごとに固定する。言語の切り替えだけで過去の回答を再生成しない。
    const body: ChatQuestion = { question, language };
    // 推論に使う履歴は直近の成功分に限定し、追加質問で参照できるよう作品IDも残す。
    if (summary?.agentEnabled) {
      body.history = history
        .filter((t) => t.result)
        .slice(-2)
        .map(
          (t) =>
            `Q ${t.question.slice(0, 100)}\nA ${t.result?.answer.slice(0, 220)}\nIDs ${t.result?.rows
              .filter((row) => row.url?.startsWith("https://ethglobal.com/showcase/"))
              .slice(0, 5)
              .map((r) => r.url?.slice(-5))
              .join(" ")}`,
        );
    }
    let reply: Turn;
    try {
      // ログイン時だけ専用の Function URL に送る。定型集計の公開 API にはトークンを渡さない。
      const res = await fetch(`${auth.token ? chatUrl : base}/v1/chat`, {
        method: "POST",
        headers: {
          ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        body: JSON.stringify(body),
        // 手動停止とタイムアウトを区別できるよう、停止ボタン専用のシグナルを残す。
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55000)]),
      });
      if (res.status === 401 && auth.token) auth.expire();
      const result = await readAnswer(res, (text) => {
        if (!controller.signal.aborted) setPartial(text);
      });
      reply = { ...turn, result };
    } catch {
      reply = { ...turn, error: true };
    }
    // 停止直後に届いた本文や完了通知は次の会話に持ち込まない。
    if (controller.signal.aborted) reply = { ...turn, stopped: true };
    active.current = null;
    // 配信中の断片は履歴に残さず、完了した回答かエラーで送信時の項目だけを置き換える。
    setPartial("");
    setTurns((prev) => prev.map((t) => (t === turn ? reply : t)));
  }

  function reset() {
    setTurns([]);
    setDraft("");
    requestAnimationFrame(() => input.current?.focus());
  }
  return {
    auth,
    summary,
    turns,
    partial,
    draft,
    setDraft,
    input,
    pending,
    stop: () => active.current?.abort(),
    ask,
    reset,
    agent: !!summary?.agentEnabled,
  };
}
export type ChatState = ReturnType<typeof useChat>;
