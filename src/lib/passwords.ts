/**
 * Client portal passwords: PBKDF2-SHA256 with a random 16-byte salt.
 * Stored as `pbkdf2-sha256$<iterations>$<salt b64url>$<hash b64url>`.
 * 100,000 iterations is the most Cloudflare Workers allow for PBKDF2.
 */

const ALGO = "pbkdf2-sha256";
export const PBKDF2_ITERATIONS = 100_000;
const encoder = new TextEncoder();

function toB64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return `${ALGO}$${iterations}$${toB64url(salt)}$${toB64url(hash)}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [algo, it, saltText, hashText] = (stored ?? "").split("$");
  const iterations = Number(it);
  const salt = saltText ? fromB64url(saltText) : null;
  const expected = hashText ? fromB64url(hashText) : null;
  if (algo !== ALGO || !Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS || !salt || !expected) {
    // Do the same work as a real check, so a missing account takes as long as a wrong password.
    await derive(password, new Uint8Array(16), PBKDF2_ITERATIONS);
    return false;
  }
  return sameBytes(await derive(password, salt, iterations), expected);
}

/** Why a new password can't be used, or null if it's fine. */
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < 8) return "Use at least 8 characters for your password.";
  if (password.length > 200) return "That password is too long.";
  if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) return "Your password can't be your email address.";
  return null;
}

/** Hex SHA-256, used to store session and link tokens without keeping the tokens themselves. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A 256-bit random token for cookies and one-time links. */
export function secureToken(): string {
  return toB64url(crypto.getRandomValues(new Uint8Array(32)));
}
