import { type Material, MaterialSchema } from "@ewi/shared";
import { load } from "cheerio";
import { z } from "zod";
import { parseDetailMarkdown } from "../parse/parseDetail.js";

type Kind = Material["kind"];
type Get = (url: string) => Promise<string>;
type Rule = [Material["feature"], RegExp];
const code: Rule[] = [
  ["sdk_call", /\b(?:sdk|ethers|viem|publicClient|walletClient)\.\w+\s*\(/],
  [
    "contract_call",
    /\b(?:readContract|writeContract|simulateContract|callStatic\.\w+|contract\.\w+)\s*\(/,
  ],
  ["test_assertion", /\b(?:expect|assert\w*|assert\.\w+)\s*\(/],
];
const docs: Rule[] = [
  [
    "setup",
    /^#{1,5}\s+.*(?:installation|getting started|prerequisites|setup|インストール|環境構築)/i,
  ],
  ["run_command", /^\s*(?:\$ )?(?:pnpm|npm|yarn|bun) (?:run )?(?:dev|start|test)\b/],
  ["architecture", /^#{1,5}\s+.*(?:architecture|system design|アーキテクチャ|構成図)/i],
  ["limitations", /^#{1,5}\s+.*(?:limitations|known issues|制約|既知の問題)/i],
];
const slides: Rule[] = [
  ["problem", /\b(?:problem|pain points?|challenges?)\b|課題/i],
  ["demo", /\b(?:demo|walkthrough|demonstration)\b|デモ/i],
  ["results", /\b(?:results?|outcomes?|impact)\b|結果|成果/i],
];

function normalize(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
const metadata = z.object({ fork: z.boolean(), name: z.string() });
const head = z.object({ sha: z.string().regex(/^[a-f0-9]{40}$/) });
const tree = z.object({
  tree: z.array(z.object({ path: z.string(), type: z.string(), size: z.number().optional() })),
});

function classify(path: string): Kind | undefined {
  if (
    !/^[\w./-]+$/.test(path) ||
    path.split("/").some((p) => !p || p === "." || p === "..") ||
    /(?:^|\/)(?:node_modules|vendor|dist|generated|build|lib)\//i.test(path)
  )
    return;
  if (/(?:^|\/)(?:readme|architecture|installation|setup|limitations)\.md$/i.test(path))
    return "docs";
  if (/(?:^|\/)(?:slides|pitch|presentation)\.md$|\.(?:vtt|srt)$/i.test(path))
    return "presentation";
  if (/\.(?:jsx?|tsx?|sol|rs|py)$/i.test(path)) return "code";
}

type Findings = {
  match: (
    kind: Kind,
    rules: Rule[],
    line: string,
    url: string,
    locator: string,
    revision: string | null,
  ) => void;
  missing: (kind: Kind, status: Material["status"], url?: string) => void;
};

function inspectFile(
  kind: Kind,
  path: string,
  content: string,
  base: string,
  sha: string,
  match: Findings["match"],
) {
  const lines = content.split(/\r?\n/);
  let position = "";
  let slide = 1;
  for (const [i, line] of lines.entries()) {
    if (kind === "docs" && /^#{1,5} /.test(line)) position = `§ L${i + 1}`;
    if (kind === "presentation") {
      if (/^---\s*$/.test(line)) {
        position = "";
        slide++;
      }
      const time = /^(\d{2}:\d{2}(?::\d{2})?)[.,]\d+ --> /.exec(line);
      if (time) position = time[1] ?? "";
      if (!position && !/\.md$/i.test(path)) continue;
    }
    if (kind === "code" && /^\s*(?:\/\/|\/\*|\*|#)/.test(line)) continue;
    const rules = kind === "docs" ? docs : kind === "presentation" ? slides : code;
    if (kind === "presentation" && /\.md$/i.test(path)) position = `Slide ${slide}`;
    const locator = `${path}:${i + 1}${position ? ` ${position}` : ""}`;
    match(kind, rules, line, `${base}/blob/${sha}/${path}#L${i + 1}`, locator, sha);
  }
}

const testFile = /(?:^|[./_-])(?:tests?|spec|__tests__|t)(?:[./_-]|$)/i;
function priority(path: string) {
  if (testFile.test(path)) return 0;
  return /(?:contract|sdk|blockchain|wallet|viem|ethereum|\.sol$)/i.test(path) ? 1 : 2;
}

async function inspectRepository(
  text: string,
  name: string,
  get: Get,
  { match, missing }: Findings,
) {
  const links = [
    ...text.matchAll(
      /https:\/\/github\.com\/([a-z\d-]+)\/([\w.-]+)(?:\/(?:tree|blob|commit)\/([a-f0-9]{40})\b)?/gi,
    ),
  ];
  const candidates = links.filter((x) => name.length >= 3 && normalize(x[2] ?? "").includes(name));
  const repositories = new Set(
    candidates.map((x) => `${x[1]}/${x[2]}`.toLowerCase().replace(/\.git$/, "")),
  );
  // 別のリポジトリを恣意的に選ばない。同じ資料なら提出文の固定版を優先する。
  const link =
    repositories.size === 1 ? (candidates.find((x) => x[3]) ?? candidates[0]) : undefined;
  if (links.length && !link) {
    missing("code", "unrelated");
    missing("docs", "unrelated");
  }
  if (!link) return;
  const repo = `${link[1]}/${link[2]?.replace(/\.git$/, "")}`;
  const api = `https://api.github.com/repos/${repo}`;
  const base = `https://github.com/${repo}`;
  try {
    const info = metadata.parse(JSON.parse(await get(api)));
    if (info.fork || !normalize(info.name).includes(name)) {
      missing("code", "unrelated", base);
      missing("docs", "unrelated", base);
      return;
    }
    // 提出文に完全なコミット ID があれば、取得時点の HEAD より優先する。
    const sha =
      link[3]?.toLowerCase() ?? head.parse(JSON.parse(await get(`${api}/commits/HEAD`))).sha;
    const files = tree.parse(JSON.parse(await get(`${api}/git/trees/${sha}?recursive=1`))).tree;
    const budget = { code: 8, docs: 3, presentation: 2 };
    let tests = 0;
    // 実装本体とテストを優先し、設定ファイルで取得枠を消費しない。
    const ordered = files
      .filter(
        (x) =>
          x.type === "blob" && (x.size ?? 0) < 250000 && !/(?:\.config|\.d)\.[jt]s$/.test(x.path),
      )
      .sort((a, b) => priority(a.path) - priority(b.path) || a.path.length - b.path.length);
    for (const file of ordered) {
      const path = file.path;
      const kind = classify(path);
      if (kind === "code" && testFile.test(path) && tests++ >= 2) continue;
      if (!kind || budget[kind]-- <= 0) continue;
      try {
        const content = await get(`https://raw.githubusercontent.com/${repo}/${sha}/${path}`);

        inspectFile(kind, path, content, base, sha, match);
        missing(kind, "no_match", base);
      } catch {
        missing(kind, "unavailable", base);
      }
    }
  } catch {
    missing("code", "unavailable", base);
    missing("docs", "unavailable", base);
  }
}

async function inspectSlides(text: string, name: string, get: Get, { match, missing }: Findings) {
  const deck = /https:\/\/docs\.google\.com\/presentation\/d\/([\w-]+)/.exec(text);
  if (deck) {
    const base = `https://docs.google.com/presentation/d/${deck[1]}`;
    try {
      const $ = load(await get(`${base}/htmlpresent`));
      $("script,style,noscript").remove();
      const pages = $(".slide > section.slide-content");
      if (
        name.length < 3 ||
        !normalize(`${$("title").text()} ${pages.first().text().slice(0, 300)}`).includes(name)
      )
        missing("presentation", "unrelated", base);
      else {
        let linked = 0;
        pages.each((i, node) => {
          // 背景画像の URL は取得せず、公開スライドのページ ID だけを読む。
          const page = /[?&]pageid=([\w-]+)(?:&|\))/.exec($(node).attr("style") ?? "")?.[1];
          if (!page) return;
          linked++;
          // 本文中の一般的な単語への反応を減らし、短い見出しを対象にする。
          const body = $(node)
            .find("p")
            .map((_, p) => $(p).text().trim())
            .get()
            .filter((line) => line.length <= 60 && !/\b(?:no|without|not)\b/i.test(line))
            .join(" ");
          match(
            "presentation",
            slides,
            body,
            `${base}/edit#slide=id.${page}`,
            `Slide ${i + 1}`,
            null,
          );
        });
        missing("presentation", linked ? "no_match" : "unavailable", base);
      }
    } catch {
      missing("presentation", "unavailable", base);
    }
  } else if (
    /https:\/\/(?:www\.)?(?:youtube\.com\/watch\?|youtu\.be\/|loom\.com\/share\/|vimeo\.com\/\d)/.test(
      text,
    )
  ) {
    missing("presentation", "no_captions");
  }
}

export async function inspectMaterials(
  markdown: string,
  title: string,
  get: Get,
): Promise<Material[]> {
  const detail = parseDetailMarkdown(markdown);
  const text = [detail.description, detail.howItsMade].join("\n");
  const records = new Map<string, Material>();
  const pending = new Map<Kind, Material>();
  function missing(kind: Kind, status: Material["status"], url = "") {
    if (pending.has(kind) && status !== "unavailable") return;
    pending.set(kind, { kind, url, feature: "", revision: null, locator: "", status });
  }
  function match(
    kind: Kind,
    rules: Rule[],
    line: string,
    url: string,
    locator: string,
    revision: string | null,
  ) {
    for (const [feature, pattern] of rules) {
      if (
        kind === "code" &&
        (feature === "test_assertion") !== testFile.test(locator.split(":")[0] ?? "")
      )
        continue;
      if (pattern.test(line) && !records.has(feature)) {
        records.set(feature, {
          kind,
          feature,
          url,
          revision,
          locator: locator.slice(0, 300),
          status: "verified",
        });
      }
    }
  }
  const name = normalize(title);

  await inspectRepository(text, name, get, { match, missing });
  if (!pending.has("presentation") || pending.get("presentation")?.status === "no_match")
    await inspectSlides(text, name, get, { match, missing });
  const result = [...records.values()];
  for (const kind of ["code", "docs", "presentation"] as const) {
    if (result.some((r) => r.kind === kind)) continue;
    if (!pending.has(kind)) missing(kind, "missing");
    const row = pending.get(kind);
    if (row) result.push(row);
  }
  return MaterialSchema.array().parse(result);
}
