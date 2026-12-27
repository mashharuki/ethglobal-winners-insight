import type { ChatAnswer, ChatRow } from "@ewi/openapi";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./Icon";
import { AnswerText } from "./Markdown";

function trusted(row: ChatRow) {
  const url = row.url ?? "";
  if (row.sourceType === "announcement")
    return /^https:\/\/(?:blog\.ethereum\.org\/(?:en\/)?\d{4}\/\d{2}\/\d{2}|www\.base\.org\/blog)\/[a-z0-9_-]+$/i.test(
      url,
    );
  if (row.sourceType)
    return (
      /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\/[0-9a-f]{40}\/[\w./-]+#L\d+$/.test(url) ||
      (row.sourceType === "presentation" &&
        /^https:\/\/docs\.google\.com\/presentation\/d\/[\w-]+\/edit#slide=id\.[\w.-]+$/.test(url))
    );
  return /^https:\/\/ethglobal\.com\/showcase\/[\w-]+$/.test(url);
}
export function Answer({ result }: { result: ChatAnswer }) {
  const { t } = useTranslation();
  const [copy, setCopy] = useState<"copyText" | "copied" | "copyFailed">("copyText");
  useEffect(() => {
    if (copy === "copyText") return;
    const timer = setTimeout(() => setCopy("copyText"), 2500);
    return () => clearTimeout(timer);
  }, [copy]);
  async function copyText() {
    try {
      // 見出しや箇条書きを貼り付け先でも使えるよう、回答本文の Markdown をそのままコピーする。
      await navigator.clipboard.writeText(result.answer);
      setCopy("copied");
    } catch {
      setCopy("copyFailed");
    }
  }
  // 年別集計の行はグラフと重複するため省き、作品リンクを含む検索結果はグラフと併記する。
  return (
    <>
      <AnswerText text={result.answer} charts={result.charts} />
      {result.rows.some((x) => x.url) && <p>{t("sources")}</p>}
      {result.rows.length > 0 && (!result.charts?.length || result.rows.some((x) => x.url)) && (
        <dl>
          {result.rows.map((x) => (
            <div key={x.label + x.url}>
              <dt>
                {trusted(x) ? (
                  <a href={x.url} target="_blank" rel="noreferrer">
                    {x.label} ↗
                  </a>
                ) : (
                  x.label
                )}
              </dt>
              <dd>
                {x.value}
                {x.publishedOn && <time dateTime={x.publishedOn}> · {x.publishedOn}</time>}
                <small>{x.detail}</small>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p>{result.note}</p>
      <button className="copy-answer" type="button" onClick={copyText}>
        <Icon path={copy === "copied" ? "M5 12l4 4L19 6" : "M9 9h11v12H9zM5 16H3V3h12v2"} />
        <span aria-live="polite">{t(copy)}</span>
      </button>
    </>
  );
}
