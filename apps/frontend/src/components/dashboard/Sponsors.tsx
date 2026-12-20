import type { Sponsor } from "@ewi/openapi";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SymbolIcon } from "../Symbol";

const colors = ["#6254e6", "#3279ed", "#17988d", "#9460d9", "#dc8642"];
export function Sponsors({ rows, full }: { rows: Sponsor[]; full: boolean }) {
  const { t, i18n } = useTranslation();
  const [term, setTerm] = useState("");
  // API の既定順は賞の件数。ランキングでは受賞作品の重複を除いた件数を使う。
  const sorted = [...rows].sort((a, b) => b.projects - a.projects || a.name.localeCompare(b.name));
  const shown = full
    ? sorted.filter((r) => r.name.toLowerCase().includes(term.trim().toLowerCase()))
    : sorted.slice(0, 5);
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  return (
    <section className="panel sponsors">
      <div className="panel-head">
        <h2>{t("sponsorRank")}</h2>
        {full ? (
          <input
            type="search"
            placeholder={t("searchSponsors")}
            aria-label={t("searchSponsors")}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        ) : (
          <a className="text-link" href="#partners">
            {t("allRows")}
            <SymbolIcon name="arrow" />
          </a>
        )}
      </div>
      <div className="rank-head">
        <span>{t("company")}</span>
        <span>{t("won")}</span>
      </div>
      <ol>
        {shown.map((s, i) => {
          const color = colors[i % colors.length];
          return (
            <li key={s.id}>
              <span
                className="monogram"
                style={{ color, background: color + "17" }}
                aria-hidden="true"
              >
                {s.name.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <a href={"#partners/" + s.id}>
                  <strong title={s.name}>{s.name}</strong>
                </a>
                <span className="meter">
                  <i
                    style={{
                      background: color,
                      width: `${(s.projects / Math.max(1, sorted[0].projects)) * 100}%`,
                    }}
                  />
                </span>
              </div>
              <b>{fmt(s.projects)}</b>
            </li>
          );
        })}
      </ol>
      {!shown.length && <p className="empty">{t("none")}</p>}
      {full && <p className="caption">{t("sponsorNote")}</p>}
    </section>
  );
}
