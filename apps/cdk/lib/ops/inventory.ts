import { stackConfig as c } from "../../config/stack";
import { cfg, type Runtime } from "./runtime";

type Stack = {
  StackId: string;
  StackStatus: string;
  Outputs?: { OutputKey: string; OutputValue: string }[];
};
type App = {
  appId: string;
  name: string;
  defaultDomain: string;
  repository?: string;
  tags?: Record<string, string>;
};
export function output(stack: Stack | undefined, key: string) {
  return stack?.Outputs?.find((o) => o.OutputKey === key)?.OutputValue;
}
function stack(rt: Runtime, name: string) {
  try {
    const { Stacks } = rt.aws<{ Stacks: Stack[] }>(
      "cloudformation",
      "describe-stacks",
      "--stack-name",
      name,
    );
    if (!Stacks[0]) throw new Error("スタック情報が空です");
    return Stacks[0];
  } catch (err) {
    // 認証エラーや接続障害を「未作成」と誤判定すると、別の環境を作ってしまう。
    if (
      err instanceof Error &&
      err.message.includes("ValidationError") &&
      err.message.includes(`Stack with id ${name} does not exist`)
    )
      return undefined;
    throw err;
  }
}
export function inventory(rt: Runtime) {
  const backend = stack(rt, c.stack.name);
  const publisher = stack(rt, cfg.publisher);
  const apps = rt
    .aws<{ apps: App[] }>(
      "amplify",
      "list-apps",
      "--query",
      "{apps:apps[].{appId:appId,name:name,defaultDomain:defaultDomain,repository:repository,tags:tags}}",
    )
    .apps.filter((a) => a.name === cfg.appName);
  if (apps.length > 1) throw new Error("同名の Amplify アプリが複数あります");
  const app = apps[0];
  rt.log(
    `${c.stack.name}  ${backend?.StackStatus ?? "未作成"}\n${cfg.publisher}  ${publisher?.StackStatus ?? "未作成"}\nAmplify  ${app ? `${app.appId} https://main.${app.defaultDomain}` : "未作成"}`,
  );
  return { backend, publisher, app };
}
export type Inventory = ReturnType<typeof inventory>;

export function checkOwnership(state: Inventory, account: string) {
  const { backend, publisher, app } = state;
  // CdkStack は一般的な名前なので、名前だけでこのプロジェクトのものと判断しない。
  if (backend && output(backend, c.importer.outputId) !== c.importer.functionName)
    throw new Error("投入関数が一致しないスタックです");
  if (publisher && output(publisher, "RoleArn") !== `arn:aws:iam::${account}:role/${cfg.publisher}`)
    throw new Error("配信ロールが一致しません");
  // 旧 CLI が付けた Project=アプリ名は次の deploy まで有効。請求タグだけでは削除を許可しない。
  const owned = app?.tags?.EwiApp === cfg.appName || app?.tags?.Project === cfg.appName;
  if (
    app &&
    (app.repository ||
      app.defaultDomain !== `${app.appId}.amplifyapp.com` ||
      (publisher
        ? output(publisher, "AmplifyAppId") !== app.appId
        : !owned && app.appId !== cfg.originalAppId))
  )
    throw new Error("Amplify の所有関係を確認できません");
  for (const s of [backend, publisher]) {
    if (
      s &&
      !["CREATE_COMPLETE", "UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"].includes(s.StackStatus)
    )
      throw new Error(`スタック状態を確認してください ${s.StackStatus}`);
  }
}

export function showResources(rt: Runtime, state: Inventory, detail = false) {
  for (const s of [state.backend, state.publisher]) {
    if (!s) continue;
    const rows = rt.aws<{
      StackResourceSummaries: {
        ResourceType: string;
        LogicalResourceId: string;
        ResourceStatus: string;
      }[];
    }>("cloudformation", "list-stack-resources", "--stack-name", s.StackId).StackResourceSummaries;
    for (const row of rows) {
      if (
        !detail &&
        ![
          "AWS::Lambda::Function",
          "AWS::EC2::VPCEndpoint",
          "AWS::Cognito::UserPool",
          "AWS::ApiGatewayV2::Api",
        ].includes(row.ResourceType)
      )
        continue;
      rt.log(
        `${row.ResourceType}  ${row.LogicalResourceId}  ${row.ResourceStatus}${row.ResourceType === "AWS::IAM::OIDCProvider" ? " (共有)" : ""}`,
      );
    }
  }
}
