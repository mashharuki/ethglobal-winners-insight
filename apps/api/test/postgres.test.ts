import { execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { connect, migrate } from "@ewi/db";
import { readQuery } from "@ewi/db/query";
import { expect, it, vi } from "vitest";
import { queries } from "../src/db/queries.js";
import { handleRequest } from "../src/handler.js";
import { createApiServer } from "../src/http/server.js";

const url = process.env.DATABASE_URL_TEST;
it.skipIf(!url)(
  "配布用 Lambda と PostgreSQL を Postman コレクションで検証する",
  async () => {
    if (!url) throw new Error("テスト用DBが必要です");
    const client = connect(url);
    await client.connect();
    try {
      await migrate(client);
      await client.query(readQuery("test/api-fixture"));
    } finally {
      await client.end();
    }
    // 開発環境に ARN が設定されていても、テストでは必ず使い捨て DB に接続する。
    vi.stubEnv("DATABASE_SECRET_ARN", undefined);
    vi.stubEnv("DATABASE_URL", url);
    // 配布物から直接読み込み、集計 SQL の同梱漏れやパスのずれも検出する。
    const bundle = "../dist/api/src/index.mjs";
    const { handler } = await import(/* @vite-ignore */ bundle);
    const server = createApiServer(handler);
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const addr = server.address();
      if (!addr || typeof addr === "string") throw new Error("ポートの取得に失敗しました");
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      const summary = async (slug: string) =>
        (await fetch(`${baseUrl}/v1/events/${slug}/summary`)).json();
      expect(await summary("api2099")).toEqual({
        eventSlug: "api2099",
        submissions: 3,
        winners: 2,
        finalists: 1,
        multiPrizeWinners: 1,
        sponsors: [{ sponsor: "API Lab", projects: 1, prizes: 2 }],
      });
      expect(await summary("empty2099")).toEqual({
        eventSlug: "empty2099",
        submissions: 0,
        winners: 0,
        finalists: 0,
        multiPrizeWinners: 0,
        sponsors: [],
      });
      const get = (url: string) => fetch(`${baseUrl}/v1/${url}`);
      const search = await get(
        "projects?eventSlug=api2099&sponsorId=api-lab&isWinner=true&q=API0&limit=1",
      );
      expect(await search.json()).toMatchObject({ total: 1, items: [{ id: "api01" }] });
      const page = await get("projects?eventSlug=api2099&limit=1&offset=3");
      expect(await page.json()).toEqual({ total: 3, limit: 1, offset: 3, items: [] });
      const finalist = await get("projects?eventSlug=api2099&isFinalist=true");
      expect(await finalist.json()).toMatchObject({ total: 1, items: [{ id: "api02" }] });
      const detail = await get("projects/api01");
      expect(await detail.json()).toMatchObject({
        id: "api01",
        prizes: [{ prizeName: "A" }, { prizeName: "B" }],
      });
      const sponsor = await get("sponsors/api-lab/summary");
      expect(await sponsor.json()).toMatchObject({
        prizes: 2,
        projects: 1,
        events: 1,
        breakdown: [{ awardNames: ["A", "B"] }],
      });
      for (const path of ["projects/xxxxx", "sponsors/missing-id/summary"]) {
        expect((await get(path)).status).toBe(404);
      }
      for (const filter of [
        "limit=101",
        "offset=-1",
        "q=%20",
        "isWinner=yes",
        "sponsorId=!",
        "limit=1.5",
      ]) {
        expect((await get(`projects?${filter}`)).status).toBe(400);
      }
      const tagged = await get("projects?tag=infra&eventSlug=api2099");
      expect(await tagged.json()).toMatchObject({ total: 1, items: [{ id: "api01" }] });
      expect(await (await get("tags")).json()).toContainEqual({
        kind: "tech",
        tag: "infra",
        projects: 1,
      });
      const chat = (question: string, language?: string) =>
        fetch(`${baseUrl}/v1/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, language }),
        });
      expect((await chat("overall", "fr")).status).toBe(400);
      const english = await (await chat("How have win rates changed by year?", "en")).json();
      expect(english.charts[0]).toMatchObject({ kind: "years", title: "Win rate by year" });
      expect(
        (await (await chat("Which events had the most winners?", "en")).json()).answer,
      ).toContain("Top five events");
      expect((await (await chat("overall")).json()).answer).toContain("受賞率");
      expect((await chat("  ")).status).toBe(400);
      expect((await chat("a".repeat(301))).status).toBe(400);
      expect((await (await chat("技術難易度と受賞率の関係は？")).json()).rows).toEqual([]);
      const routeKey = "POST /v1/chat";
      const question = "この大会の受賞作品は？";
      expect(
        (
          await handleRequest({
            routeKey,
            body: JSON.stringify({ question, history: ["a", "b", "c"] }),
          })
        ).statusCode,
      ).toBe(400);
      const response = await handleRequest(
        { routeKey, body: JSON.stringify({ question, history: ["api2099"] }) },
        async (q, history, db) => {
          expect(q).toBe(question);
          expect(history).toEqual(["api2099"]);
          expect(await db.lookup("events", "API")).toMatchObject({
            items: [{ eventSlug: "api2099" }],
          });
          expect(await db.event("api2099")).toMatchObject({ winners: 2 });
          expect(
            await db.projects({ eventSlug: "api2099", winner: true, tag: "infra" }),
          ).toMatchObject({ total: 1, items: [{ id: "api01" }] });
          expect(await db.project("api01")).toMatchObject({ id: "api01" });
          expect(await db.statistics("overall")).toHaveProperty("answer");
          await db.rates({
            eventSlug: "api2099",
            terms: ["API01", "api01", "api"],
            display: "bar",
          });
          expect(
            await db.rates({ eventSlug: "empty2099", terms: ["api"], display: "table" }),
          ).toHaveProperty("message");
          return "分析結果";
        },
      );
      expect(JSON.parse(response.body)).toMatchObject({
        answer: "分析結果",
        charts: [
          {
            display: "bar",
            points: [
              { label: "全体", submissions: 3, winners: 2 },
              { label: "api01", submissions: 1, winners: 1 },
              { label: "api", submissions: 0, winners: 0 },
            ],
          },
        ],
        rows: [{ url: "https://ethglobal.com/showcase/test-api01" }],
      });
      const seed = connect(url);
      await seed.connect();
      try {
        await seed.query(readQuery("test/compare"));
        await seed.query(readQuery("test/periods"));
        await seed.query(readQuery("test/evidence"));
      } finally {
        await seed.end();
      }
      const analysis = await (await get("dashboard/summary?includeInsights=true")).json();
      expect(analysis.insights).toMatchObject({
        difficulty: [
          { label: "2", sample: 5, positive: 1 },
          { label: "5", sample: 5, positive: 5 },
        ],
        originality: [
          { label: "Alpha", sample: 5, positive: 4 },
          { label: "Beta", sample: 5, positive: 3 },
        ],
      });
      expect(JSON.stringify(analysis)).not.toContain("private-note");
      expect(await (await get("dashboard/summary")).json()).not.toHaveProperty("insights");
      expect((await get("dashboard/summary?includeInsights=bad")).status).toBe(400);
      const difficulty = await (await chat("難易度が高いほど受賞する？")).json();
      expect(difficulty.rows.map((r: { value: string }) => r.value)).toEqual(["20.0%", "100.0%"]);
      const novelty = await (await chat("どのスポンサーが独自性を重視している？")).json();
      expect(novelty.rows.map((r: { value: string }) => r.value)).toEqual(["80.0%", "60.0%"]);
      expect(JSON.stringify(novelty)).not.toContain("private-note");
      // API_BASE_URL で Newman の接続先を起動中のテストサーバーに切り替える。
      await promisify(execFile)("pnpm", ["--filter", "@ewi/openapi", "test"], {
        env: { ...process.env, API_BASE_URL: baseUrl, API_EVENT_SLUG: "api2099" },
        timeout: 20000,
      });

      const toolsBundle = "../dist/tools/src/index.mjs";
      const { handler: tool } = await import(/* @vite-ignore */ toolsBundle);
      const { review } = await tool({
        name: "review",
        language: "ja",
        request: { terms: ["NFT", "wallet"], kinds: ["presentation"], event: "api2099" },
      });
      expect(review.mode).toBe("hold");
      expect(review.report.answer).toContain("受賞作 2 件中 1 件を確認");
      expect(review.report.rows).toMatchObject([{ detail: "Slide 2" }, { value: "Base" }]);
      expect(review.report.answer).toContain("90日以内の関連見出しなし");
      const analyst = vi.fn(async () => "Demo [M1]");
      const local = await handleRequest(
        {
          routeKey,
          body: JSON.stringify({ question: "event:api2099 sponsor:api-lab のプレゼン" }),
        },
        analyst,
      );
      expect(JSON.parse(local.body).answer).toContain("受賞作 1 件中 1 件を確認");
      expect(analyst).toHaveBeenCalledOnce();

      const terms = ["PeriodToken", "periodtoken", "PeriodDemo"];
      const { current, previous } = await queries.periodRates(terms);
      expect(current[0]?.label).toBe("全体");
      expect(current.slice(1)).toEqual([
        { label: "periodtoken", submissions: 2, winners: 1 },
        { label: "perioddemo", submissions: 1, winners: 1 },
      ]);
      expect(previous.slice(1)).toEqual([
        { label: "periodtoken", submissions: 1, winners: 1 },
        { label: "perioddemo", submissions: 1, winners: 1 },
      ]);
      expect((await queries.topicRates(undefined, terms))[1]).toEqual({
        label: "periodtoken",
        submissions: 6,
        winners: 5,
      });
    } finally {
      server.close();
      vi.unstubAllEnvs();
    }
  },
  30000,
);
