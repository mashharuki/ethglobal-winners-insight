import { expect, it, vi } from "vitest";
import { createResearch } from "../src/chat/service.js";

vi.mock("../src/db/queries.js", () => ({
  queries: {
    trends: async () => [
      { year: 2020, submissions: 421, winners: 0 },
      { year: 2021, submissions: 1203, winners: 276 },
    ],
  },
}));
it.each(["ja", "en"] as const)(
  "結果未反映の年を0%%とせず、グラフとモデル入力を分離する (%s)",
  async (language) => {
    const { db, artifacts } = createResearch(language);
    const result = await db.statistics("trends");
    expect(result).not.toHaveProperty("charts");
    expect(result).toMatchObject({
      rows: [
        {
          value: expect.stringContaining(language === "ja" ? "結果未反映" : "Results unavailable"),
        },
        { value: "22.9%" },
      ],
    });
    expect(artifacts().charts[0]?.points[0]).toMatchObject({ submissions: 421, winners: 0 });
  },
);
