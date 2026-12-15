/**
 * Tokens for client portal sessions and one-time links. Only SHA-256 hashes of them are stored,
 * so a copy of the database can't be used to sign in.
 */

const encoder = new TextEncoder();

function toB64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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

/** A uniformly random 6-digit sign-in code, leading zeros kept. */
export function signInCode(): string {
  const limit = 4_294_000_000; // the largest multiple of 1,000,000 below 2^32, so every code is equally likely
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return String(buf[0] % 1_000_000).padStart(6, "0");
}

/** What someone typed as a code, with spaces and dashes taken out, or null if it can't be one. */
export function cleanCode(input: unknown): string | null {
  const code = typeof input === "string" ? input.replace(/[\s-]/g, "") : "";
  return /^\d{6}$/.test(code) ? code : null;
}
