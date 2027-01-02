import { Template } from "aws-cdk-lib/assertions";
import { Code } from "aws-cdk-lib/aws-lambda";
import { App } from "aws-cdk-lib/core";
import { stackConfig } from "../config/stack";
import { CdkStack } from "../lib/cdk-stack";

const stack = new CdkStack(new App(), "TestStack", {
  importCode: Code.fromInline("exports.handler=async()=>({})"),
  agentCode: Code.fromInline("exports.handler=async()=>({})"),
  toolsCode: Code.fromInline("exports.handler=async()=>({})"),
  apiCode: Code.fromInline("exports.handler=async()=>({})"),
});
const template = Template.fromStack(stack);

test("OpenAPI の全 GET ルートを公開し、管理用関数は API に接続しない", () => {
  template.resourceCountIs("AWS::ApiGatewayV2::Route", 10);
  template.hasResourceProperties("AWS::ApiGatewayV2::Route", { RouteKey: "POST /v1/chat" });
  for (const path of stackConfig.api.paths) {
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", { RouteKey: `GET ${path}` });
  }
  const integrations = template.findResources("AWS::ApiGatewayV2::Integration");
  for (const resource of Object.values(integrations)) {
    expect(JSON.stringify(resource.Properties.IntegrationUri)).toContain(
      stackConfig.summary.logicalId,
    );
  }
});

test("RDS は暗号化された隔離サブネットに配置し、接続は Lambda からだけ許可する", () => {
  template.resourceCountIs("AWS::EC2::Subnet", 2);
  template.resourceCountIs("AWS::EC2::NatGateway", 0);
  template.resourceCountIs("AWS::EC2::InternetGateway", 0);
  template.hasResourceProperties("AWS::EC2::VPCEndpoint", {
    VpcEndpointType: "Interface",
    PrivateDnsEnabled: true,
  });
  template.hasResourceProperties("AWS::RDS::DBInstance", {
    Engine: "postgres",
    PubliclyAccessible: false,
    StorageEncrypted: true,
    BackupRetentionPeriod: 0,
  });
  const ingress = Object.values(template.findResources("AWS::EC2::SecurityGroupIngress"));
  expect(ingress.map((x) => x.Properties.FromPort).sort()).toEqual([443, 5432]);
  for (const rule of ingress)
    expect(JSON.stringify(rule.Properties.SourceSecurityGroupId)).toContain("LambdaClients");
});
test("API の環境と実行ロールから管理用シークレットを除外する", () => {
  template.resourceCountIs("AWS::SecretsManager::Secret", 2);
  const vars =
    template.toJSON().Resources[stackConfig.summary.logicalId].Properties.Environment.Variables;
  expect(vars.DATABASE_SECRET_ARN.Ref).toContain("ReaderSecret");
  expect(vars.ADMIN_SECRET_ARN).toBeUndefined();
  const policies = Object.entries(template.findResources("AWS::IAM::Policy")).filter(([key]) =>
    key.startsWith(stackConfig.summary.id),
  );
  expect(JSON.stringify(policies)).toContain("ReaderSecret");
  expect(JSON.stringify(policies)).not.toContain("PostgresSecret");
  template.hasResourceProperties("AWS::Lambda::Function", {
    FunctionName: stackConfig.importer.functionName,
    ReservedConcurrentExecutions: 1,
  });
  template.hasResourceProperties("AWS::Budgets::Budget", {
    Budget: { BudgetType: "COST", TimeUnit: "MONTHLY" },
  });
});

test("検証用 Lambda は Node.js 26 で動作し、指定のロググループに 1 日だけ保存する", () => {
  const { summary, logs, api } = stackConfig;
  const resources = template.toJSON().Resources;
  expect(resources[summary.logicalId].Properties).toMatchObject({
    Runtime: "nodejs26.x",
    FunctionName: summary.functionName,
    LoggingConfig: { LogGroup: { Ref: logs.logicalId } },
  });
  template.resourceCountIs("AWS::Logs::LogGroup", 4);
  template.allResourcesProperties("AWS::Logs::LogGroup", { RetentionInDays: 1 });
  expect(resources[logs.logicalId].Properties).toMatchObject({
    LogGroupName: `/aws/lambda/${summary.functionName}`,
    RetentionInDays: 1,
  });
  expect(resources[api.logicalId].Properties.Name).toBe(api.name);
});

test("スタックの削除・置換時に検証用リソースを残さない", () => {
  for (const type of [
    "AWS::Lambda::Function",
    "AWS::Logs::LogGroup",
    "AWS::ApiGatewayV2::Api",
    "AWS::IAM::Role",
    "AWS::DynamoDB::Table",
    "AWS::RDS::DBInstance",
    "AWS::SecretsManager::Secret",
  ]) {
    template.hasResource(type, { DeletionPolicy: "Delete", UpdateReplacePolicy: "Delete" });
  }
});

test("招待限定のストリーミング関数と DB 操作の権限を分離する", () => {
  const { chat } = stackConfig;
  template.hasResourceProperties("AWS::Cognito::UserPool", {
    AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
  });
  template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
    AllowedOAuthFlows: ["code"],
    GenerateSecret: false,
  });
  template.hasResourceProperties("AWS::Lambda::Url", {
    InvokeMode: "RESPONSE_STREAM",
    Cors: { AllowOrigins: [chat.origin] },
  });
  const policies = Object.entries(template.findResources("AWS::IAM::Policy"));
  const policy = (name: string) => JSON.stringify(policies.filter(([id]) => id.startsWith(name)));
  template.hasResourceProperties("AWS::DynamoDB::Table", {
    TableName: chat.historyName,
    BillingMode: "PAY_PER_REQUEST",
    KeySchema: [
      { AttributeName: "owner", KeyType: "HASH" },
      { AttributeName: "id", KeyType: "RANGE" },
    ],
  });
  expect(policy(chat.agentId)).toContain("dynamodb:Query");
  expect(policy(chat.agentId)).not.toContain("dynamodb:Scan");
  expect(policy(chat.toolsId)).not.toContain("dynamodb:");
  expect(policy(stackConfig.summary.id)).not.toContain("dynamodb:");
  expect(policy(chat.agentId)).toContain("bedrock:InvokeModelWithResponseStream");
  expect(policy(chat.agentId)).not.toContain("secretsmanager:");
  expect(policy(chat.toolsId)).toContain("ReaderSecret");
  expect(policy(chat.toolsId)).not.toMatch(/bedrock:|PostgresSecret/);
  expect(policy(stackConfig.summary.id)).not.toContain("bedrock:");
});

test("料金の主要な集計対象すべてに Project を付与する", () => {
  const tag = { Key: "Project", Value: "ethglobal-winners-insight" };
  for (const type of [
    "AWS::DynamoDB::Table",
    "AWS::RDS::DBInstance",
    "AWS::EC2::VPCEndpoint",
    "AWS::Lambda::Function",
    "AWS::SecretsManager::Secret",
    "AWS::Logs::LogGroup",
  ]) {
    const resources = Object.values(template.findResources(type));
    expect(resources.length).toBeGreaterThan(0);
    for (const resource of resources) expect(resource.Properties.Tags).toContainEqual(tag);
  }
});
