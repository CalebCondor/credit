import "server-only";

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const serverEnv = {
  get databaseUrl(): string | null {
    const url = process.env.DATABASE_URL?.trim();
    return url ? url : null;
  },

  get databaseSsl(): boolean {
    return process.env.DATABASE_SSL === "true";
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
    // Clave determinística exclusivamente para desarrollo local cuando aún no se configura .env.local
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

  get rateLimitQueriesPerHour(): number {
    return parsePositiveInt(process.env.RATE_LIMIT_QUERIES_PER_HOUR, 15);
  },

  get rateLimitQueriesPerDay(): number {
    return parsePositiveInt(process.env.RATE_LIMIT_QUERIES_PER_DAY, 60);
  },

  get rateLimitAuthPer15Min(): number {
    return parsePositiveInt(process.env.RATE_LIMIT_AUTH_PER_15MIN, 20);
  },

  get consentValidityHours(): number {
    return parsePositiveInt(process.env.CONSENT_VALIDITY_HOURS, 24);
  },

  providers: {
    sbs: {
      get baseUrl() {
        return process.env.SBS_API_BASE_URL?.trim() || null;
      },
      get clientId() {
        return process.env.SBS_CLIENT_ID?.trim() || null;
      },
      get clientSecret() {
        return process.env.SBS_CLIENT_SECRET?.trim() || null;
      },
    },
    equifax: {
      get baseUrl() {
        return process.env.EQUIFAX_API_BASE_URL?.trim() || null;
      },
      get clientId() {
        return process.env.EQUIFAX_CLIENT_ID?.trim() || null;
      },
      get clientSecret() {
        return process.env.EQUIFAX_CLIENT_SECRET?.trim() || null;
      },
      get productCode() {
        return process.env.EQUIFAX_PRODUCT_CODE?.trim() || "INFOCORP_BASIC";
      },
    },
    sentinel: {
      get baseUrl() {
        return process.env.SENTINEL_API_BASE_URL?.trim() || null;
      },
      get apiKey() {
        return process.env.SENTINEL_API_KEY?.trim() || null;
      },
      get clientCode() {
        return process.env.SENTINEL_CLIENT_CODE?.trim() || null;
      },
    },
    xchange: {
      get baseUrl() {
        return process.env.XCHANGE_API_BASE_URL?.trim() || null;
      },
      get apiKey() {
        return process.env.XCHANGE_API_KEY?.trim() || null;
      },
    },
    reniec: {
      get baseUrl() {
        return process.env.RENIEC_API_BASE_URL?.trim() || null;
      },
      get apiToken() {
        return process.env.RENIEC_API_TOKEN?.trim() || null;
      },
    },
  },
};
