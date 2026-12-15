import type { Env } from "../env";

/**
 * Single-owner admin auth: one password (ADMIN_PASSWORD secret), a signed, expiring session cookie.
 * The cookie value is `<expiresAtSeconds>.<base64url HMAC-SHA256>`.
 */

export const SESSION_COOKIE = "bo_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // two weeks

const encoder = new TextEncoder();

function base64url(bytes: ArrayBuffer): string {
  let bin = "";
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/** Constant-time string comparison (both strings are hashed first so lengths never leak). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0 && a.length === b.length;
}

function sessionSecret(env: Pick<Env, "SESSION_SECRET" | "ADMIN_PASSWORD">): string | null {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.ADMIN_PASSWORD) return "derived:" + env.ADMIN_PASSWORD;
  return null;
}

export function adminConfigured(env: Pick<Env, "ADMIN_PASSWORD">): boolean {
  return Boolean(env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length >= 8);
}

export async function createSessionValue(
  env: Pick<Env, "SESSION_SECRET" | "ADMIN_PASSWORD">,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const secret = sessionSecret(env);
  if (!secret) throw new Error("ADMIN_PASSWORD is not set");
  const exp = String(nowSeconds + SESSION_TTL_SECONDS);
  return `${exp}.${await hmac(secret, "session:" + exp)}`;
}

export async function verifySessionValue(
  env: Pick<Env, "SESSION_SECRET" | "ADMIN_PASSWORD">,
  value: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const secret = sessionSecret(env);
  if (!secret || !value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) < nowSeconds) return false;
  return safeEqual(sig, await hmac(secret, "session:" + exp));
}

export async function checkPassword(env: Pick<Env, "ADMIN_PASSWORD">, attempt: string): Promise<boolean> {
  if (!adminConfigured(env)) return false;
  return safeEqual(attempt, env.ADMIN_PASSWORD!);
}

export const SESSION_MAX_AGE = SESSION_TTL_SECONDS;
