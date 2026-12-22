import { expect, it } from "vitest";
import { PublicAnalysis, publicTags } from "../src/projects/public.js";

const score = {
  id: "abc12",
  event: "test",
  fingerprint: "a".repeat(64),
  model: "test",
  analyzed: "2026-01-01T00:00:00Z",
  input: 500,
  output: 200,
  technicality: null,
  originality: 5,
};

it("AWS 用の採点データは欠損値を残し、審査文や重複を拒否する", () => {
  const input = { action: "analysis", scores: [score] };
  expect(PublicAnalysis.parse(input)).toEqual(input);
  for (const scores of [
    [score, score],
    [{ ...score, review: "private" }],
    [{ ...score, technicality: 0 }],
    [],
  ]) {
    expect(PublicAnalysis.safeParse({ ...input, scores }).success).toBe(false);
  }
});

it("公開タイトルと紹介文からだけタグを決める", () => {
  const row = {
    id: "abc12",
    title: "Solidity",
    tagline: "AI and Solidity",
    detail: { description: "Rust" },
  };
  expect(publicTags(row)).toEqual([
    { id: row.id, kind: "tech", tag: "Solidity" },
    { id: row.id, kind: "theme", tag: "AI" },
  ]);
});
