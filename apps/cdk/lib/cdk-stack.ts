import { CorsHttpMethod, HttpApi, HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import * as cdk from "aws-cdk-lib/core";
import type { Construct } from "constructs";

/** 公開ダッシュボードの HTTP API と大会集計 Lambda を定義する。接続先の DB は既存のものを使う。 */
export class CdkStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: cdk.StackProps & { apiCode: lambda.Code }) {
    super(scope, id, props);
    // テンプレートには接続 URL を埋め込まず、Lambda が実行時に参照するシークレットの ARN を渡す。
    const secretArn = new cdk.CfnParameter(this, "DatabaseSecretArn", {
      type: "String",
      noEcho: true,
      description: "Secrets Manager ARN for the read-only PostgreSQL URL",
    });
    const secret = Secret.fromSecretCompleteArn(this, "DatabaseUrl", secretArn.valueAsString);
    const summary = new lambda.Function(this, "EventSummary", {
      runtime: lambda.Runtime.NODEJS_22_X,
      // apps/api/build.mjs が出力する src/index.mjs の handler を実行する。
      handler: "src/index.handler",
      code: props.apiCode,
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      environment: { DATABASE_SECRET_ARN: secret.secretArn },
    });
    secret.grantRead(summary);
    // 公開集計はどのオリジンからも閲覧できる。認証が必要な機能を追加する際は公開範囲を見直す。
    const api = new HttpApi(this, "DashboardApi", {
      corsPreflight: { allowOrigins: ["*"], allowMethods: [CorsHttpMethod.GET] },
    });
    api.addRoutes({
      path: "/v1/events/{eventSlug}/summary",
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration("SummaryIntegration", summary),
    });
    // フロントエンドと Newman が接続先に使うベース URL を出力する。
    new cdk.CfnOutput(this, "ApiBaseUrl", { value: api.apiEndpoint });
  }
}
