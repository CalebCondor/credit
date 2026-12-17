import "server-only";
import {
  createClient,
  type Client,
  type InArgs,
  type ResultSet,
  type Transaction,
} from "@libsql/client";
import { serverEnv } from "./env";

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "Turso (libSQL) no está configurado. Define TURSO_DATABASE_URL y TURSO_AUTH_TOKEN en .env.local y ejecuta `npm run db:migrate`."
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

declare global {
  var __creditTursoClient: Client | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(serverEnv.tursoDatabaseUrl);
}

export function getDbClient(): Client {
  const url = serverEnv.tursoDatabaseUrl;
  if (!url) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__creditTursoClient) {
    globalThis.__creditTursoClient = createClient({
      url,
      authToken: serverEnv.tursoAuthToken ?? undefined,
    });
  }

  return globalThis.__creditTursoClient;
}

export async function executeSql(
  sql: string,
  args: InArgs = []
): Promise<ResultSet> {
  const client = getDbClient();
  return client.execute({ sql, args });
}

export async function withTransaction<T>(
  callback: (tx: Transaction) => Promise<T>
): Promise<T> {
  const client = getDbClient();
  const tx = await client.transaction("write");
  try {
    const result = await callback(tx);
    await tx.commit();
    return result;
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  } finally {
    tx.close();
  }
}

export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  migrated: boolean;
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      migrated: false,
      error: "TURSO_DATABASE_URL no definida en el entorno.",
    };
  }

  try {
    await executeSql("SELECT 1 AS ok");
    const migRes = await executeSql(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'credit_subjects' LIMIT 1"
    );
    return {
      configured: true,
      connected: true,
      migrated: migRes.rows.length > 0,
    };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      migrated: false,
      error: error instanceof Error ? error.message : "Error de conexión a Turso",
    };
  }
}
