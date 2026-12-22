#!/usr/bin/env node
import { resolve } from "node:path";
import { Code } from "aws-cdk-lib/aws-lambda";
import * as cdk from "aws-cdk-lib/core";
import { stackConfig } from "../config/stack";
import { CdkStack } from "../lib/cdk-stack";

const app = new cdk.App();
new CdkStack(app, stackConfig.stack.id, {
  stackName: stackConfig.stack.name,
  // cdk.json のビルドで生成した Lambda 本体と集計 SQL をまとめて配布する。
  importCode: Code.fromAsset(resolve(__dirname, "../../api/dist/import")),
  agentCode: Code.fromAsset(resolve(__dirname, "../../api/dist/agent")),
  toolsCode: Code.fromAsset(resolve(__dirname, "../../api/dist/tools")),
  apiCode: Code.fromAsset(resolve(__dirname, "../../api/dist/api")),
});
