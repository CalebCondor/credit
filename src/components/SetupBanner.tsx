import { AlertTriangle, Terminal } from "lucide-react";

interface SetupBannerProps {
  dbHealth: {
    configured: boolean;
    connected: boolean;
    migrated: boolean;
    error?: string;
  };
}

export function SetupBanner({ dbHealth }: SetupBannerProps) {
  if (dbHealth.configured && dbHealth.connected && dbHealth.migrated) {
    return null;
  }

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-2 text-sm">
          <p className="font-semibold">
            {!dbHealth.configured
              ? "PostgreSQL pendiente de configuración (DATABASE_URL)"
              : !dbHealth.connected
                ? "No se pudo conectar con PostgreSQL"
                : "Esquema SQL pendiente de migración"}
          </p>
          {dbHealth.error && (
            <p className="text-xs text-amber-900/90 font-mono">{dbHealth.error}</p>
          )}
          <div className="rounded-lg bg-amber-950 text-amber-50 p-3 font-mono text-xs space-y-1">
            <div className="flex items-center gap-1.5 text-amber-300 mb-1">
              <Terminal className="h-3.5 w-3.5" />
              <span>Pasos de inicialización</span>
            </div>
            <p>1. cp .env.example .env.local</p>
            <p>2. Define DATABASE_URL y claves criptográficas en .env.local</p>
            <p>3. npm run db:migrate</p>
          </div>
        </div>
      </div>
    </div>
  );
}
