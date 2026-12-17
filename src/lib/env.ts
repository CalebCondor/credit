import "server-only";

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const serverEnv = {
  get tursoDatabaseUrl(): string | null {
    const url = process.env.TURSO_DATABASE_URL?.trim();
    return url ? url : null;
  },

  get tursoAuthToken(): string | null {
    const token = process.env.TURSO_AUTH_TOKEN?.trim();
    return token ? token : null;
  },

  get isProduction(): boolean {
    return process.env.NODE_ENV === "production";
  },

  get dataEncryptionKey(): string {
    const key = process.env.DATA_ENCRYPTION_KEY?.trim();
    if (key) return key;
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "DATA_ENCRYPTION_KEY es obligatoria en producción (64 caracteres hex / 32 bytes)."
      );
    }
    return "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  },

  get dniHmacSecret(): string {
    const key = process.env.DNI_HMAC_SECRET?.trim();
    if (key) return key;
    if (process.env.NODE_ENV === "production") {
      throw new Error("DNI_HMAC_SECRET es obligatoria en producción.");
    }
    return "dev-local-dni-hmac-secret-change-in-production";
  },

  get sessionSecret(): string {
    const key = process.env.SESSION_SECRET?.trim();
    if (key) return key;
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET es obligatoria en producción.");
    }
    return "dev-local-session-secret-change-in-production";
  },

  get rateLimitUploadsPerHour(): number {
    return parsePositiveInt(process.env.RATE_LIMIT_UPLOADS_PER_HOUR, 30);
  },

  get rateLimitUploadsPerDay(): number {
    return parsePositiveInt(process.env.RATE_LIMIT_UPLOADS_PER_DAY, 120);
  },

  get consentValidityHours(): number {
    return parsePositiveInt(process.env.CONSENT_VALIDITY_HOURS, 24);
  },
};
