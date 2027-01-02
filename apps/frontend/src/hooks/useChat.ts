import type { ChatQuestion, DashboardSummary } from "@ewi/openapi";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { base } from "../api/dashboard";
import { HistoryError, saveCloud } from "../api/history";
import type { Language } from "../i18n";
import {
  type Conversation,
  deleteConversation,
  saveConversation,
  type Turn,
} from "../utils/chatHistory";
import { readAnswer } from "../utils/stream";
import { chatUrl, type useChatLogin } from "./useChatLogin";

export type { Turn } from "../utils/chatHistory";
export function useChat(
  language: Language,
  auth: ReturnType<typeof useChatLogin>,
  data?: DashboardSummary,
) {
  const [threadId, setThreadId] = useState<string>();
  const { t } = useTranslation();
  const [saveError, setSaveError] = useState<
    "historyUnsaved" | "cloudConflict" | "cloudFailed" | "cloudFull"
  >();
  const [saving, setSaving] = useState(false);
  const version = useRef<number | undefined>(undefined);
  const legacy = useRef(false);
  async function persist(id: string, next: Turn[]) {
    try {
      if (auth.token) {
        setSaving(true);
        version.current = await saveCloud(auth.token, id, next, version.current);
        // 旧版のブラウザー履歴は明示的な移行が成功してから消す。
        if (legacy.current) {
          legacy.current = false;
          deleteConversation(localStorage, auth.owner, id);
        }
      } else saveConversation(localStorage, auth.owner, id, next);
      setSaveError(undefined);
    } catch (error) {
      const status = error instanceof HistoryError ? error.status : 0;
      setSaveError(
        !auth.token
          ? "historyUnsaved"
          : status === 409
            ? "cloudConflict"
            : status === 413
              ? "cloudFull"
              : "cloudFailed",
      );
    } finally {
      setSaving(false);
    }
  }
  const summary = auth.token && data ? { ...data, agentEnabled: true } : data;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [partial, setPartial] = useState("");
  const [draft, setDraft] = useState("");
  const pending = saving || turns.some((t) => !t.result && !t.error && !t.stopped);
  // 再描画を待たずに送信中か判定し、Enter とボタンの連続操作による二重送信を防ぐ。
  const active = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  async function ask(value: string, retryId?: number) {
    const question = value.trim();
    if (active.current || saving || !question) return;
    if (legacy.current && !window.confirm(t("confirmUpload"))) return;
    // 再試行では元の質問を置き換え、書きかけの次の質問は消さない。
    const previous = turns.findIndex((t) => t.id === retryId);
    // 以前の質問を再試行するときは、その質問より後のやり取りを文脈に含めない。
    const history = previous < 0 ? turns : turns.slice(0, previous);
    const controller = new AbortController();
    active.current = controller;
    const turn: Turn = { id: retryId ?? turns.length + 1, question };
    const id = threadId ?? crypto.randomUUID();
    setThreadId(id);
    const next = previous < 0 ? [...turns, turn] : turns.map((t) => (t.id === retryId ? turn : t));
    setTurns(next);
    // ゲストは即時保存。ログイン時は回答が確定してから会話を1回だけ同期する。
    if (!auth.token) void persist(id, next);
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
    const completed = next.map((t) => (t === turn ? reply : t));
    setTurns(completed);
    await persist(id, completed);
  }

  // ログアウト・セッション失効で画面が切り替わるときは古い通信を終了する。
  useEffect(() => () => active.current?.abort(), []);
  // 復元時は保存済みの回答を表示するだけ。次の質問を送ったときに初めて推論を呼ぶ。
  function openThread(item?: Conversation) {
    if (active.current) return;
    setThreadId(item?.id);
    setTurns(item?.turns ?? []);
    version.current = item?.version;
    legacy.current = Boolean(auth.token && item && !item.version);
    setSaveError(undefined);
    setPartial("");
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
    threadId,
    saveError,
    saving,
    retrySave: () => threadId && !pending && persist(threadId, turns),
    openThread,
    agent: !!summary?.agentEnabled,
  };
}
export type ChatState = ReturnType<typeof useChat>;
