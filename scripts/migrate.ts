import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";

function loadEnvFile(filename: string) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const url = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();

  if (!url) {
    console.error(
      "ERROR: TURSO_DATABASE_URL no está configurada. Defínela en .env.local antes de ejecutar migraciones."
    );
    process.exit(1);
  }

  const client = createClient({
    url,
    authToken: authToken || undefined,
  });

  const migrationsDir = path.resolve(process.cwd(), "db/migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      )
    `);

    const applied = await client.execute(
      "SELECT version FROM schema_migrations"
    );
    const appliedSet = new Set(
      applied.rows.map((r) => String(r.version ?? ""))
    );

    for (const file of files) {
      if (appliedSet.has(file)) {
        console.log(`[skip] ${file} ya fue aplicada.`);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`[apply] Ejecutando migración ${file} en Turso...`);
      await client.executeMultiple(sql);
      await client.execute({
        sql: "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)",
        args: [file, new Date().toISOString()],
      });
      console.log(`[ok] ${file} aplicada correctamente.`);
    }
  } finally {
    client.close();
  }
}

main().catch((error) => {
  console.error("Error aplicando migraciones en Turso:", error);
  process.exit(1);
});
