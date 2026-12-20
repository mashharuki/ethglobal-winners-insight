import { expect, it, vi } from "vitest";
import { getSummary } from "../src/db/queries.js";
import { handler } from "../src/handler.js";

// DB の応答を固定し、入力検証と HTTP ステータスの判定を単独で検証する。
vi.mock("../src/db/queries.js", () => ({ getSummary: vi.fn() }));
it.each([undefined, "", "../abc", "a".repeat(101), "a' or true"])(
  "不正な slug %s は DB に渡さない",
  async (eventSlug) => {
    const result = await handler({
      routeKey: "GET /v1/events/{eventSlug}/summary",
      pathParameters: { eventSlug },
    });
    expect(result.statusCode).toBe(400);
    expect(getSummary).not.toHaveBeenCalled();
  },
);
it("未登録の大会を区別する", async () => {
  vi.mocked(getSummary).mockResolvedValueOnce(undefined);
  const result = await handler({
    routeKey: "GET /v1/events/{eventSlug}/summary",
    pathParameters: { eventSlug: "unknown" },
  });
  expect(result.statusCode).toBe(404);
  expect(JSON.parse(result.body).code).toBe("EVENT_NOT_FOUND");
});
it("DB エラーの内容を利用者やログに出さない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    vi.mocked(getSummary).mockRejectedValueOnce(new Error("private-details"));
    const result = await handler({
      routeKey: "GET /v1/events/{eventSlug}/summary",
      pathParameters: { eventSlug: "testville2099" },
    });
    expect(result.statusCode).toBe(500);
    expect(result.body).not.toContain("private-details");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-details");
  } finally {
    log.mockRestore();
  }
});
