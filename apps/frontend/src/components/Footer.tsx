import { useTranslation } from "react-i18next";

export function Footer({ agent }: { agent: boolean }) {
  const { t } = useTranslation();
  return (
    <footer>
      <span>
        {t("source")} ·{" "}
        <a href="https://ethglobal.com/showcase" target="_blank" rel="noreferrer">
          ETHGlobal Showcase ↗
        </a>
      </span>
      {agent && <span>{t("disclaimer")}</span>}
    </footer>
  );
}
