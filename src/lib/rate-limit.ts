import "server-only";
import { query } from "./db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: Date;
}

/**
 * Rate limiting atómico sobre PostgreSQL para evitar barridos masivos de DNI
 * o ataques de fuerza bruta, sin requerir servicios externos adicionales.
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
  const resetAt = new Date(windowStart.getTime() + windowMs);

  const res = await query<{ request_count: number; window_start: Date }>(
    `
    INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count, updated_at)
    VALUES ($1, $2, 1, NOW())
    ON CONFLICT (bucket_key)
    DO UPDATE SET
      request_count = CASE
        WHEN rate_limit_buckets.window_start < $2 THEN 1
        ELSE rate_limit_buckets.request_count + 1
      END,
      window_start = CASE
        WHEN rate_limit_buckets.window_start < $2 THEN $2
        ELSE rate_limit_buckets.window_start
      END,
      updated_at = NOW()
    RETURNING request_count, window_start
    `,
    [bucketKey, windowStart.toISOString()]
  );

  const count = res.rows[0]?.request_count ?? 1;
  const allowed = count <= limit;
  const remaining = Math.max(0, limit - count);

  return {
    allowed,
    remaining,
    limit,
    resetAt,
  };
}
