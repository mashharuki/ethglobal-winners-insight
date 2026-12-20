import { describe, expect, it } from "vitest";
import { readConfig } from "../../src/config/settings.js";
import { Throttle } from "../../src/fetch/throttle.js";
import { FakeClock } from "../helpers.js";

describe("Throttle", () => {
  it("2200ms 未満の間隔は作れない", () => {
    expect(() => new Throttle(1000)).toThrow(/2200ms 以上/);
  });

  it("連続で呼んでも開始の間隔を守る", async () => {
    const clock = new FakeClock();
    const t = new Throttle(2200, clock);
    const starts: number[] = [];
    await Promise.all([1, 2, 3].map(() => t.wait().then(() => starts.push(clock.now()))));
    expect(starts).toEqual([0, 2200, 4400]);
  });

  it("前回から十分あいていれば待たない", async () => {
    const clock = new FakeClock();
    const t = new Throttle(2200, clock);
    await t.wait();
    clock.t += 5000;
    await t.wait();
    expect(clock.sleeps).toEqual([]);
  });
});

describe("readConfig", () => {
  it("REQUEST_INTERVAL_MS は下限 2200 に切り上げる", () => {
    expect(readConfig({ REQUEST_INTERVAL_MS: "500" }).requestIntervalMs).toBe(2200);
    expect(readConfig({ REQUEST_INTERVAL_MS: "3000" }).requestIntervalMs).toBe(3000);
    expect(readConfig({}).requestIntervalMs).toBe(2200);
  });

  it("数値でなければ例外、空のキーは undefined", () => {
    expect(() => readConfig({ REQUEST_INTERVAL_MS: "fast" })).toThrow();
    expect(readConfig({ CONTEXT_DEV_API_KEY: "  " }).apiKey).toBeUndefined();
  });
});
