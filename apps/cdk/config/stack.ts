import { CorsHttpMethod, HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { RetentionDays } from "aws-cdk-lib/aws-logs";
import { Duration, RemovalPolicy } from "aws-cdk-lib/core";

// 検証環境の物理名。別の環境を同じアカウント・リージョンに作る場合は接頭辞を分ける。
const prefix = "ewi-dev";
const functionName = `${prefix}-event-summary`;

/** 既存の CloudFormation 論理 ID を固定し、物理名の変更と分けて管理する。 */
export const stackConfig = {
  stack: { id: "CdkStack", name: "CdkStack" },
  removalPolicy: RemovalPolicy.DESTROY,
  database: {
    secretId: "DatabaseUrl",
    parameterId: "DatabaseSecretArn",
    parameter: {
      type: "String",
      noEcho: true,
      description: "Secrets Manager ARN for the read-only PostgreSQL URL",
    },
  },
  summary: {
    id: "EventSummary",
    logicalId: "EventSummary9D7D1245",
    functionName,
    runtime: Runtime.NODEJS_26_X,
    handler: "src/index.handler",
    memorySize: 256,
    timeout: Duration.seconds(15),
  },
  logs: {
    id: "EventSummaryLogs",
    logicalId: "EventSummaryLogGroup148B2FB0",
    name: `/aws/lambda/${functionName}`,
    retention: RetentionDays.ONE_DAY,
  },
  api: {
    id: "DashboardApi",
    logicalId: "DashboardApi9FF75625",
    name: `${prefix}-dashboard`,
    integrationId: "SummaryIntegration",
    outputId: "ApiBaseUrl",
    path: "/v1/events/{eventSlug}/summary",
    method: HttpMethod.GET,
    cors: { allowOrigins: ["*"], allowMethods: [CorsHttpMethod.GET] },
  },
};
