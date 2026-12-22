import { main } from "../lib/ops/commands";
import { runtime } from "../lib/ops/runtime";

main(runtime(), process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : "AWS コマンドに失敗しました");
  process.exitCode = 1;
});
