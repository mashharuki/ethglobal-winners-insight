import { execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { connect, migrate } from "@ewi/db";
import { readQuery } from "@ewi/db/query";
import { expect, it, vi } from "vitest";
import { createApiServer } from "../src/server.js";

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
      expect(await sponsor.json()).toMatchObject({ prizes: 2, projects: 1, events: 1 });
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
      // API_BASE_URL で Newman の接続先を起動中のテストサーバーに切り替える。
      await promisify(execFile)("pnpm", ["--filter", "@ewi/openapi", "test"], {
        env: { ...process.env, API_BASE_URL: baseUrl, API_EVENT_SLUG: "api2099" },
        timeout: 20000,
      });
    } finally {
      server.close();
      vi.unstubAllEnvs();
    }
  },
  30000,
);
