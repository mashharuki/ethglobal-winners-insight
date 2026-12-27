import { connect, migrate } from "@ewi/db";
import { readConfig } from "../config/settings.js";
import { refreshNews } from "./refresh.js";

const { databaseUrl } = readConfig();
if (!databaseUrl) throw new Error("DATABASE_URL が必要です");
const client = connect(databaseUrl);
await client.connect();
try {
  await migrate(client);
  await refreshNews((sql, params) => client.query(sql, params));
} finally {
  await client.end();
}
