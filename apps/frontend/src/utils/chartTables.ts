import type { ChatChart, ChatPoint } from "@ewi/openapi";
import type { Element, Root, RootContent } from "hast";

// Markdown の太字・改行・全角記号を取り除いてから、セルの値を照合する。
function text(node: RootContent): string {
  if (node.type === "text") return node.value;
  return node.type === "element" ? node.children.map(text).join("") : "";
}
function normalize(s: string) {
  return s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}
function children(node: Element) {
  return node.children.filter((child): child is Element => child.type === "element");
}

function column(name: string) {
  const key = name.replace(/[\s()%]/g, "");
  if (
    /^(keyword|topic|theme|group|year|category|対象|テーマ|キーワード|開催年|年|年度|分類)$/.test(
      key,
    )
  )
    return "label";
  if (
    /^(submissions?|submitted|entered|projects?|total|totalprojects|totalsubmissions|提出数|提出作品数?|応募数|作品数|総数|合計)$/.test(
      key,
    )
  )
    return "submissions";
  if (/^(winners?|wins|won|winningprojects|受賞数|受賞作品数?|受賞)$/.test(key)) return "winners";
  if (/^(winrate|awardrate|winningrate|受賞率)$/.test(key)) return "rate";
  if (
    /^(won\/entered|winners?\/submissions?|winners?\/total|受賞数?\/提出数?|受賞作品\/提出作品)$/.test(
      key,
    )
  )
    return "ratio";
  return undefined;
}

function sameValue(key: ReturnType<typeof column>, cell: string, point: ChatPoint) {
  if (key === "label") return cell === normalize(point.label);
  const value = cell.replace(/[\s,]/g, "");
  if (key === "rate") {
    if (!point.submissions) return ["—", "-", "n/a", "集計対象なし", "nodata"].includes(value);
    const rate = Number(((100 * point.winners) / point.submissions).toFixed(1));
    return /^\d+(\.\d+)?%?$/.test(value) && Number(value.replaceAll("%", "")) === rate;
  }
  if (key === "ratio") return value === `${point.winners}/${point.submissions}`;
  return key !== undefined && value === String(point[key]);
}

function matchingChart(table: Element, charts: ChatChart[]) {
  const [header, ...rows] = children(table)
    .flatMap(children)
    .map((tr) => children(tr).map((cell) => normalize(text(cell))));
  if (!header || !rows.length) return -1;
  const keys = header.map(column);
  // 未知の列には独自情報がある可能性がある。列と行の対応が明確な場合だけ置き換える。
  if (
    !keys.includes("label") ||
    keys.includes(undefined) ||
    new Set(keys).size !== keys.length ||
    keys.length < 2
  )
    return -1;
  return charts.findIndex((chart) => {
    const points = new Map(chart.points.map((p) => [normalize(p.label), p]));
    if (rows.length !== chart.points.length || points.size !== rows.length) return false;
    return rows.every((row) => {
      const label = row[keys.indexOf("label")];
      const point = points.get(label);
      if (!point || row.length !== keys.length) return false;
      // 照合済みの項目を取り除き、同じ行が2回現れて別の項目が欠けた表を除外する。
      points.delete(label);
      return row.every((cell, i) => sameValue(keys[i], cell, point));
    });
  });
}

// 表の位置を保ったまま、DB由来のグラフを差し込む。対応する表がないグラフは末尾に残す。
export function placeCharts(charts: ChatChart[]) {
  return (tree: Root) => {
    // 同じ集計が本文に何度出ても、グラフは最初に一致した位置にだけ表示する。
    const placed = new Set<number>();
    function figure(index: number): Element {
      placed.add(index);
      return {
        type: "element",
        tagName: "figure",
        properties: { dataChartIndex: index },
        children: [],
      };
    }
    const output: RootContent[] = [];
    for (const node of tree.children) {
      const index =
        node.type === "element" && node.tagName === "table" ? matchingChart(node, charts) : -1;
      if (index < 0) output.push(node);
      else if (!placed.has(index)) output.push(figure(index));
    }
    charts.forEach((_, i) => {
      if (!placed.has(i)) output.push(figure(i));
    });
    tree.children = output;
  };
}
