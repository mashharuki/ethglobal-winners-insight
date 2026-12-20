import { Template } from "aws-cdk-lib/assertions";
import { Code } from "aws-cdk-lib/aws-lambda";
import { App } from "aws-cdk-lib/core";
import { stackConfig } from "../config/stack";
import { CdkStack } from "../lib/cdk-stack";

const stack = new CdkStack(new App(), "TestStack", {
  apiCode: Code.fromInline("exports.handler=async()=>({})"),
});
const template = Template.fromStack(stack);

test("公開するルートは大会集計の GET だけ。接続先はシークレットの ARN で指定する", () => {
  template.resourceCountIs("AWS::ApiGatewayV2::Route", 1);
  template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
    RouteKey: "GET /v1/events/{eventSlug}/summary",
  });
  template.hasResourceProperties("AWS::ApiGatewayV2::Integration", { PayloadFormatVersion: "2.0" });
  template.hasResourceProperties("AWS::Lambda::Function", {
    Handler: "src/index.handler",
    Environment: { Variables: { DATABASE_SECRET_ARN: { Ref: "DatabaseSecretArn" } } },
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
  template.resourceCountIs("AWS::Logs::LogGroup", 1);
  expect(resources[logs.logicalId].Properties).toMatchObject({
    LogGroupName: `/aws/lambda/${summary.functionName}`,
    RetentionInDays: 1,
  });
  expect(resources[api.logicalId].Properties.Name).toBe(api.name);
});

test("スタックの削除・置換時に検証用リソースを残さず、既存のシークレットは管理しない", () => {
  template.resourceCountIs("AWS::SecretsManager::Secret", 0);
  for (const type of [
    "AWS::Lambda::Function",
    "AWS::Logs::LogGroup",
    "AWS::ApiGatewayV2::Api",
    "AWS::IAM::Role",
  ]) {
    template.hasResource(type, { DeletionPolicy: "Delete", UpdateReplacePolicy: "Delete" });
  }
});
