import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type pg from "pg";

/** 検証スタックで発行する JSON 形式の認証情報を読む。 */
export async function credentials(secretId: string) {
  const { SecretString } = await new SecretsManagerClient({ maxAttempts: 2 }).send(
    new GetSecretValueCommand({ SecretId: secretId }),
    { abortSignal: AbortSignal.timeout(3500) },
  );
  if (!SecretString) throw new Error("認証情報が空です");
  const { username, password } = JSON.parse(SecretString);
  if (typeof username !== "string" || !username || typeof password !== "string" || !password)
    throw new Error("認証情報の形式が不正です");
  return { user: username, password };
}

/** AWS では証明書を検証し、ローカルでは指定した PostgreSQL URL に接続する。 */
export async function connection(secretId?: string): Promise<pg.ClientConfig> {
  if (secretId && process.env.DB_HOST) {
    return {
      ...(await credentials(secretId)),
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT ?? 5432),
      database: process.env.DB_NAME,
      ssl: { rejectUnauthorized: true },
    };
  }
  if (!secretId && process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL };
  throw new Error("DB接続先が設定されていません");
}
