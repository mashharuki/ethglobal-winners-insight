import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { stackConfig as c } from "../../config/stack";
import { type Inventory, output, showResources } from "./inventory";
import { cfg, type Runtime } from "./runtime";

function publishing(rt: Runtime, disabled: boolean) {
  rt.run("gh", [
    "variable",
    "set",
    "EWI_PUBLISH_DISABLED",
    "--repo",
    cfg.repo,
    "--body",
    String(disabled),
  ]);
}

export async function destroy(rt: Runtime, state: Inventory, account: string, execute: boolean) {
  showResources(rt, state, true);
  // テンプレートが手元と異なる場合でも共有プロバイダーの削除を許可しない。
  if (state.publisher) {
    type Resource = { Type: string; DeletionPolicy?: string };
    type Template = { Resources: Record<string, Resource> };
    const { TemplateBody } = rt.aws<{ TemplateBody: Template | string }>(
      "cloudformation",
      "get-template",
      "--stack-name",
      state.publisher.StackId,
      "--template-stage",
      "Processed",
    );
    // AWS CLI は YAML テンプレートを文字列で返す。組み込み関数は評価せず保持指定だけを読む。
    const template: Template =
      typeof TemplateBody === "string" ? parse(TemplateBody, { logLevel: "error" }) : TemplateBody;
    if (!template?.Resources) throw new Error("配信スタックのテンプレートを確認できません");
    if (
      Object.values(template.Resources).some(
        (r) => r.Type === "AWS::IAM::OIDCProvider" && r.DeletionPolicy !== "Retain",
      )
    )
      throw new Error("OIDC プロバイダーの保持設定を確認してください");
  }
  // アプリを削除すると全ブランチが消えるため、別の公開先が同居していたら中止する。
  if (state.app) {
    const names = rt.aws<string[]>(
      "amplify",
      "list-branches",
      "--app-id",
      state.app.appId,
      "--query",
      "branches[].branchName",
    );
    if (names.some((name) => name !== cfg.branch))
      throw new Error("Amplify に main 以外のブランチがあるため停止しました");
  }
  rt.log(
    "削除対象は上記のアプリ用スタック、配信ロール、Amplify アプリです。RDS・ユーザー・ログは復元できません。\n保持対象は CDKToolkit、GitHub OIDC プロバイダー、ローカルデータです。",
  );
  // プレビューは GitHub の配信設定も含め、変更処理に入る前に終了する。
  if (!execute) {
    rt.log("プレビューのみ。削除は実行していません。");
    return;
  }
  const { app, publisher, backend } = state;
  if (!app && !publisher && !backend) return;
  if (!(await rt.confirm(`DELETE ${account} ${cfg.region} ${cfg.appName}`)))
    throw new Error("削除を中止しました");
  // リソースを消す前に公開だけを停止する。PR と main のテストは引き続き実行する。
  publishing(rt, true);
  function remove(id: string) {
    // 確認したスタックと同名の別スタックを誤って消さないよう、固有の ARN を使う。
    rt.aws("cloudformation", "delete-stack", "--stack-name", id);
    rt.aws("cloudformation", "wait", "stack-delete-complete", "--stack-name", id);
  }
  if (publisher) remove(publisher.StackId);
  if (app) rt.aws("amplify", "delete-app", "--app-id", app.appId, "--query", "app.appId");
  if (backend) remove(backend.StackId);
  rt.log("削除処理が完了しました。pnpm aws:status で残存リソースを確認できます。");
}

export async function deploy(rt: Runtime, state: Inventory, account: string, dry: boolean) {
  const email = process.env.EWI_BUDGET_EMAIL;
  const budget = process.env.EWI_BUDGET_USD ?? String(cfg.defaultBudget);
  rt.log(
    "Amplify main とアプリ用 CDK、OIDC 配信設定を構築し、GitHub 変数を同期します。CDKToolkit は既存のものを使います。",
  );
  const cdk = ["--filter", "cdk", "exec", "cdk"];
  const diff = (appId: string) =>
    rt.run("pnpm", [...cdk, "diff", c.stack.name, "--method=template", "--no-lookups"], {
      EWI_AMPLIFY_APP_ID: appId,
    });
  if (dry) {
    if (state.app) diff(state.app.appId);
    else rt.log("新規アプリの ID は作成後に決まるため、CDK 差分は実行時に表示します。");
    return;
  }
  if (
    !state.backend &&
    (!email ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      !(Number(budget) >= 1 && Number.isFinite(Number(budget))))
  )
    throw new Error("初回は EWI_BUDGET_EMAIL と有効な月額予算が必要です");
  if (!(await rt.confirm(`DEPLOY ${account} ${cfg.region}`)))
    throw new Error("デプロイを中止しました");
  const provider = `arn:aws:iam::${account}:oidc-provider/token.actions.githubusercontent.com`;
  const exists = rt
    .aws<{ OpenIDConnectProviderList: { Arn: string }[] }>("iam", "list-open-id-connect-providers")
    .OpenIDConnectProviderList.some((p) => p.Arn === provider);
  // 既存の配信スタックが管理するプロバイダーは引き続きそのスタックに任せる。
  const managed =
    state.publisher &&
    rt
      .aws<{ StackResourceSummaries: { ResourceType: string }[] }>(
        "cloudformation",
        "list-stack-resources",
        "--stack-name",
        state.publisher.StackId,
      )
      .StackResourceSummaries.some((r) => r.ResourceType === "AWS::IAM::OIDCProvider");
  // 削除後に残ったプロバイダーは再利用し、現スタックが管理中なら引き続き管理させる。
  const reuse = exists && !managed;
  // 請求用の Project は複数環境で共有できるため、所有確認にはアプリ固有の識別子を残す。
  const tags = JSON.stringify({ [c.costTag.key]: c.costTag.value, EwiApp: cfg.appName });
  const id =
    state.app?.appId ??
    rt.aws<string>(
      "amplify",
      "create-app",
      "--name",
      cfg.appName,
      "--platform",
      "WEB",
      "--no-enable-branch-auto-build",
      "--tags",
      tags,
      "--query",
      "app.appId",
    );
  if (state.app) {
    rt.aws(
      "amplify",
      "tag-resource",
      "--resource-arn",
      `arn:aws:amplify:${cfg.region}:${account}:apps/${id}`,
      "--tags",
      tags,
    );
  }
  const { branches } = rt.aws<{ branches: { branchName: string }[] }>(
    "amplify",
    "list-branches",
    "--app-id",
    id,
    "--query",
    "{branches:branches[].{branchName:branchName}}",
  );
  if (!branches.some((b) => b.branchName === cfg.branch))
    rt.aws(
      "amplify",
      "create-branch",
      "--app-id",
      id,
      "--branch-name",
      cfg.branch,
      "--stage",
      "DEVELOPMENT",
      "--no-enable-auto-build",
    );
  const env = { EWI_AMPLIFY_APP_ID: id };
  diff(id);
  if (!(await rt.confirm("APPLY")))
    throw new Error("CDK 反映を中止しました。作成済みの Amplify アプリは保持します");
  // 予算と通知先は初回だけ指定し、更新時は既存スタックの設定を維持する。
  const params = state.backend
    ? []
    : [
        "--parameters",
        `${c.budget.emailId}=${email}`,
        "--parameters",
        `${c.budget.amountId}=${budget}`,
      ];
  rt.run("pnpm", [...cdk, "deploy", c.stack.name, ...params], env);
  rt.run("aws", [
    "cloudformation",
    "deploy",
    "--stack-name",
    cfg.publisher,
    "--template-file",
    ".github/aws/amplify-oidc.yml",
    "--capabilities",
    "CAPABILITY_NAMED_IAM",
    "--parameter-overrides",
    `AppId=${id}`,
    `ReuseProvider=${reuse}`,
    "--no-fail-on-empty-changeset",
  ]);
  rt.run("bash", [".github/aws/sync-variables.sh"]);
  publishing(rt, false);
  if (state.backend) publish(rt);
  else rt.log("初回は pnpm aws:seed --publish でデータ投入後に画面を公開してください。");
}

function publish(rt: Runtime) {
  rt.run("gh", ["workflow", "run", "ci.yml", "--repo", cfg.repo, "--ref", cfg.branch]);
  rt.log("GitHub Actions の main 配信を依頼しました。完了状況は Actions で確認してください。");
}

export async function seed(
  rt: Runtime,
  state: Inventory,
  account: string,
  options: {
    dry: boolean;
    publicOnly: boolean;
    publish: boolean;
    sponsors?: { top: number; per: number };
  },
) {
  const api = output(state.backend, c.api.outputId);
  if (!api) throw new Error("先に aws:deploy を実行してください");
  const dir = mkdtempSync(join(tmpdir(), "ewi-seed-"));
  const payloadFile = join(dir, "scores.json");
  const result = join(dir, "result.json");
  function invoke(payload: string) {
    const reply = rt.aws<{ StatusCode: number; FunctionError?: string }>(
      "lambda",
      "invoke",
      "--function-name",
      c.importer.functionName,
      "--cli-read-timeout",
      "950",
      "--cli-binary-format",
      "raw-in-base64-out",
      "--payload",
      payload,
      result,
    );
    // Lambda はハンドラーの失敗時も HTTP 200 を返すことがある。後続処理を必ず止める。
    if (reply.FunctionError || reply.StatusCode !== 200)
      throw new Error("投入関数が失敗しました。CloudWatch Logs を確認してください");
    const counts = JSON.parse(readFileSync(result, "utf8"));
    rt.log(JSON.stringify(counts));
    return counts;
  }
  try {
    const { sponsors } = options;
    let expected = 0;
    if (!options.publicOnly) {
      // 採点時と同じ条件を再現。未完了のキャッシュがあれば AWS 書き込み前に停止する。
      const args = sponsors ? [String(sponsors.top), String(sponsors.per)] : [];
      rt.run("pnpm", ["--filter", "@ewi/analysis", "export:pilot", payloadFile, ...args]);
      const { scores } = JSON.parse(readFileSync(payloadFile, "utf8"));
      if (
        !Array.isArray(scores) ||
        !scores.length ||
        (sponsors ? scores.length > sponsors.top * sponsors.per : scores.length !== 100)
      )
        throw new Error("採点ファイルの件数が不正です");
      expected = scores.length;
    }
    rt.log(
      (sponsors ? "作品本体は更新しません。" : "公開作品を更新します。") +
        (expected ? `辞書タグと採点${expected}件を投入します。` : ""),
    );
    if (options.dry) return;
    if (!(await rt.confirm(`SEED ${account}`))) throw new Error("データ投入を中止しました");
    if (!sponsors) {
      const data = invoke("{}");
      if (!(data.events > 0 && data.projects > 0)) throw new Error("作品投入件数が不正です");
    }
    if (!options.publicOnly) {
      const stats = invoke(`fileb://${payloadFile}`);
      // 再投入では登録済みの作品も数え、複数社受賞の重複を除いた全作品が揃ったことを確認する。
      if (stats.addedScores + stats.existingScores !== expected)
        throw new Error("採点件数が一致しません");
    }
    rt.run("pnpm", ["api:test"], { API_BASE_URL: api });
    if (options.publish) publish(rt);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
