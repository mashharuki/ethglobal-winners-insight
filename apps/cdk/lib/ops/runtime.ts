import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stackConfig } from "../../config/stack";

export const cfg = stackConfig.operations;
const root = resolve(__dirname, "../../../..");

// シェルを介さず引数を渡し、AWS の応答と対話用の出力を分離する。
export interface Runtime {
  aws<T>(...args: string[]): T;
  run(command: string, args: string[], env?: Record<string, string>): void;
  confirm(phrase: string): Promise<boolean>;
  log(message: string): void;
}

export function runtime(): Runtime {
  const env = {
    ...process.env,
    AWS_REGION: cfg.region,
    AWS_DEFAULT_REGION: cfg.region,
    AWS_PAGER: "",
    AWS_CLI_AUTO_PROMPT: "off",
  };
  return {
    aws<T>(...args: string[]): T {
      const result = spawnSync("aws", [...args, "--output", "json"], {
        env,
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(result.stderr.trim() || "AWS CLI が失敗しました");
      return JSON.parse(result.stdout.trim() || "null");
    },
    run(command, args, extra) {
      const result = spawnSync(command, args, {
        cwd: root,
        env: { ...env, ...extra },
        stdio: "inherit",
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(`${command} が失敗したため停止しました`);
    },
    async confirm(phrase) {
      // パイプや CI から確認文を流し込んで変更を実行できないよう、対話端末に限定する。
      if (!process.stdin.isTTY || !process.stdout.isTTY)
        throw new Error("対話可能な端末で実行してください");
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return (await rl.question(`続行する場合は「${phrase}」を入力 > `)) === phrase;
      } finally {
        rl.close();
      }
    },
    log: console.log,
  };
}
