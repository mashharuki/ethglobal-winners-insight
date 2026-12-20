import type { AnnualTrend, EventRow } from "@ewi/openapi";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SymbolIcon } from "../Symbol";

type Order = "startedOn" | "submissions" | "winners" | "finalists" | "rate";
const metrics = [
  ["submissions", "entries"],
  ["winners", "won"],
  ["finalists", "finalists"],
  ["rate", "rate"],
] as const;
type Counts = Pick<EventRow, "submissions" | "winners" | "finalists">;
function value(r: Counts, k: Exclude<Order, "startedOn">) {
  if (k === "rate") return r.submissions && r.winners ? r.winners / r.submissions : null;
  return r[k];
}
export function Scores({
  rows,
  years,
  full,
}: {
  rows: EventRow[];
  years?: AnnualTrend[];
  full: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [order, setOrder] = useState<Order>("startedOn");
  const [desc, setDesc] = useState(true);
  // 開催日は時刻を含まないため、閲覧者のタイムゾーンによる日付のずれを防ぐ。
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeZone: "UTC" });
  function compare(a: EventRow, b: EventRow) {
    const sign = desc ? -1 : 1;
    if (order === "startedOn")
      return a.startedOn && b.startedOn
        ? sign * a.startedOn.localeCompare(b.startedOn)
        : Number(!a.startedOn) - Number(!b.startedOn);
    const av = value(a, order),
      bv = value(b, order);
    return av === null || bv === null
      ? Number(av === null) - Number(bv === null)
      : sign * (av - bv);
  }
  // トップでは直近5大会の範囲を維持したまま、列ごとに並べ替える。
  const entries = (full ? rows : rows.slice(0, 5))
    .filter(
      (r) =>
        (!year || r.startedOn?.startsWith(year)) &&
        r.name.toLowerCase().includes(term.trim().toLowerCase()),
    )
    .sort(compare);
  function column(key: Order, title: string) {
    return (
      <th
        key={key}
        scope="col"
        aria-sort={!years && key === order ? (desc ? "descending" : "ascending") : undefined}
      >
        {years ? (
          t(title)
        ) : (
          <button
            type="button"
            onClick={() => {
              setOrder(key);
              setDesc(order !== key || !desc);
            }}
          >
            {t(title)}
            <SymbolIcon name={order === key ? "down" : "sort"} />
          </button>
        )}
      </th>
    );
  }
  function cells(row: Counts) {
    return metrics.map(([key, title]) => {
      const n = value(row, key);
      return (
        <td key={key} data-title={t(title)}>
          {n === null || (!row.winners && key !== "submissions") ? (
            "—"
          ) : key === "rate" ? (
            <span className="rate-cell">{(n * 100).toFixed(1)}%</span>
          ) : (
            n.toLocaleString(i18n.language)
          )}
        </td>
      );
    });
  }
  return (
    <section className="panel results">
      <div className="panel-head">
        <h2>{t(years ? "byYear" : full ? "hackathons" : "recent")}</h2>
        {!full ? (
          <a className="text-link" href="#hackathons">
            {t("allRows")}
            <SymbolIcon name="arrow" />
          </a>
        ) : (
          !years && (
            <div className="filters">
              <input
                type="search"
                aria-label={t("searchEvents")}
                placeholder={t("searchEvents")}
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
              <select aria-label={t("year")} value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">{t("allYears")}</option>
                {[...new Set(rows.flatMap((r) => (r.startedOn ? [r.startedOn.slice(0, 4)] : [])))]
                  .sort()
                  .reverse()
                  .map((y) => (
                    <option key={y}>{y}</option>
                  ))}
              </select>
            </div>
          )
        )}
      </div>
      {!years && (
        <div className="phone-sort">
          <select
            aria-label={t("sort")}
            value={order}
            onChange={(e) => {
              setOrder(e.target.value as Order);
              setDesc(true);
            }}
          >
            <option value="startedOn">{t("date")}</option>
            {metrics.map(([k, title]) => (
              <option value={k} key={k}>
                {t(title)}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setDesc(!desc)}>
            {t(desc ? "descending" : "ascending")}
            <SymbolIcon name="sort" />
          </button>
        </div>
      )}
      <div className="scroll-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{t(years ? "year" : "eventName")}</th>
              {years ? <th scope="col">{t("allEvents")}</th> : column("startedOn", "date")}
              {metrics.map(([key, title]) => column(key, title))}
            </tr>
          </thead>
          <tbody>
            {years
              ? [...years].reverse().map((r) => (
                  <tr key={r.year}>
                    <th scope="row">{r.year ?? t("unknownYear")}</th>
                    <td>
                      {r.events} <span className="phone-only">{t("allEvents")}</span>
                    </td>
                    {cells(r)}
                  </tr>
                ))
              : entries.map((r, i) => (
                  <tr key={r.eventSlug}>
                    <th scope="row">
                      <a href={"#hackathons/" + r.eventSlug} className="event-name">
                        <span className={`gem gem-${i % 5}`} aria-hidden="true">
                          <svg
                            aria-hidden="true"
                            width="18"
                            height="20"
                            viewBox="0 0 18 22"
                            fill="currentColor"
                          >
                            <path d="M9 0 2 11l7 4 7-4ZM2 12.5 9 22l7-9.5-7 4Z" />
                            <path opacity=".45" fill="white" d="M9 0v15l7-4Zm0 16.5V22l7-9.5Z" />
                          </svg>
                        </span>
                        {r.name}
                      </a>
                    </th>
                    <td>{r.startedOn ? date.format(new Date(r.startedOn)) : "—"}</td>
                    {cells(r)}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!(years ?? entries).length && <p className="empty">{t("none")}</p>}
      <p className="caption">{t("rateNote")}</p>
    </section>
  );
}
