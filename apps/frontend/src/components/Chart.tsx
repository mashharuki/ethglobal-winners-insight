import type { ChatChart } from "@ewi/openapi";
import { useState } from "react";

const fmt = (n: number) => n.toLocaleString("ja-JP");
export function Chart({ chart }: { chart: ChatChart }) {
  // 初期表示はToolが選び、同じ集計を再推論なしで表とグラフに切り替える。
  const [display, setDisplay] = useState(chart.display);
  const bars = display === "bar";
  return (
    <figure className="chart-card">
      <figcaption>
        {chart.title}
        <button type="button" onClick={() => setDisplay(bars ? "table" : "bar")}>
          {bars ? "表で見る" : "グラフで見る"}
        </button>
      </figcaption>
      <table>
        <thead>
          <tr>
            <th scope="col">対象</th>
            <th scope="col">受賞 / 提出</th>
            <th scope="col">受賞率</th>
          </tr>
        </thead>
        <tbody>
          {chart.points.map(({ label, winners, submissions }) => {
            const rate = submissions ? (100 * winners) / submissions : null;
            return (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>
                  {fmt(winners)} / {fmt(submissions)}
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
      {chart.title.includes("キーワード") && (
        <p>
          受賞記録のある大会が対象です。題名・紹介文の英単語で集計し、複数の行に同じ作品を含む場合があります。5件未満は参考値です。
        </p>
      )}
    </figure>
  );
}
