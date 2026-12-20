import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as rds from "aws-cdk-lib/aws-rds";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import { Duration } from "aws-cdk-lib/core";
import type { Construct } from "constructs";
import { stackConfig } from "../config/stack";

/** インターネットへの経路を持たない検証用 DB と、Lambda 用の接続経路を作る。 */
export function createDataLayer(scope: Construct) {
  const { network: n, database: d, removalPolicy } = stackConfig;
  const vpc = new ec2.Vpc(scope, n.id, {
    vpcName: n.name,
    ipAddresses: ec2.IpAddresses.cidr(n.cidr),
    maxAzs: n.azs,
    natGateways: 0,
    subnetConfiguration: [{ name: n.subnet, subnetType: ec2.SubnetType.PRIVATE_ISOLATED }],
  });
  const group = (id: string) => new ec2.SecurityGroup(scope, id, { vpc, allowAllOutbound: false });
  const clients = group(n.client);
  const database = group(n.db);
  const endpoint = group(n.endpoint);
  clients.connections.allowTo(database, ec2.Port.tcp(d.port));
  clients.connections.allowTo(endpoint, ec2.Port.tcp(443));
  // NAT を使わずプライベート DNS で Secrets Manager に接続する。
  const subnets = { subnetType: ec2.SubnetType.PRIVATE_ISOLATED };
  vpc.addInterfaceEndpoint(n.secrets, {
    service: ec2.InterfaceVpcEndpointAwsService.SECRETS_MANAGER,
    securityGroups: [endpoint],
    open: false,
    privateDnsEnabled: true,
    subnets,
  });
  const db = new rds.DatabaseInstance(scope, d.id, {
    vpc,
    vpcSubnets: subnets,
    securityGroups: [database],
    instanceIdentifier: d.name,
    databaseName: d.dbName,
    port: d.port,
    engine: rds.DatabaseInstanceEngine.postgres({ version: d.version }),
    credentials: rds.Credentials.fromGeneratedSecret(d.admin, { secretName: d.adminName }),
    instanceType: d.instanceType,
    allocatedStorage: d.storage,
    storageType: rds.StorageType.GP3,
    publiclyAccessible: false,
    multiAz: false,
    storageEncrypted: true,
    backupRetention: Duration.days(0),
    deletionProtection: false,
    removalPolicy,
  });
  if (!db.secret) throw new Error("管理用シークレットがありません");
  const reader = new Secret(scope, d.readerId, {
    secretName: d.readerName,
    removalPolicy,
    generateSecretString: {
      secretStringTemplate: JSON.stringify({ username: d.reader }),
      generateStringKey: "password",
      excludePunctuation: true,
    },
  });
  return {
    vpc,
    vpcSubnets: subnets,
    securityGroups: [clients],
    admin: db.secret,
    reader,
    host: db.dbInstanceEndpointAddress,
  };
}
