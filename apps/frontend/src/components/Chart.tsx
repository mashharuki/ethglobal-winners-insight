import type { ChatChart } from "@ewi/openapi";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export function Chart({ chart }: { chart: ChatChart }) {
  const { t, i18n } = useTranslation();
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  // 初期表示はToolが選び、同じ集計を再推論なしで表とグラフに切り替える。
  const [display, setDisplay] = useState(chart.display);
  const bars = display === "bar";
  return (
    <figure className="chart-card">
      <figcaption>
        {chart.title}
        <button type="button" onClick={() => setDisplay(bars ? "table" : "bar")}>
          {t(bars ? "table" : "chart")}
        </button>
      </figcaption>
      <table>
        <thead>
          <tr>
            <th scope="col">{t("group")}</th>
            <th scope="col">{t("counts")}</th>
            <th scope="col">{t("rate")}</th>
          </tr>
        </thead>
        <tbody>
          {chart.points.map(({ label, winners, submissions }) => {
            // 年全体の受賞記録がない場合は未確定。個別テーマの受賞ゼロとは区別する。
            const missing = chart.kind === "years" && !winners;
            const rate = submissions && !missing ? (100 * winners) / submissions : null;
            return (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>
                  {missing ? "—" : fmt(winners)} / {fmt(submissions)}
                </td>
                <td>
                  {rate === null ? (
                    "—"
                  ) : (
                    <>
                      {bars && (
                        <span className="track" aria-hidden="true">
                          <span style={{ width: `${rate}%` }} />
                        </span>
                      )}
                      {rate.toFixed(1)}%
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {chart.kind === "years" && chart.points.some((p) => !p.winners) && <p>{t("rateNote")}</p>}
      {chart.kind === "topics" && <p>{t("caveat")}</p>}
    </figure>
  );
}
