import "server-only";
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { serverEnv } from "./env";

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "PostgreSQL no está configurado. Define DATABASE_URL en .env.local y ejecuta `npm run db:migrate`."
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

declare global {
  var __creditPgPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(serverEnv.databaseUrl);
}

export function getPool(): Pool {
  const connectionString = serverEnv.databaseUrl;
  if (!connectionString) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__creditPgPool) {
    globalThis.__creditPgPool = new Pool({
      connectionString,
      ssl: serverEnv.databaseSsl ? { rejectUnauthorized: false } : undefined,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalThis.__creditPgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const pool = getPool();
  return pool.query<T>(sql, params);
}

export async function withTransaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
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
      error: "DATABASE_URL no definida en el entorno.",
    };
  }

  try {
    await query("SELECT 1");
    const migRes = await query<{ exists: boolean }>(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'credit_subjects'
      ) AS exists
    `);
    return {
      configured: true,
      connected: true,
      migrated: Boolean(migRes.rows[0]?.exists),
    };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      migrated: false,
      error: error instanceof Error ? error.message : "Error de conexión a PostgreSQL",
    };
  }
}
