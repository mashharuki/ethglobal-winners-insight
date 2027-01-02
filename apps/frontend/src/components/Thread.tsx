import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChatState } from "../hooks/useChat";
import { Answer } from "./Answer";
import { Icon } from "./Icon";
import { AnswerText } from "./Markdown";
export function Thread({
  turns,
  partial,
  agent,
  pending,
  ask,
  readOnly = false,
}: Pick<ChatState, "turns" | "partial" | "agent" | "pending" | "ask"> & { readOnly?: boolean }) {
  const { t } = useTranslation();
  const thread = useRef<HTMLElement>(null);
  // どの質問で追従を止めたかを記録し、新しい質問を送ったときに自動で追従を再開する。
  const [pausedAt, setPausedAt] = useState<number>();
  const latest = turns.at(-1);
  const following = pausedAt === undefined || pausedAt !== latest?.id;
  // 上に戻って過去の回答を読んでいる間は、新しい断片が届いても位置を変えない。
  useLayoutEffect(() => {
    const node = thread.current;
    const last = node?.lastElementChild;
    if (!node || !last || !following) return;
    // 確定時に長いグラフが追加されても、回答の先頭を飛ばさない。
    if (latest?.result && !partial) {
      const distance = last.getBoundingClientRect().top - node.getBoundingClientRect().top;
      if (distance > 0) node.scrollTop += distance;
    } else node.scrollTop = node.scrollHeight;
  }, [latest, following, partial]);
  return (
    <>
      <section
        ref={thread}
        className="thread"
        aria-label={t("title")}
        onScroll={(e) => {
          const node = e.currentTarget;
          setPausedAt(
            node.scrollHeight - node.scrollTop - node.clientHeight < 40 ? undefined : latest?.id,
          );
        }}
      >
        {turns.map(({ id, question, result, error, stopped }) => (
          <article key={id}>
            <p className="question">{question}</p>
            <div className="answer" aria-live="polite" aria-busy={!result && !error && !stopped}>
              <img src="/insight.svg" alt="" width="30" height="30" />
              <div>
                {result ? (
                  <Answer result={result} />
                ) : error || stopped ? (
                  <>
                    <strong>{t(stopped ? "stopped" : "failed")}</strong>
                    {error && <p>{agent ? t("agentError") : t("apiError")}</p>}
                    <button
                      type="button"
                      disabled={pending || readOnly}
                      onClick={() => void ask(question, id)}
                    >
                      {t("retry")}
                    </button>
                  </>
                ) : partial ? (
                  <AnswerText text={partial} />
                ) : agent ? (
                  t("researching")
                ) : (
                  t("loading")
                )}
              </div>
            </div>
          </article>
        ))}
      </section>
      {!following && (
        <button
          type="button"
          className="jump"
          aria-label={t("latest")}
          title={t("latest")}
          onClick={() => {
            const node = thread.current;
            if (node) node.scrollTop = node.scrollHeight;
            setPausedAt(undefined);
          }}
        >
          <Icon path="M12 4v16m-7-7 7 7 7-7" />
        </button>
      )}
    </>
  );
}
