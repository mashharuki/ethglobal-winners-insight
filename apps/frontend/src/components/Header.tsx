import { useTranslation } from "react-i18next";
import { selectLanguage } from "../i18n";
import { Icon } from "./Icon";

export function Header({ pending, onReset }: { pending: boolean; onReset: () => void }) {
  const { t, i18n } = useTranslation();
  return (
    <header>
      <div className="brand">
        <img src="/insight.svg" alt="" width="36" height="36" />
        ETHGlobal <b>Winners Insight</b>
      </div>
      <div className="controls">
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
        <button className="new" type="button" disabled={pending} onClick={onReset}>
          <Icon path="M12 5v14M5 12h14" />
          {t("newChat")}
        </button>
      </div>
    </header>
  );
}
