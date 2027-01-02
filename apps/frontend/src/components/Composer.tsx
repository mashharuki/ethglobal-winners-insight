import { useTranslation } from "react-i18next";
import type { ChatState } from "../hooks/useChat";
import { Icon } from "./Icon";
export function Composer({
  saving = false,
  auth,
  ask,
  input,
  draft,
  setDraft,
  summary,
  pending,
  stop,
}: Pick<
  ChatState,
  "auth" | "ask" | "input" | "draft" | "setDraft" | "summary" | "pending" | "stop"
> & { saving?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        void ask(draft);
      }}
    >
      {auth?.enabled && (
        <div className="chat-login">
          {auth.failed && <span role="alert">{t("loginError")}</span>}
          <button type="button" disabled={pending} onClick={() => void auth.toggle()}>
            {t(auth.token ? "logout" : "login")}
          </button>
        </div>
      )}
      <textarea
        ref={input}
        aria-label={t("question")}
        rows={1}
        maxLength={300}
        placeholder={t(summary?.agentEnabled ? "agentPlaceholder" : "placeholder")}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          // 日本語入力の変換確定や Shift+Enter での改行を、質問の送信と区別する。
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            void ask(draft);
          }
        }}
      />
      <div className="actions">
        <span>
          <Icon path="M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0" />{" "}
          {summary?.agentEnabled && `${t("paid")} · `}
          {summary
            ? t("dataset", {
                events: summary.events,
                projects: summary.submissions.toLocaleString(i18n.language),
              })
            : "ETHGlobal Showcase"}
        </span>
        {draft.length >= 250 && <span className="remaining">{draft.length}/300</span>}
        {saving ? (
          <span role="status">{t("savingChat")}</span>
        ) : pending ? (
          <button
            key="stop"
            type="button"
            className="send stop"
            onClick={stop}
            aria-label={t("stop")}
            title={t("stop")}
          >
            <Icon path="M6 6h12v12H6z" />
          </button>
        ) : (
          <button
            key="submit"
            className="send"
            disabled={!draft.trim()}
            aria-label={t("send")}
            type="submit"
          >
            <Icon path="M12 20V4m-7 7 7-7 7 7" />
          </button>
        )}
      </div>
    </form>
  );
}
