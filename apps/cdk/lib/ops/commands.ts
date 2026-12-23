import { stackConfig as c } from "../../config/stack";
import { cost } from "./cost";
import { checkOwnership, inventory, output, showResources } from "./inventory";
import { deploy, destroy, seed } from "./lifecycle";
import { cfg, type Runtime } from "./runtime";

const usage = {
  deploy: "[--dry-run]  Amplify・CDK・配信ロールを構築",
  seed: "[--dry-run] [--public-only] [--publish]  公開作品・タグ・試験採点を投入",
  status: "  スタック・RDS・Lambda・Amplify の状態を確認",
  cost: "[--account]  当月のサービス別料金（既定はプロジェクト、--account はアカウント全体）と予算を表示。Cost Explorer API 利用料あり",
  destroy: "[--execute]  既定は削除対象の表示のみ。実行には端末での確認が必要",
};
const flags: Record<keyof typeof usage, string[]> = {
  deploy: ["--dry-run"],
  seed: ["--dry-run", "--public-only", "--publish"],
  status: [],
  cost: ["--account"],
  destroy: ["--execute"],
};

export async function main(rt: Runtime, argv: string[]) {
  const [cmd, ...args] = argv as [keyof typeof usage, ...string[]];
  if (!Object.hasOwn(usage, cmd)) throw new Error("コマンドが不正です");
  const help = `pnpm aws:${cmd} ${usage[cmd]}`;
  if (args.length === 1 && args[0] === "--help") {
    rt.log(help);
    return;
  }
  if (args.some((v) => !flags[cmd].includes(v)) || new Set(args).size !== args.length)
    throw new Error(help);
  const account = rt.aws<{ Account: string }>("sts", "get-caller-identity").Account;
  if (
    !/^\d{12}$/.test(account) ||
    (process.env.EWI_AWS_ACCOUNT_ID && account !== process.env.EWI_AWS_ACCOUNT_ID)
  )
    throw new Error("AWS アカウントが一致しません");
  rt.log(`AWS ${account} / ${cfg.region}`);
  if (cmd === "cost") return cost(rt, account, args.includes("--account"));
  const state = inventory(rt);
  if (cmd === "status") {
    showResources(rt, state);
    if (state.backend) {
      const db = rt.aws<string>(
        "rds",
        "describe-db-instances",
        "--db-instance-identifier",
        c.database.name,
        "--query",
        "DBInstances[0].DBInstanceStatus",
      );
      rt.log(`RDS  ${db}  API  ${output(state.backend, c.api.outputId)}`);
    }
    if (state.app) {
      const jobs = rt.aws<string[]>(
        "amplify",
        "list-jobs",
        "--app-id",
        state.app.appId,
        "--branch-name",
        cfg.branch,
        "--no-paginate",
        "--max-results",
        "1",
        "--query",
        "jobSummaries[].status",
      );
      rt.log(`Amplify 最新ジョブ  ${jobs[0] ?? "未配信"}`);
    }
    return;
  }
  checkOwnership(state, account);
  const dry = args.includes("--dry-run");
  switch (cmd) {
    case "destroy":
      return destroy(rt, state, account, args.includes("--execute"));
    case "deploy":
      return deploy(rt, state, account, dry);
    case "seed":
      return seed(rt, state, account, {
        dry,
        publicOnly: args.includes("--public-only"),
        publish: args.includes("--publish"),
      });
  }
}
