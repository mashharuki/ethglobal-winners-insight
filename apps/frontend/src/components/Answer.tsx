import type { ChatAnswer } from "@ewi/openapi";
import { useTranslation } from "react-i18next";
import { Chart } from "./Chart";
import { AnswerText } from "./Markdown";
export function Answer({ result }: { result: ChatAnswer }) {
  const { t } = useTranslation();
  // 年別集計の行はグラフと重複するため省き、作品リンクを含む検索結果はグラフと併記する。
  return (
    <>
      <AnswerText text={result.answer} />
      {result.charts?.map((chart) => (
        <Chart key={JSON.stringify(chart)} chart={chart} />
      ))}
      {result.rows.some((x) => x.url) && <p>{t("sources")}</p>}
      {result.rows.length > 0 && (!result.charts?.length || result.rows.some((x) => x.url)) && (
        <dl>
          {result.rows.map((x) => (
            <div key={x.url ?? x.label}>
              <dt>
                {x.url?.startsWith("https://ethglobal.com/showcase/") ? (
                  <a href={x.url} target="_blank" rel="noreferrer">
                    {x.label} ↗
                  </a>
                ) : (
                  x.label
                )}
              </dt>
              <dd>
                {x.value}
                <small>{x.detail}</small>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p>{result.note}</p>
    </>
  );
}
