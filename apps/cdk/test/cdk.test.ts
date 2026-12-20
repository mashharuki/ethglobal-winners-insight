import { Template } from "aws-cdk-lib/assertions";
import { Code } from "aws-cdk-lib/aws-lambda";
import { App } from "aws-cdk-lib/core";
import { CdkStack } from "../lib/cdk-stack";

test("公開するルートは大会集計の GET だけ。接続先はシークレットの ARN で指定する", () => {
  const stack = new CdkStack(new App(), "TestStack", {
    apiCode: Code.fromInline("exports.handler=async()=>({})"),
  });
  const template = Template.fromStack(stack);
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
