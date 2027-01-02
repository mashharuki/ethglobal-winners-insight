import { writeFileSync } from "node:fs";
import { main } from "../lib/ops/commands";
import { checkOwnership } from "../lib/ops/inventory";
import { cfg, type Runtime } from "../lib/ops/runtime";

// 実コマンドを起動しない。特に削除の正常系も、記録した引数と順序だけを検証する。
const account = "123456789012";
function mockRuntime(
  options: {
    confirm?: boolean;
    wrong?: boolean;
    retain?: boolean;
    yaml?: boolean;
    fresh?: boolean;
    failed?: boolean;
    total?: number;
    extraBranch?: boolean;
  } = {},
) {
  const calls: string[] = [];
  const logs: string[] = [];
  const rt: Runtime = {
    log: (m) => logs.push(m),
    confirm: async (phrase) => {
      calls.push(`confirm ${phrase}`);
      return !!options.confirm;
    },
    run: (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      if (args[2] === "export:pilot")
        writeFileSync(
          args[3],
          JSON.stringify({ scores: Array(args.length === 4 ? 100 : 9).fill({}) }),
        );
    },
    aws<T>(...args: string[]): T {
      calls.push(args.join(" "));
      const [, op, , name] = args;
      const answer = (): unknown => {
        switch (op) {
          case "get-caller-identity":
            return { Account: account };
          case "describe-stacks": {
            if (options.fresh)
              throw new Error(`ValidationError Stack with id ${name} does not exist`);
            const outputs =
              name === cfg.publisher
                ? { RoleArn: `arn:aws:iam::${account}:role/${cfg.publisher}`, AmplifyAppId: "dabc" }
                : {
                    ImportFunctionName: options.wrong ? "other" : "ewi-dev-public-import",
                    ApiBaseUrl: "https://example.invalid",
                  };
            return {
              Stacks: [
                {
                  StackId: `arn-${name}`,
                  StackStatus: "CREATE_COMPLETE",
                  Outputs: Object.entries(outputs).map(([OutputKey, OutputValue]) => ({
                    OutputKey,
                    OutputValue,
                  })),
                },
              ],
            };
          }
          case "list-apps":
            return {
              apps: options.fresh
                ? []
                : [{ appId: "dabc", defaultDomain: "dabc.amplifyapp.com", name: cfg.appName }],
            };
          case "list-stack-resources":
            return { StackResourceSummaries: [] };
          case "get-template":
            if (options.yaml)
              return {
                TemplateBody:
                  "Resources:\n  Provider:\n    Type: AWS::IAM::OIDCProvider\n    DeletionPolicy: Delete",
              };

            return {
              TemplateBody: {
                Resources: {
                  provider: {
                    Type: "AWS::IAM::OIDCProvider",
                    DeletionPolicy: options.retain === false ? "Delete" : "Retain",
                  },
                },
              },
            };
          case "list-branches":
            return args.at(-1) === "branches[].branchName"
              ? options.extraBranch
                ? ["main", "other"]
                : ["main"]
              : { branches: [] };
          case "list-open-id-connect-providers":
            return {
              OpenIDConnectProviderList: [
                {
                  Arn: `arn:aws:iam::${account}:oidc-provider/token.actions.githubusercontent.com`,
                },
              ],
            };
          case "create-app":
            return "dnew";
          case "invoke":
            if (options.failed) return { StatusCode: 200, FunctionError: "Unhandled" };
            writeFileSync(
              args[args.length - 1],
              JSON.stringify(
                args.includes("{}")
                  ? { events: 72, projects: 20142 }
                  : { addedScores: 0, existingScores: options.total ?? 100 },
              ),
            );
            return { StatusCode: 200 };
          case "get-cost-and-usage":
            return { ResultsByTime: [] };
          case "tag-resource":
            return null;
          case "describe-budget":
            if (options.fresh) throw new Error("An error occurred (NotFoundException)");
            return { Budget: { BudgetLimit: { Amount: "10", Unit: "USD" } } };
          case "create-branch":
          case "delete-stack":
          case "delete-app":
          case "wait":
            return null;
          default:
            throw new Error(op);
        }
      };
      return answer() as T;
    },
  };
  return { rt, calls, logs };
}

const env = process.env;
beforeEach(() => {
  process.env = { ...env, EWI_AWS_ACCOUNT_ID: account, EWI_BUDGET_EMAIL: "test@example.invalid" };
});
afterEach(() => {
  process.env = env;
});

test("既定の destroy は照会のみ", async () => {
  const { rt, calls } = mockRuntime({ confirm: true });
  await main(rt, ["destroy"]);
  expect(
    calls.every((c) => /^(sts get-|cloudformation (describe-|list-|get-)|amplify list-)/.test(c)),
  ).toBe(true);
});
test.each([["--yes"], ["--execute", "--dry-run"], ["--execute", "--execute"]])(
  "不正な引数 %s は照会前に停止",
  async (...args) => {
    const { rt, calls } = mockRuntime({ confirm: true });
    await expect(main(rt, ["destroy", ...args])).rejects.toThrow();
    expect(calls).toHaveLength(0);
  },
);
test.each([
  { confirm: false },
  { confirm: true, wrong: true },
  { confirm: true, retain: false },
  { confirm: true, yaml: true },
  { confirm: true, extraBranch: true },
])("確認拒否・対象不一致・共有リソースがあれば削除しない %#", async (options) => {
  const { rt, calls } = mockRuntime(options);
  await expect(main(rt, ["destroy", "--execute"])).rejects.toThrow();
  expect(calls.join("\n")).not.toMatch(/delete-|gh variable/);
});
test("アカウント不一致では停止", async () => {
  process.env.EWI_AWS_ACCOUNT_ID = "000000000000";
  const { rt, calls } = mockRuntime({ confirm: true });
  await expect(main(rt, ["destroy", "--execute"])).rejects.toThrow("アカウント");
  expect(calls).toHaveLength(1);
});
test("確認後に配信を停止し、対象 ARN とアプリだけを順番に削除", async () => {
  const { rt, calls } = mockRuntime({ confirm: true });
  await main(rt, ["destroy", "--execute"]);
  expect(calls.slice(-7)).toEqual([
    `confirm DELETE ${account} ap-northeast-1 ewi-dev-dashboard`,
    expect.stringContaining(`EWI_PUBLISH_DISABLED --repo ${cfg.repo} --body true`),
    "cloudformation delete-stack --stack-name arn-ewi-dev-github-amplify",
    "cloudformation wait stack-delete-complete --stack-name arn-ewi-dev-github-amplify",
    "amplify delete-app --app-id dabc --query app.appId",
    "cloudformation delete-stack --stack-name arn-CdkStack",
    "cloudformation wait stack-delete-complete --stack-name arn-CdkStack",
  ]);
});
test("再構築時に共有 OIDC を再利用し、CDK 差分を先に確認", async () => {
  const { rt, calls } = mockRuntime({ fresh: true, confirm: true });
  await main(rt, ["deploy"]);
  expect(calls.join("\n")).toMatch(/cdk diff.*\nconfirm APPLY\n.*cdk deploy/);
  expect(calls.join("\n")).toContain("ReuseProvider=true");
  expect(calls.find((c) => c.startsWith("amplify create-app"))).toContain(
    '"Project":"ethglobal-winners-insight"',
  );
  expect(calls.join("\n")).not.toContain("workflow run");
});
test("プレビューではデプロイもデータ投入もしない", async () => {
  const { rt, calls } = mockRuntime({ confirm: true });
  for (const cmd of ["deploy", "seed"]) await main(rt, [cmd, "--dry-run"]);
  expect(calls.join("\n")).not.toMatch(/confirm |invoke|create-|cdk deploy|gh /);
});
test("作品と採点を順に投入後、疎通確認と公開を実行", async () => {
  const { rt, calls } = mockRuntime({ confirm: true });
  await main(rt, ["seed", "--publish"]);
  expect(calls.filter((c) => c.includes("lambda invoke"))).toHaveLength(2);
  expect(calls.slice(-2)).toEqual(["pnpm api:test", expect.stringContaining("gh workflow run")]);
});
test("Lambda の HTTP 200 でも FunctionError なら後続の処理を中止", async () => {
  const { rt, calls } = mockRuntime({ confirm: true, failed: true });
  await expect(main(rt, ["seed", "--publish"])).rejects.toThrow("投入関数");
  expect(calls.filter((c) => c.includes("lambda invoke"))).toHaveLength(1);
  expect(calls.join("\n")).not.toContain("workflow run");
});
test("予測額の欠損をゼロ扱いしない", async () => {
  const { rt, logs } = mockRuntime();
  await main(rt, ["cost"]);
  expect(logs.join(" ")).toContain("予測 未集計");
});

test("旧アプリの所有タグを移行し、請求タグだけでは所有を認めない", async () => {
  const app = { appId: "dabc", name: cfg.appName, defaultDomain: "dabc.amplifyapp.com" };
  const check = (tags: Record<string, string>) =>
    checkOwnership({ app: { ...app, tags }, backend: undefined, publisher: undefined }, account);
  expect(() => check({ Project: "ethglobal-winners-insight" })).toThrow("所有関係");
  check({ Project: cfg.appName });
  check({ EwiApp: cfg.appName });
  const { rt, calls } = mockRuntime({ confirm: true });
  await main(rt, ["deploy"]);
  expect(calls.find((c) => c.startsWith("amplify tag-resource"))).toContain(
    '"Project":"ethglobal-winners-insight"',
  );
});

test("タグ付き明細なし・予算撤去後でも全体金額で代用しない", async () => {
  const { rt, calls, logs } = mockRuntime({ fresh: true });
  await main(rt, ["cost"]);
  const ce = calls.filter((c) => c.startsWith("ce "));
  expect(ce).toHaveLength(1);
  expect(ce[0]).toContain('"Tags":{"Key":"Project","Values":["ethglobal-winners-insight"]}');
  expect(logs.join(" ")).toMatch(/該当データなし.*未設定/);
});

test("月末 UTC の全体集計でページをまたぐ値引きと返金を含める", async () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-31T23:59:00Z"));
  try {
    const { rt, logs } = mockRuntime();
    const aws = rt.aws;
    const group = (name: string, type: string, amount: string) => ({
      Keys: [name, type],
      Metrics: { UnblendedCost: { Amount: amount, Unit: "USD" } },
    });
    const queries: string[][] = [];
    rt.aws = <T>(...args: string[]) => {
      if (args[0] !== "ce") return aws<T>(...args);
      queries.push(args);
      const more = args.includes("next");
      return {
        ResultsByTime: [
          {
            Estimated: true,
            Groups: more
              ? [group("RDS", "Credit", "-1"), group("VPC", "Refund", "-0.2")]
              : [group("RDS", "Usage", "1"), group("VPC", "Usage", "2")],
          },
        ],
        NextPageToken: more ? undefined : "next",
      } as T;
    };
    await main(rt, ["cost", "--account"]);
    expect(queries).toHaveLength(2);
    expect(queries[1]).toContain("Start=2026-12-01,End=2027-01-01");
    expect(queries[0].join(" ")).toContain(account);
    expect(queries[0].join(" ")).not.toContain("Tags");
    expect(logs.join("\n")).toMatch(
      /暫定[\s\S]*VPC[\s\S]*RDS[\s\S]*3\.000000\s+-1\.200000\s+1\.800000\s+合計/,
    );
  } finally {
    jest.useRealTimers();
  }
});

test("スポンサー指定では公開作品の再投入を省き、重複を除いた実件数を照合する", async () => {
  const args = ["seed", "--top-sponsors", "2", "--per-sponsor", "5"];
  const { rt, calls } = mockRuntime({ confirm: true, total: 9 });
  await main(rt, [...args, "--dry-run"]);
  expect(calls.join(" ")).not.toMatch(/confirm |lambda invoke/);
  await main(rt, args);
  expect(calls.find((c) => c.includes("export:pilot"))).toMatch(/scores.json 2 5$/);
  expect(calls.filter((c) => c.includes("lambda invoke"))).toEqual([
    expect.stringContaining("fileb://"),
  ]);
  await expect(main(mockRuntime({ confirm: true }).rt, args)).rejects.toThrow("採点件数");
  for (const bad of [
    args.slice(0, 3),
    [...args, "--public-only"],
    [...args, "--per-sponsor", "3"],
  ]) {
    const mock = mockRuntime();
    await expect(main(mock.rt, bad)).rejects.toThrow("aws:seed");
    expect(mock.calls).toHaveLength(0);
  }
});
