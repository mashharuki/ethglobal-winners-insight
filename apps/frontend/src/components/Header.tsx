import { useTranslation } from "react-i18next";
import { selectLanguage } from "../i18n";
import type { Page } from "../utils/navigation";
import { Icon } from "./Icon";
import { SymbolIcon } from "./Symbol";

export function Header({
  page,
  pending,
  onReset,
  toggle,
  expanded,
}: {
  page: Page;
  pending: boolean;
  onReset: () => void;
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
          <button className="new" type="button" disabled={pending} onClick={onReset}>
            <Icon path="M12 5v14M5 12h14" />
            {t("newChat")}
          </button>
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
