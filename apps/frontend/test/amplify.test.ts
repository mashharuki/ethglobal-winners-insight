import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

// 本番用と同じ入口を別プロセスで実行し、テスト側の環境変数や .env に依存させない。
function validate(base?: string) {
  return spawnSync(process.execPath, ["scripts/check-amplify.mjs"], {
    env: base === undefined ? {} : { VITE_API_BASE_URL: base },
    encoding: "utf8",
  });
}

it("CDK の API 接続先は末尾のスラッシュの有無にかかわらず受け付ける", () => {
  for (const suffix of ["", "/"]) {
    expect(validate("https://api.example.invalid" + suffix).status).toBe(0);
  }
});

it("未設定、形式不正、認証情報、クエリ、API パスの重複を公開前に検出する", () => {
  for (const value of [
    undefined,
    "https:example.invalid",
    "http://example.invalid",
    "https://user:secret@example.invalid",
    "https://example.invalid?key=secret",
    "https://example.invalid/#projects",
    "https://example.invalid/v1/",
  ]) {
    const result = validate(value);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("VITE_API_BASE_URL");
    expect(result.stderr).not.toContain("secret");
  }
});
