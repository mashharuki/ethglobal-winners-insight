import * as cognito from "aws-cdk-lib/aws-cognito";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { LogGroup } from "aws-cdk-lib/aws-logs";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import { CfnOutput, type Stack } from "aws-cdk-lib/core";
import { stackConfig } from "../config/stack";

export function createChat(
  scope: Stack,
  code: { agentCode: lambda.Code; toolsCode: lambda.Code },
  options: Omit<lambda.FunctionProps, "code">,
  environment: Record<string, string>,
  reader: ISecret,
) {
  const { chat: c, logs, removalPolicy, summary, runtime, handler } = stackConfig;
  const pool = new cognito.UserPool(scope, c.poolId, {
    userPoolName: c.poolName,
    selfSignUpEnabled: false,
    signInAliases: { email: true },
    signInCaseSensitive: false,
    removalPolicy,
    accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
  });
  const client = pool.addClient(c.clientId, {
    generateSecret: false,
    preventUserExistenceErrors: true,
    accessTokenValidity: c.tokenLifetime,
    oAuth: {
      flows: { authorizationCodeGrant: true },
      scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.COGNITO_ADMIN],
      callbackUrls: [`${c.origin}/`],
      logoutUrls: [`${c.origin}/`],
    },
  });
  const domain = pool.addDomain(c.domainId, { cognitoDomain: { domainPrefix: c.domainPrefix } });
  const log = (id: string, name: string) =>
    new LogGroup(scope, id, {
      logGroupName: `/aws/lambda/${name}`,
      retention: logs.retention,
      removalPolicy,
    });
  // DB に入れる関数は非公開。Agent は VPC 外から IAM でこの関数だけを呼ぶ。
  const tools = new lambda.Function(scope, c.toolsId, {
    ...options,
    code: code.toolsCode,
    functionName: c.toolsName,
    timeout: summary.timeout,
    memorySize: summary.memorySize,
    reservedConcurrentExecutions: c.concurrency,
    logGroup: log(c.toolsLogs, c.toolsName),
    environment: { ...environment, DATABASE_SECRET_ARN: reader.secretArn },
  });
  reader.grantRead(tools);
  // 1会話を1項目で保存し、Cognito の sub を指定した Query だけで本人の履歴を取得する。
  const history = new Table(scope, c.historyId, {
    tableName: c.historyName,
    partitionKey: { name: "owner", type: AttributeType.STRING },
    sortKey: { name: "id", type: AttributeType.STRING },
    billingMode: BillingMode.PAY_PER_REQUEST,
    removalPolicy,
  });
  const agent = new lambda.Function(scope, c.agentId, {
    runtime,
    handler,
    code: code.agentCode,
    functionName: c.agentName,
    timeout: c.timeout,
    memorySize: c.memory,
    reservedConcurrentExecutions: c.concurrency,
    logGroup: log(c.agentLogs, c.agentName),
    environment: {
      CHAT_HISTORY_TABLE: history.tableName,
      CHAT_POOL_ID: pool.userPoolId,
      CHAT_CLIENT_ID: client.userPoolClientId,
      BEDROCK_MODEL_ID: c.model,
      TOOLS_FUNCTION: tools.functionName,
    },
  });
  // 履歴にアクセスできるのは認証を行う関数だけ。全件走査やテーブル管理権限は付与しない。
  agent.addToRolePolicy(
    new PolicyStatement({
      actions: ["dynamodb:Query", "dynamodb:PutItem", "dynamodb:DeleteItem"],
      resources: [history.tableArn],
    }),
  );
  tools.grantInvoke(agent);
  const profile = `arn:${scope.partition}:bedrock:${scope.region}:${scope.account}:inference-profile/${c.model}`;
  // 日本の推論プロファイルと、その経由先の Nova 2 Lite に限定する。
  agent.addToRolePolicy(
    new PolicyStatement({
      actions: ["bedrock:InvokeModelWithResponseStream"],
      resources: [
        profile,
        ...c.regions.map(
          (r) => `arn:${scope.partition}:bedrock:${r}::foundation-model/${c.model.slice(3)}`,
        ),
      ],
    }),
  );
  // ブラウザーは Cognito のアクセストークンを送る。認証は agent.ts 内で行い、CORS は配信元に限定する。
  const url = agent.addFunctionUrl({
    authType: lambda.FunctionUrlAuthType.NONE,
    invokeMode: lambda.InvokeMode.RESPONSE_STREAM,
    cors: {
      allowedOrigins: [c.origin],
      allowedMethods: [lambda.HttpMethod.POST],
      allowedHeaders: ["authorization", "content-type"],
    },
  });
  new CfnOutput(scope, c.outputs.url, { value: url.url });
  new CfnOutput(scope, c.outputs.pool, { value: pool.userPoolId });
  new CfnOutput(scope, c.outputs.client, { value: client.userPoolClientId });
  new CfnOutput(scope, c.outputs.domain, { value: domain.baseUrl() });
}
