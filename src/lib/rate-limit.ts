import "server-only";
import { executeSql } from "./db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: Date;
}

/**
 * Rate limiting atómico sobre Turso (libSQL) para evitar barridos masivos de DNI.
 */
export async function consumeRateLimit(params: {
  bucketKey: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const { bucketKey, limit, windowSeconds } = params;
  const now = new Date();
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const windowStartIso = windowStart.toISOString();
  const nowIso = now.toISOString();
  const resetAt = new Date(windowStart.getTime() + windowMs);

  const res = await executeSql(
    `
    INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count, updated_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT (bucket_key)
    DO UPDATE SET
      request_count = CASE
        WHEN rate_limit_buckets.window_start < excluded.window_start THEN 1
        ELSE rate_limit_buckets.request_count + 1
      END,
      window_start = CASE
        WHEN rate_limit_buckets.window_start < excluded.window_start THEN excluded.window_start
        ELSE rate_limit_buckets.window_start
      END,
      updated_at = excluded.updated_at
    RETURNING request_count
    `,
    [bucketKey, windowStartIso, nowIso]
  );

  const count = Number(res.rows[0]?.request_count ?? 1);
  const allowed = count <= limit;
  const remaining = Math.max(0, limit - count);

  return {
    allowed,
    remaining,
    limit,
    resetAt,
  };
}
