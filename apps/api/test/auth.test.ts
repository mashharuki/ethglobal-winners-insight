import { afterEach, expect, test, vi } from "vitest";
import { authorized } from "../src/chat/auth.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
test("クライアント・発行元・用途・期限を検証し、Cognito が拒否したトークンは通さない", async () => {
  vi.stubEnv("CHAT_CLIENT_ID", "app");
  vi.stubEnv("CHAT_POOL_ID", "pool");
  vi.stubEnv("AWS_REGION", "ap-northeast-1");
  const claims = {
    username: "alice",
    sub: "alice-id",
    client_id: "app",
    token_use: "access",
    exp: Date.now() / 1000 + 60,
    iss: "https://cognito-idp.ap-northeast-1.amazonaws.com/pool",
  };
  const bearer = (changes: object) =>
    `Bearer x.${Buffer.from(JSON.stringify({ ...claims, ...changes })).toString("base64url")}.y`;
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(await authorized()).toBe(false);
  for (const changes of [{ token_use: "id" }, { exp: 0 }, { iss: "other" }, { client_id: "other" }])
    expect(await authorized(bearer(changes))).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  fetch
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(
      Response.json({ Username: "alice", UserAttributes: [{ Name: "sub", Value: "alice-id" }] }),
    );
  expect(await authorized(bearer({}))).toBe(false);
  expect(await authorized(bearer({}))).toBe("alice-id");
  fetch.mockResolvedValueOnce(
    Response.json({ Username: "alice", UserAttributes: [{ Name: "sub", Value: "bob-id" }] }),
  );
  expect(await authorized(bearer({}))).toBe(false);
});
