import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ChatState } from "../hooks/useChat";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";

const icons = [
  "M4 19V9m6 10V5m6 14v-7m5 7H2",
  "M12 3l9 6-9 12L3 9zM3 9h18M12 3 8 9l4 12 4-12z",
  "M3 17l6-6 4 3 8-9m-6 0h6v6",
  "M8 4h8v5a4 4 0 0 1-8 0zM8 6H4q0 6 5 6m7-6h4q0 6-5 6m-3 1v6m-4 1h8",
];
export function Welcome({
  signedIn,
  agent,
  ask,
  children,
}: Pick<ChatState, "agent" | "ask"> & { children: ReactNode; signedIn?: boolean }) {
  const { t } = useTranslation();
  const examples = [
    t(agent ? "topics" : "difficulty"),
    t(agent ? "materials" : "originality"),
    t("trends"),
    t("events"),
  ];
  return (
    <>
      <Illustration />
      <h1>{t("heading")}</h1>
      <p className="intro">{t(agent ? "agentIntro" : "intro")}</p>
      <p className="history-hint">{t(signedIn ? "memberHistory" : "saveHint")}</p>
      {children}
      <section className="suggestions">
        <h2>{t("examples")}</h2>
        {examples.map((q, i) => (
          <button type="button" key={q} onClick={() => void ask(q)}>
            <Icon path={icons[i]} />
            {q}
            <Icon path="M5 19 19 5M6 5h13v13" />
          </button>
        ))}
      </section>
    </>
  );
}
