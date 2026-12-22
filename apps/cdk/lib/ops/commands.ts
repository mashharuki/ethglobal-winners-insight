import { stackConfig as c } from "../../config/stack";
import { checkOwnership, inventory, output, showResources } from "./inventory";
import { deploy, destroy, seed } from "./lifecycle";
import { cfg, type Runtime } from "./runtime";

const usage = {
  deploy: "[--dry-run]  Amplify・CDK・配信ロールを構築",
  seed: "[--dry-run] [--public-only] [--publish]  公開作品・タグ・試験採点を投入",
  status: "  スタック・RDS・Lambda・Amplify の状態を確認",
  cost: "  AWS Budgets の当月実績・予測・月額予算を表示",
  destroy: "[--execute]  既定は削除対象の表示のみ。実行には端末での確認が必要",
};
const flags: Record<keyof typeof usage, string[]> = {
  deploy: ["--dry-run"],
  seed: ["--dry-run", "--public-only", "--publish"],
  status: [],
  cost: [],
  destroy: ["--execute"],
};

type Amount = { Amount: string; Unit: string };
function cost(rt: Runtime, account: string) {
  const month = new Date().toISOString().slice(0, 7);
  type Response = {
    Budget: {
      BudgetLimit: Amount;
      CalculatedSpend?: { ActualSpend?: Amount; ForecastedSpend?: Amount };
    };
  };
  const { Budget: b } = rt.aws<Response>(
    "budgets",
    "describe-budget",
    "--account-id",
    account,
    "--budget-name",
    c.budget.name,
    "--region",
    "us-east-1",
  );
  // 予測値がまだ届いていない期間は、利用額ゼロと区別して表示する。
  const fmt = (v?: Amount) => (v ? `${v.Amount} ${v.Unit}` : "未集計");
  rt.log(
    `${month} UTC  アカウント全体（アプリ単独の金額ではありません）\n実績 ${fmt(b.CalculatedSpend?.ActualSpend)}  予測 ${fmt(b.CalculatedSpend?.ForecastedSpend)}  月額予算 ${fmt(b.BudgetLimit)}\n通知のみ。利用停止の上限ではありません。`,
  );
}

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
  if (cmd === "cost") return cost(rt, account);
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
