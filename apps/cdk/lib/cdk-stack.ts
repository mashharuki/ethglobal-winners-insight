import { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { LogGroup } from "aws-cdk-lib/aws-logs";
import * as cdk from "aws-cdk-lib/core";
import type { Construct } from "constructs";
import { stackConfig } from "../config/stack";
import { createBudget } from "./budget";
import { createChat } from "./chat";
import { createDataLayer } from "./data";

interface Props extends cdk.StackProps {
  agentCode: lambda.Code;
  toolsCode: lambda.Code;
  apiCode: lambda.Code;
  importCode: lambda.Code;
}

/** 公開 API と、管理者が明示的に起動するデータ投入処理を分離する。 */
export class CdkStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    // タグ対応の子リソースに一括付与し、今後追加するリソースも集計対象にする。
    cdk.Tags.of(this).add(stackConfig.costTag.key, stackConfig.costTag.value);
    const { database, logs, summary, api, importer, removalPolicy, runtime, handler } = stackConfig;
    const { admin, reader, host, ...network } = createDataLayer(this);
    const options = { ...network, runtime, handler };
    const environment = {
      DB_HOST: host,
      DB_PORT: String(database.port),
      DB_NAME: database.dbName,
      NODE_EXTRA_CA_CERTS: "/var/runtime/ca-cert.pem",
    };
    const logGroup = new LogGroup(this, logs.id, {
      logGroupName: logs.name,
      retention: logs.retention,
      removalPolicy,
    });
    (logGroup.node.defaultChild as cdk.CfnResource).overrideLogicalId(logs.logicalId);
    const fn = new lambda.Function(this, summary.id, {
      ...options,
      functionName: summary.functionName,
      code: props.apiCode,
      timeout: summary.timeout,
      memorySize: summary.memorySize,
      reservedConcurrentExecutions: summary.concurrency,
      logGroup,
      environment: { ...environment, DATABASE_SECRET_ARN: reader.secretArn },
    });
    (fn.node.defaultChild as cdk.CfnResource).overrideLogicalId(summary.logicalId);
    reader.grantRead(fn);

    // 管理用の接続情報は投入関数だけに渡す。同時実行を抑えて二重投入を防ぐ。
    const loader = new lambda.Function(this, importer.id, {
      ...options,
      functionName: importer.functionName,
      code: props.importCode,
      timeout: importer.timeout,
      memorySize: importer.memorySize,
      reservedConcurrentExecutions: importer.concurrency,
      logGroup: new LogGroup(this, importer.logsId, {
        logGroupName: `/aws/lambda/${importer.functionName}`,
        retention: logs.retention,
        removalPolicy,
      }),
      environment: {
        ...environment,
        ADMIN_SECRET_ARN: admin.secretArn,
        READER_SECRET_ARN: reader.secretArn,
      },
    });
    admin.grantRead(loader);
    reader.grantRead(loader);
    const dashboard = new HttpApi(this, api.id, { apiName: api.name, corsPreflight: api.cors });
    (dashboard.node.defaultChild as cdk.CfnResource).overrideLogicalId(api.logicalId);
    const integration = new HttpLambdaIntegration(api.integrationId, fn);
    for (const path of api.paths) dashboard.addRoutes({ path, methods: [api.method], integration });
    dashboard.addRoutes({ path: api.chatPath, methods: [api.chatMethod], integration });
    createChat(this, props, options, environment, reader);
    createBudget(this);
    new cdk.CfnOutput(this, api.outputId, { value: dashboard.apiEndpoint });
    new cdk.CfnOutput(this, importer.outputId, { value: loader.functionName });
    cdk.RemovalPolicies.of(this).apply(removalPolicy);
  }
}
