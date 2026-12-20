import { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { LogGroup } from "aws-cdk-lib/aws-logs";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import * as cdk from "aws-cdk-lib/core";
import type { Construct } from "constructs";
import { stackConfig } from "../config/stack";

/**
 * 公開ダッシュボードの HTTP API と大会集計 Lambda を定義するスタック。
 * 接続先の DB は既存のものを使う。
 */
export class CdkStack extends cdk.Stack {
  /**
   * コンストラクター
   * @param scope
   * @param id
   * @param props
   */
  constructor(scope: Construct, id: string, props: cdk.StackProps & { apiCode: lambda.Code }) {
    super(scope, id, props);
    const { database, logs, summary, api, removalPolicy } = stackConfig;
    // テンプレートには接続 URL を埋め込まず、Lambda が実行時に参照するシークレットの ARN を渡す。
    const secretArn = new cdk.CfnParameter(this, database.parameterId, database.parameter);
    // 既存のシークレットを参照する。
    const secret = Secret.fromSecretCompleteArn(this, database.secretId, secretArn.valueAsString);

    // 初回実行時の自動作成に任せず、保持期間と削除ポリシーをスタックで管理する。
    const logGroup = new LogGroup(this, logs.id, {
      logGroupName: logs.name,
      retention: logs.retention,
      removalPolicy,
    });
    (logGroup.node.defaultChild as cdk.CfnResource).overrideLogicalId(logs.logicalId);

    // Lambda と API Gateway を定義する。
    const fn = new lambda.Function(this, summary.id, {
      functionName: summary.functionName,
      runtime: summary.runtime,
      handler: summary.handler,
      code: props.apiCode,
      timeout: summary.timeout,
      memorySize: summary.memorySize,
      logGroup,
      environment: { DATABASE_SECRET_ARN: secret.secretArn },
    });
    (fn.node.defaultChild as cdk.CfnResource).overrideLogicalId(summary.logicalId);
    secret.grantRead(fn);

    // API Gateway の HTTP API を定義する。
    const dashboard = new HttpApi(this, api.id, { apiName: api.name, corsPreflight: api.cors });
    // API Gateway のリソース名は Lambda の関数名と同じにする。
    (dashboard.node.defaultChild as cdk.CfnResource).overrideLogicalId(api.logicalId);
    dashboard.addRoutes({
      path: api.path,
      methods: [api.method],
      integration: new HttpLambdaIntegration(api.integrationId, fn),
    });

    // ================================================================================
    // 成果物
    // ================================================================================
    new cdk.CfnOutput(this, api.outputId, { value: dashboard.apiEndpoint });

    // 参照している既存のシークレットと DB はスタックの管理外。
    cdk.RemovalPolicies.of(this).apply(removalPolicy);
  }
}
