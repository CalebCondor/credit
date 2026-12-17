import "server-only";
import { cookies, headers } from "next/headers";
import { generateOpaqueToken, hmacIdentifier } from "./crypto";
import { serverEnv } from "./env";

export const VISITOR_COOKIE_NAME = "credit_pe_visitor";
const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 días

export interface VisitorContext {
  requesterHash: string;
  ip: string;
  ipHash: string;
  userAgent: string;
}

export async function getRequestMeta(): Promise<{ ip: string; userAgent: string }> {
  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() || hdrs.get("x-real-ip") || "127.0.0.1";
  const userAgent = hdrs.get("user-agent") || "unknown";
  return { ip, userAgent };
}

/**
 * Lee el identificador anónimo del navegador (sin requerir login ni registro)
 * para aislar consultas y consentimientos propios del titular.
 */
export async function getVisitorContext(): Promise<VisitorContext> {
  const [cookieStore, meta] = await Promise.all([cookies(), getRequestMeta()]);
  const rawCookie = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  const ipHash = hmacIdentifier("ip", meta.ip);

  const requesterHash = rawCookie
    ? hmacIdentifier("visitor", rawCookie)
    : hmacIdentifier("visitor-ip", `${meta.ip}|${meta.userAgent.slice(0, 80)}`);

  return {
    requesterHash,
    ip: meta.ip,
    ipHash,
    userAgent: meta.userAgent,
  };
}

/**
 * Usado en Server Actions y Route Handlers para asegurar que exista una cookie
 * HttpOnly anónima estable para el ciudadano sin pedirle crear cuenta.
 */
export async function ensureVisitorContext(): Promise<VisitorContext> {
  const [cookieStore, meta] = await Promise.all([cookies(), getRequestMeta()]);
  let rawCookie = cookieStore.get(VISITOR_COOKIE_NAME)?.value;

  if (!rawCookie) {
    rawCookie = generateOpaqueToken(24);
    cookieStore.set(VISITOR_COOKIE_NAME, rawCookie, {
      httpOnly: true,
      secure: serverEnv.isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: VISITOR_COOKIE_MAX_AGE,
    });
  }

  return {
    requesterHash: hmacIdentifier("visitor", rawCookie),
    ip: meta.ip,
    ipHash: hmacIdentifier("ip", meta.ip),
    userAgent: meta.userAgent,
  };
}
