import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CorsHttpMethod, HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { InstanceClass, InstanceSize, InstanceType } from "aws-cdk-lib/aws-ec2";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { RetentionDays } from "aws-cdk-lib/aws-logs";
import { PostgresEngineVersion } from "aws-cdk-lib/aws-rds";
import { Duration, RemovalPolicy } from "aws-cdk-lib/core";

// 検証環境の物理名。別の環境を同じアカウント・リージョンに作る場合は接頭辞を分ける。
// ルートの追加漏れを防ぐため公開 GET 一覧は OpenAPI を正本にする。
const spec = JSON.parse(
  readFileSync(resolve(__dirname, "../../../packages/openapi/openapi.json"), "utf8"),
);
const prefix = "ewi-dev";
// Amplify を再作成すると ID が変わる。運用 CLI は実際の ID を CDK に渡す。
const originalAppId = "d30k7gpvkp0jho";
const appId = process.env.EWI_AMPLIFY_APP_ID || originalAppId;
if (!/^d[a-z0-9]+$/.test(appId)) throw new Error("Amplify ID が不正です");
const functionName = `${prefix}-event-summary`;

/** 既存の CloudFormation 論理 ID を固定し、物理名の変更と分けて管理する。 */
export const stackConfig = {
  stack: { id: "CdkStack", name: "CdkStack" },
  // CDK、Amplify、Cost Explorer で同じキーと値を使う。
  costTag: { key: "Project", value: "ethglobal-winners-insight" },
  operations: {
    region: "ap-northeast-1",
    originalAppId,
    appName: `${prefix}-dashboard`,
    publisher: `${prefix}-github-amplify`,
    repo: "mashharuki/ethglobal-winners-insight",
    branch: "main",
    defaultBudget: 10,
  },
  removalPolicy: RemovalPolicy.DESTROY,
  network: {
    id: "Network",
    name: `${prefix}-vpc`,
    cidr: "10.40.0.0/16",
    azs: 2,
    subnet: "Isolated",
    client: "LambdaClients",
    db: "PostgresAccess",
    endpoint: "SecretsAccess",
    secrets: "SecretsEndpoint",
  },
  database: {
    id: "Postgres",
    name: `${prefix}-postgres`,
    dbName: "ewi",
    port: 5432,
    version: PostgresEngineVersion.VER_16,
    instanceType: InstanceType.of(InstanceClass.BURSTABLE4_GRAVITON, InstanceSize.MICRO),
    storage: 20,
    admin: "ewi_admin",
    adminName: `${prefix}/postgres/admin`,
    reader: "ewi_reader",
    readerId: "ReaderSecret",
    readerName: `${prefix}/postgres/reader`,
  },
  budget: {
    id: "MonthlyBudget",
    name: `${prefix}-account-monthly`,
    emailId: "BudgetEmail",
    amountId: "MonthlyBudgetUsd",
    threshold: 80,
  },
  importer: {
    id: "PublicImport",
    functionName: `${prefix}-public-import`,
    timeout: Duration.minutes(15),
    memorySize: 1024,
    logsId: "ImportLogs",
    outputId: "ImportFunctionName",
    concurrency: 1,
  },
  chat: {
    origin: `https://main.${appId}.amplifyapp.com`,
    historyId: "ChatHistory",
    historyName: `${prefix}-chat-history`,
    poolId: "ChatUsers",
    poolName: `${prefix}-chat-users`,
    clientId: "ChatClient",
    domainId: "ChatDomain",
    domainPrefix: `${prefix}-${appId}`,
    agentId: "ChatAgent",
    agentName: `${prefix}-chat-agent`,
    toolsId: "ChatTools",
    toolsName: `${prefix}-chat-tools`,
    agentLogs: "ChatAgentLogs",
    toolsLogs: "ChatToolsLogs",
    model: "jp.amazon.nova-2-lite-v1:0",
    regions: ["ap-northeast-1", "ap-northeast-3"],
    timeout: Duration.seconds(60),
    memory: 1024,
    concurrency: 2,
    tokenLifetime: Duration.minutes(30),
    outputs: {
      url: "ChatUrl",
      pool: "ChatPoolId",
      client: "ChatClientId",
      domain: "ChatDomainUrl",
    },
  },
  runtime: Runtime.NODEJS_26_X,
  handler: "src/index.handler",
  summary: {
    id: "EventSummary",
    logicalId: "EventSummary9D7D1245",
    functionName,
    concurrency: 5,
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
    paths: Object.keys(spec.paths).filter((path) => spec.paths[path].get),
    method: HttpMethod.GET,
    chatPath: "/v1/chat",
    chatMethod: HttpMethod.POST,
    cors: {
      allowOrigins: ["*"],
      allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST],
      allowHeaders: ["Content-Type"],
    },
  },
};
