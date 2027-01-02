import { afterEach, expect, it, vi } from "vitest";
import { listCloud, removeCloud, saveCloud } from "../src/api/history";

afterEach(() => vi.unstubAllGlobals());
const id = crypto.randomUUID();
const turns = [{ id: 1, question: "Tell me more", stopped: true }];
it("認証済みの履歴だけをページ送りし、所有者をリクエスト本文に含めない", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ items: [], cursor: id }))
    .mockResolvedValueOnce(Response.json({ items: [{ id, turns, updated: 1, version: 2 }] }));
  vi.stubGlobal("fetch", fetch);
  expect(await listCloud("test")).toEqual([{ id, turns, updated: 1, version: 2 }]);
  const [path, request] = fetch.mock.calls[1] ?? [];
  expect(path).toMatch(/\/v1\/chat\/history$/);
  expect(request.headers.Authorization).toBe("Bearer test");
  expect(JSON.parse(request.body)).toEqual({ action: "list", cursor: id });
});
it("更新競合時は勝手に上書きせず、削除時にも取得した版を送る", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ version: 1 }))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ deleted: true }));
  vi.stubGlobal("fetch", fetch);
  expect(await saveCloud("test", id, turns)).toBe(1);
  await expect(saveCloud("test", id, turns, 1)).rejects.toMatchObject({ status: 409 });
  await removeCloud("test", id, 1);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(JSON.parse(fetch.mock.calls[2]?.[1].body)).toEqual({ action: "delete", id, version: 1 });
});
