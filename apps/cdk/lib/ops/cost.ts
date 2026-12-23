import { stackConfig as c } from "../../config/stack";
import type { Runtime } from "./runtime";

type Amount = { Amount: string; Unit: string };
function budget(rt: Runtime, account: string, month: string) {
  type Response = {
    Budget: {
      BudgetLimit: Amount;
      CalculatedSpend?: { ActualSpend?: Amount; ForecastedSpend?: Amount };
    };
  };
  let b: Response["Budget"];
  try {
    ({ Budget: b } = rt.aws<Response>(
      "budgets",
      "describe-budget",
      "--account-id",
      account,
      "--budget-name",
      c.budget.name,
      "--region",
      "us-east-1",
    ));
  } catch (error) {
    // スタック撤去後も Cost Explorer の利用履歴は参照できる。
    if (!(error instanceof Error && error.message.includes("(NotFoundException)"))) throw error;
    rt.log("アカウント全体の月額予算は未設定です。");
    return;
  }
  // 予測値がまだ届いていない期間は、利用額ゼロと区別して表示する。
  const fmt = (v?: Amount) => (v ? `${v.Amount} ${v.Unit}` : "未集計");
  rt.log(
    `${month} UTC  アカウント全体（アプリ単独の金額ではありません）\n実績 ${fmt(b.CalculatedSpend?.ActualSpend)}  予測 ${fmt(b.CalculatedSpend?.ForecastedSpend)}  月額予算 ${fmt(b.BudgetLimit)}\n通知のみ。利用停止の上限ではありません。`,
  );
}

type CostPage = {
  ResultsByTime: {
    Estimated: boolean;
    Groups: { Keys: [string, string]; Metrics: { UnblendedCost: Amount } }[];
  }[];
  NextPageToken?: string;
};

type Row = { usage: number; adjustment: number };
function money(n: number) {
  // 小額の API 利用料も表示し、相殺時の丸め誤差で -0 になるのを防ぐ。
  return Math.abs(n) < 0.0000005 ? "0.000000" : n.toFixed(6);
}

export function cost(rt: Runtime, account: string, all: boolean, now = new Date()) {
  const month = now.toISOString().slice(0, 7);
  // Cost Explorer の終了日は含まれないため、UTC の翌日を指定する。
  const end = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const linked = { Dimensions: { Key: "LINKED_ACCOUNT", Values: [account] } };
  const { key, value } = c.costTag;
  const filter = all ? linked : { And: [linked, { Tags: { Key: key, Values: [value] } }] };
  const rows = new Map<string, Row>();
  let estimated = false;
  let token: string | undefined;
  do {
    const page: CostPage = rt.aws<CostPage>(
      "ce",
      "get-cost-and-usage",
      "--region",
      "us-east-1",
      "--time-period",
      `Start=${month}-01,End=${end}`,
      "--granularity",
      "MONTHLY",
      "--metrics",
      "UnblendedCost",
      "--filter",
      JSON.stringify(filter),
      "--group-by",
      "Type=DIMENSION,Key=SERVICE",
      "Type=DIMENSION,Key=RECORD_TYPE",
      "--no-paginate",
      ...(token ? ["--next-page-token", token] : []),
    );
    for (const period of page.ResultsByTime) {
      estimated ||= period.Estimated;
      for (const {
        Keys: [service, type],
        Metrics,
      } of period.Groups) {
        const { Amount, Unit } = Metrics.UnblendedCost;
        const n = Number(Amount);
        if (Unit !== "USD" || !Number.isFinite(n))
          throw new Error("料金の通貨または金額が不正です");
        const row = rows.get(service) ?? { usage: 0, adjustment: 0 };
        // クレジットで全額相殺されても、元のサービス料金を確認できるようにする。
        if (type === "Credit" || type === "Refund") row.adjustment += n;
        else row.usage += n;
        rows.set(service, row);
      }
    }
    token = page.NextPageToken;
  } while (token);

  rt.log(
    `${month} UTC 全リージョン / ${all ? "アカウント全体" : `${key}=${value}`} / USD${estimated ? "（暫定）" : ""}`,
  );
  if (!rows.size) {
    rt.log("該当データなし（未反映の可能性があります）。");
    if (!all)
      rt.log(
        `請求設定で ${key} のコスト配分タグ有効化を確認してください。全体は pnpm aws:cost --account`,
      );
  } else {
    const line = (name: string, { usage, adjustment }: Row) =>
      rt.log(
        `${money(usage).padStart(12)} ${money(adjustment).padStart(12)} ${money(usage + adjustment).padStart(12)}  ${name}`,
      );
    rt.log("    利用額等  控除・返金       差引額  サービス");
    const total = { usage: 0, adjustment: 0 };
    for (const [name, row] of [...rows].sort((a, b) => b[1].usage - a[1].usage)) {
      line(name, row);
      total.usage += row.usage;
      total.adjustment += row.adjustment;
    }
    line("合計", total);
    if (!all) rt.log("タグ付き明細のみ。タグのない利用料やクレジットは含まれません。");
  }
  budget(rt, account, month);
}
