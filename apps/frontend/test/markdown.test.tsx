import type { ChatChart } from "@ewi/openapi";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AnswerText } from "../src/components/Markdown";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
const chart: ChatChart = {
  title: "Tokyo",
  display: "bar",
  kind: "topics",
  points: [
    { label: "Overall", submissions: 310, winners: 201 },
    { label: "ai", submissions: 15, winners: 11 },
  ],
};
const table = `| Keyword | Submissions | Winners | Win Rate |
|---|---:|---:|---:|
| **AI** | 15 | 11 | **73.3 %** |
| **Overall** | 310 | 201 | **64.8 %** |`;
function render(text: string, charts?: ChatChart[]) {
  return renderToStaticMarkup(<AnswerText text={text} charts={charts} />);
}
it("英語の表を同じ位置のグラフに置き換え、同じ表が再登場しても重複させない", () => {
  const html = render(`Before\n\n${table}\n\nAfter\n\n${table}`, [chart]);
  expect(html.match(/<table/g)).toHaveLength(1);
  expect(html).toMatch(/Before.*chart-card.*After/s);
  expect(html).not.toContain("Keyword");
});
it("日本語の表で列の順番や全角記号が違っても対応する", () => {
  const html = render("|年|受賞率|受賞 / 提出|\n|---|---|---|\n|2023年|64.8％|201 / 310|", [
    { ...chart, display: "table", points: [{ label: "2023年", submissions: 310, winners: 201 }] },
  ]);
  expect(html.match(/<table/g)).toHaveLength(1);
  expect(html).toContain("chart-card");
});
it("ストリーミング中などグラフがない場合は表を残す", () => {
  expect(render(table)).toContain("Keyword");
});
it.each([
  table.replace("73.3", "74.3"),
  table.replace("Keyword", "Other"),
  table.replace("AI", "Overall"),
  table.replace("Winners", "Notes"),
])("一致しない表は残す (%#)", (other) => {
  const html = render(other, [chart]);
  expect(html.match(/<table/g)).toHaveLength(2);
});
it("複数グラフと別の表を同じ回答内で保持する", () => {
  const html = render(table + "\n\n|Idea|Notes|\n|---|---|\n|Wallet|Keep|", [
    chart,
    { ...chart, title: "More", points: [chart.points[0]] },
  ]);
  expect(html.match(/<table/g)).toHaveLength(3);
  expect(html).toContain("Keep");
  expect(html).toContain("More");
});

it("年別の受賞記録がない場合だけ率を未確定とし、テーマ別の0%は残す", () => {
  const points = [{ label: "2020", submissions: 421, winners: 0 }];
  const annual = render("trend", [{ ...chart, kind: "years", points }]);
  expect(annual).toContain("— / 421");
  expect(annual).not.toContain("0.0%");
  expect(render("topic", [{ ...chart, points }])).toContain("0.0%");
});
