import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { listCloud, removeCloud } from "../api/history";
import type { ChatState } from "../hooks/useChat";
import { type Conversation, deleteConversation, readConversations } from "../utils/chatHistory";
import { Icon } from "./Icon";

export function ChatHistory({
  owner,
  token,
  threadId,
  openThread,
  pending,
  unsaved,
}: Pick<ChatState, "threadId" | "openThread" | "pending"> & {
  unsaved: boolean;
  owner: string;
  token?: string;
}) {
  const { t, i18n } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Conversation[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = items.filter(
    (item) =>
      !term ||
      item.turns.some(
        (turn) =>
          turn.question.toLowerCase().includes(term) ||
          turn.result?.answer.toLowerCase().includes(term),
      ),
  );
  // 一覧を開くたびに読み直し、別タブで保存・削除した会話も反映する。
  async function show() {
    setQuery("");
    setBusy(true);
    setFailed(false);
    dialog.current?.showModal();
    try {
      const cloud = token ? await listCloud(token) : [];
      // 本文を勝手にアップロードせず、旧版でローカル保存した会話も選択可能にする。
      let local: Conversation[] = [];
      try {
        local = readConversations(localStorage, owner);
      } catch {
        if (!token) setFailed(true);
      }
      const synced = new Set(cloud.map((item) => item.id));
      setItems(
        [...cloud, ...local.filter((item) => !synced.has(item.id))].sort(
          (a, b) => b.updated - a.updated,
        ),
      );
    } catch {
      setItems([]);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  function select(item?: Conversation) {
    if (!token && item && item.id === threadId) return dialog.current?.close();
    if (unsaved && !window.confirm(t("discardUnsaved"))) return;
    dialog.current?.close();
    openThread(item);
  }
  async function remove(item: Conversation) {
    if (!window.confirm(t("confirmChatDelete", { title: item.turns[0].question }))) return;
    try {
      setBusy(true);
      if (token && item.version) await removeCloud(token, item.id, item.version);
      else deleteConversation(localStorage, owner, item.id);
      setItems(items.filter((x) => x.id !== item.id));
      // 表示中の会話を削除したら、新しい質問で削除済みの履歴が復活しないようにする。
      if (threadId === item.id) openThread();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        className="new history-trigger"
        type="button"
        disabled={pending || busy}
        onClick={show}
        aria-haspopup="dialog"
        aria-label={t("chatHistory")}
        title={t("chatHistory")}
      >
        <Icon path="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2" />
        <span>{t("chatHistory")}</span>
      </button>
      <button
        className="new chat-start"
        type="button"
        disabled={pending || busy}
        onClick={() => select()}
        aria-label={t("newChat")}
        title={t("newChat")}
      >
        <Icon path="M12 5v14M5 12h14" />
        <span>{t("newChat")}</span>
      </button>
      <dialog
        ref={dialog}
        className="chat-history"
        aria-labelledby="history-title"
        onClose={() => setItems([])}
      >
        <div className="history-heading">
          <h2 id="history-title">{t("chatHistory")}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={t("close")}>
            <Icon path="M6 6l12 12M6 18 18 6" />
          </button>
        </div>
        <p>{t(owner === "guest" ? "guestHistory" : "memberHistory")}</p>
        {busy && <p role="status">{t("loading")}</p>}
        {failed && <p role="alert">{t(token ? "cloudFailed" : "historyFailed")}</p>}
        {items.length > 0 && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchChats")}
            aria-label={t("searchChats")}
          />
        )}
        {!busy && !matches.length && !failed && (
          <p className="history-empty">{t(term ? "noMatches" : "emptyHistory")}</p>
        )}
        <ul>
          {matches.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="history-entry"
                disabled={busy}
                aria-current={item.id === threadId}
                onClick={() => select(item)}
              >
                <strong>{item.turns[0].question}</strong>
                <span>
                  {token && !item.version && t("onlyHere")}{" "}
                  {new Date(item.updated).toLocaleString(i18n.language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  · {t("questionCount", { count: item.turns.length })}
                </span>
              </button>
              <button
                type="button"
                className="history-delete"
                disabled={busy}
                aria-label={t("deleteChat", { title: item.turns[0].question })}
                onClick={() => remove(item)}
              >
                <Icon path="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
