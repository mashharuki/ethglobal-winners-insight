import { type Prize, type ProjectDetail, ProjectDetailSchema } from "@ewi/shared";

interface Heading {
  level: number;
  text: string;
  /** 見出し行の行番号 */
  line: number;
}

const PLACEMENT_RE = /\s+((?:\d+(?:st|nd|rd|th))\s+place)\s*$/i;
const LEADING_SYMBOLS_RE = /^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\s)+/u;

/**
 * 「Winner of」の 1 行を分解する。
 *   "1inch - Build an Aqua App 1st place"
 *     → sponsor: 1inch, prizeName: Build an Aqua App, placement: 1st place
 * スポンサー名は最初の " - " の前。区切りがない行は null（呼び出し側で未分解として残す）。
 */
export function parsePrizeLine(line: string): Prize | null {
  const raw = line
    .replace(/^\s*(?:#{1,6}|[-*])\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return null;

  const sep = raw.indexOf(" - ");
  if (sep <= 0) return null;
  const sponsor = raw.slice(0, sep).trim();
  let rest = raw.slice(sep + 3).trim();

  let placement: string | null = null;
  const m = PLACEMENT_RE.exec(rest);
  if (m?.[1]) {
    placement = m[1].toLowerCase();
    rest = rest.slice(0, m.index).trim();
  }
  const prizeName = rest.replace(LEADING_SYMBOLS_RE, "").trim();
  if (!sponsor || !prizeName) return null;

  return {
    sponsor,
    prizeName,
    placement,
    isFinalist: sponsor.toLowerCase() === "ethglobal" && /finalist/i.test(prizeName),
    raw,
  };
}

function collectHeadings(lines: string[]): Heading[] {
  const headings: Heading[] = [];
  lines.forEach((line, i) => {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (m?.[1] && m[2] !== undefined) {
      headings.push({ level: m[1].length, text: m[2].trim(), line: i });
    }
  });
  return headings;
}

const norm = (s: string) => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();

/** 見出しの直後から、同じかそれより上の階層の見出しが来るまでの本文行。 */
function sectionBody(lines: string[], headings: Heading[], target: Heading): string[] {
  const next = headings.find((h) => h.line > target.line && h.level <= target.level);
  const end = next ? next.line : lines.length;
  return lines.slice(target.line + 1, end);
}

/** 本文から、ページ装飾の画像行と区切り線を落として段落にまとめる。 */
function cleanProse(body: string[]): string | null {
  const kept: string[] = [];
  for (const line of body) {
    const t = line.trim();
    if (/^!\[[^\]]*\]\([^)]*\)/.test(t)) {
      // 説明文の後ろにページの背景画像が続くので、そこで打ち切る
      if (/background image/i.test(t)) break;
      continue;
    }
    if (/^-{3,}$/.test(t)) continue;
    kept.push(line.replace(/\s+$/, ""));
  }
  const text = kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || null;
}

/**
 * 詳細ページの Markdown（Context.dev の Scrape、mainContentOnly）を分解する。
 * 見出しの並びは次の形を前提にしている:
 *   ## <作品名>
 *   ### Created At      → [大会名](https://ethglobal.com/events/<slug>)
 *   ### Winner of       → #### <スポンサー> - <賞名> <順位>（受賞作のみ）
 *   ### Project Description
 *   ### How it's Made
 */
export function parseDetailMarkdown(markdown: string): ProjectDetail {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const headings = collectHeadings(lines);
  const find = (name: string, level = 3) =>
    headings.find((h) => h.level === level && norm(h.text) === norm(name));

  const createdAt = find("Created At");

  // 作品名は「Created At」の直前にある h2
  let title: string | null = null;
  if (createdAt) {
    const h2s = headings.filter((h) => h.level === 2 && h.line < createdAt.line);
    title = h2s.at(-1)?.text ?? null;
  }

  let eventName: string | null = null;
  let eventSlug: string | null = null;
  if (createdAt) {
    const body = sectionBody(lines, headings, createdAt).join("\n");
    const link =
      /\[([^\]]+)\]\((?:https?:\/\/(?:www\.)?ethglobal\.com)?\/events\/([a-z0-9-]+)[^)]*\)/i.exec(
        body,
      );
    if (link?.[1] && link[2]) {
      eventName = link[1].trim();
      eventSlug = link[2].toLowerCase();
    }
  }

  const prizes: Prize[] = [];
  const unparsedPrizeLines: string[] = [];
  const winnerOf = find("Winner of");
  if (winnerOf) {
    for (const h of headings) {
      if (h.line <= winnerOf.line) continue;
      if (h.level <= winnerOf.level) break;
      const prize = parsePrizeLine(h.text);
      if (prize) prizes.push(prize);
      else unparsedPrizeLines.push(h.text);
    }
    // 見出しではなく箇条書きで出てくる場合にも備える
    if (prizes.length === 0 && unparsedPrizeLines.length === 0) {
      for (const line of sectionBody(lines, headings, winnerOf)) {
        if (!/^\s*[-*]\s+/.test(line)) continue;
        const prize = parsePrizeLine(line);
        if (prize) prizes.push(prize);
        else unparsedPrizeLines.push(line.trim());
      }
    }
  }

  const desc = find("Project Description");
  const how = find("How it's Made");

  return ProjectDetailSchema.parse({
    title,
    eventName,
    eventSlug,
    prizes,
    unparsedPrizeLines,
    description: desc ? cleanProse(sectionBody(lines, headings, desc)) : null,
    howItsMade: how ? cleanProse(sectionBody(lines, headings, how)) : null,
  });
}
