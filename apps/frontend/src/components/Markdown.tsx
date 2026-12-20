import type { ChatChart } from "@ewi/openapi";
import { useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { placeCharts } from "../utils/chartTables";
import { Chart } from "./Chart";

// モデル出力のHTML・画像・リンクを無効化し、出典はAPIが確認した作品だけを別枠で表示する。
const elements = [
  "p",
  "strong",
  "em",
  "del",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ol",
  "ul",
  "li",
  "blockquote",
  "code",
  "pre",
  "br",
  "figure",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

export function AnswerText({ text, charts }: { text: string; charts?: ChatChart[] }) {
  // 親の再描画時も、ユーザーが選んだ表・グラフの表示状態を維持する。
  const components = useMemo<Components>(
    () => ({
      // placeCharts が付けた番号を使い、数値は API から届いた集計結果を参照する。
      figure: ({ node }) => {
        const index = node?.properties.dataChartIndex;
        const chart = typeof index === "number" ? charts?.[index] : undefined;
        return chart ? <Chart chart={chart} /> : null;
      },
    }),
    [charts],
  );
  return (
    <div className="markdown">
      <Markdown
        skipHtml
        allowedElements={elements}
        unwrapDisallowed
        remarkPlugins={[remarkGfm]}
        components={components}
        rehypePlugins={charts?.length ? [[placeCharts, charts]] : []}
      >
        {text}
      </Markdown>
    </div>
  );
}
