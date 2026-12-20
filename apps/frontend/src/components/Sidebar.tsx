import { useTranslation } from "react-i18next";
import { type Page, pages } from "../utils/navigation";
import { SymbolIcon } from "./Symbol";

// 装飾はベクターで描画し、表示幅が変わっても輪郭を保つ。
function Network() {
  return (
    <svg viewBox="0 0 240 248" aria-hidden="true" className="network">
      <defs>
        <linearGradient id="mesh" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#908bff" />
          <stop offset="1" stopColor="#413897" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g stroke="url(#mesh)" fill="none" strokeWidth=".85">
        {Array.from(
          { length: 26 },
          (_, i) => `M-18 ${93 + i * 5} C64 ${184 + i * 4} 167 ${39 + i * 9} 264 ${132 + i * 3}`,
        ).map((d) => (
          <path key={d} d={d} />
        ))}
        {Array.from(
          { length: 22 },
          (_, i) => `M-28 ${133 + i * 4} Q45 ${75 + i * 6} 120 ${146 + i * 3} T280 ${57 + i * 7}`,
        ).map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g transform="translate(121 70)">
        <path fill="#afabff" d="M0-50-30 0 0-13Z" />
        <path fill="#807afb" d="M0-50 30 0 0-13Z" />
        <path fill="#827bed" d="M-30 0 0-13V17Z" />
        <path fill="#514bbf" d="M30 0 0-13V17Z" />
        <path fill="#b8b2ff" d="M-30 6 0 24v25Z" />
        <path fill="#746de7" d="M30 6 0 24v25Z" />
      </g>
    </svg>
  );
}
export function Sidebar({ page, close }: { page: Page; close: () => void }) {
  const { t } = useTranslation();
  return (
    <aside id="sidebar">
      <div className="sidebar-brand">
        <a href={"#" + pages[0]} aria-label="ETHGlobal Winners Insight" onClick={close}>
          <img src="/insight.svg" width="40" height="40" alt="" />
          <span>
            ETHGlobal<b>Winners Insight</b>
          </span>
        </a>
        <button type="button" className="mobile-close" aria-label={t("close")} onClick={close}>
          <SymbolIcon name="close" />
        </button>
      </div>
      <nav aria-label={t("navigation")}>
        {pages.map((item) => (
          <a
            key={item}
            title={t(item)}
            aria-label={t(item)}
            aria-current={page === item ? "page" : undefined}
            href={"#" + item}
            onClick={close}
          >
            <SymbolIcon name={item} />
            <span>{t(item)}</span>
          </a>
        ))}
      </nav>
      <Network />
      <a
        className="showcase"
        href="https://ethglobal.com/showcase"
        target="_blank"
        rel="noreferrer"
        aria-label="ETHGlobal Showcase"
      >
        <span>ETHGlobal Showcase</span>
        <SymbolIcon name="external" />
      </a>
    </aside>
  );
}
