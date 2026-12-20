import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { ChatState } from "../hooks/useChat";
import { Answer } from "./Answer";
import { AnswerText } from "./Markdown";
export function Thread({
  turns,
  partial,
  agent,
  pending,
  ask,
}: Pick<ChatState, "turns" | "partial" | "agent" | "pending" | "ask">) {
  const { t } = useTranslation();
  const last = useRef<HTMLElement>(null);
  useEffect(() => {
    if (turns.length) last.current?.scrollIntoView({ block: partial ? "end" : "nearest" });
  }, [turns, partial]);
  return (
    <section aria-live="polite" className="thread">
      {turns.map(({ id, question, result, error }, index) => (
        <article ref={index === turns.length - 1 ? last : null} key={id}>
          <p className="question">{question}</p>
          <div className="answer">
            <img src="/insight.svg" alt="" width="30" height="30" />
            <div>
              {result ? (
                <Answer result={result} />
              ) : error ? (
                <>
                  <strong>{t("failed")}</strong>
                  <p>{agent ? t("agentError") : t("apiError")}</p>
                  <button type="button" disabled={pending} onClick={() => void ask(question)}>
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
  );
}
