import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { selectLanguage } from "../i18n";
import type { Page } from "../utils/navigation";

import { SymbolIcon } from "./Symbol";

export function Header({
  page,
  chatActions,
  toggle,
  expanded,
}: {
  page: Page;
  chatActions: ReactNode;
  toggle: () => void;
  expanded: boolean;
}) {
  const { t, i18n } = useTranslation();
  return (
    <header>
      <button
        type="button"
        className="menu-toggle"
        onClick={toggle}
        aria-controls="sidebar"
        aria-expanded={expanded}
        aria-label={t("toggle")}
      >
        <SymbolIcon name="menu" />
      </button>
      <h1>{t(page)}</h1>
      <div className="controls">
        <label className="locale">
          <SymbolIcon name="globe" />
          <select
            aria-label={t("language")}
            value={i18n.language}
            onChange={(e) => selectLanguage(e.target.value === "en" ? "en" : "ja")}
          >
            <option lang="ja" value="ja">
              日本語
            </option>
            <option lang="en" value="en">
              English
            </option>
          </select>
          <SymbolIcon name="down" />
        </label>
        {page === "chat" ? (
          chatActions
        ) : (
          <a className="ask-link" href="#chat">
            <SymbolIcon name="stars" />
            {t("askAI")}
          </a>
        )}
      </div>
    </header>
  );
}
