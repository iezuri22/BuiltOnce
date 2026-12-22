import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env";
import { secureToken, sha256Hex, signInCode } from "./tokens";
import { nowIso, randomId } from "./util";

/**
 * Client portal accounts. A client (a company) can have several people who sign in;
 * each sees every project of that client. There are no passwords: people sign in with a
 * one-time link or a 6-digit code we email them. Sessions live in the database so signing
 * out or removing someone from a team takes effect at once.
 */

export const CLIENT_COOKIE = "bo_client";
const SESSION_DAYS = 30;
const MAX_TOKEN = 128;
/** Wrong codes allowed on one emailed code before it stops working. */
export const MAX_CODE_ATTEMPTS = 5;
/** Sign-in and sign-up emails allowed to one address per hour. */
export const MAX_EMAILS_PER_HOUR = 5;
/** Old links are kept this long (unconfirmed sign-ups stay visible in admin), then deleted. */
const KEEP_LINKS_DAYS = 30;

export type LinkKind = "invite" | "login" | "signup";
const LINK_TTL: Record<LinkKind, number> = {
  invite: 14 * 86_400_000,
  login: 15 * 60_000,
  signup: 3 * 86_400_000,
};
/** A sign-in link made in admin, to send by hand when email isn't set up. */
export const ADMIN_LINK_TTL = 3 * 86_400_000;

export type ClientRole = "owner" | "member";
export const CLIENT_ROLES: Record<ClientRole, string> = { owner: "Owner", member: "Member" };

export interface ClientUser {
  id: string;
  client_id: string;
  name: string;
  email: string;
  role: ClientRole;
  /** 1 if they see prices, invoices and proposals. Owners always do: ask seesBilling. */
  billing: number;
  email_verified_at: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A signed-in person, with the client they belong to. */
export interface PortalUser extends ClientUser {
  client_name: string;
  client_company: string | null;
}

export interface ClientLink {
  id: string;
  kind: LinkKind;
  client_id: string | null;
  user_id: string | null;
  email: string;
  name: string | null;
  role: ClientRole;
  billing: number;
  code_hash: string | null;
  attempts: number;
  payload: string | null;
  created_by: string | null;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

const USER_COLUMNS = "u.id, u.client_id, u.name, u.email, u.role, u.billing, u.email_verified_at, u.last_login_at, u.created_at, u.updated_at";

export function isoIn(ms: number): string {
  return new Date(Date.now() + ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isClientRole(v: unknown): v is ClientRole {
  return v === "owner" || v === "member";
}

/** Whether someone sees prices, invoices, proposals and care plan fees. */
export const seesBilling = (u: Pick<ClientUser, "role" | "billing">): boolean => u.role === "owner" || Boolean(u.billing);

/** The company name people at this client see, falling back to the contact's name. */
export function clientLabel(u: { client_company: string | null; client_name: string }): string {
  return u.client_company || u.client_name;
}

/* ---------------- People ---------------- */

export function findUserByEmail(db: D1Database, email: string) {
  return db.prepare(`SELECT ${USER_COLUMNS} FROM client_users u WHERE u.email = ?`).bind(normalizeEmail(email)).first<ClientUser>();
}

export function emailTaken(db: D1Database, email: string) {
  return db.prepare("SELECT id, client_id FROM client_users WHERE email = ?").bind(normalizeEmail(email)).first<{ id: string; client_id: string }>();
}

export async function listClientUsers(db: D1Database, clientId: string): Promise<ClientUser[]> {
  const { results } = await db
    .prepare(`SELECT ${USER_COLUMNS} FROM client_users u WHERE u.client_id = ? ORDER BY u.role = 'owner' DESC, u.created_at`)
    .bind(clientId)
    .all<ClientUser>();
  return results ?? [];
}

export async function createClientUser(db: D1Database, input: { clientId: string; name: string; email: string; role: ClientRole; billing?: boolean }): Promise<string> {
  const id = randomId();
  await db
    .prepare("INSERT INTO client_users (id, client_id, name, email, role, billing) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, input.clientId, input.name.trim().slice(0, 200), normalizeEmail(input.email), input.role, input.billing === false ? 0 : 1)
    .run();
  return id;
}

/* ---------------- Sessions ---------------- */

/**
 * Sign this browser in. Any session it already had (someone else on a shared computer) ends first.
 * `verified` is true when they proved they own the email address: they used a link or code we emailed.
 */
export async function startClientSession(c: Context<AppEnv>, userId: string, opts: { verified?: boolean } = {}) {
  const db = c.env.DB;
  const token = secureToken();
  const old = await currentSessionId(c);
  const now = nowIso();
  await db.batch([
    ...(old ? [db.prepare("DELETE FROM client_sessions WHERE id = ?").bind(old)] : []),
    db.prepare("INSERT INTO client_sessions (id, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256Hex(token), userId, isoIn(SESSION_DAYS * 86_400_000)),
    opts.verified
      ? db.prepare("UPDATE client_users SET last_login_at = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").bind(now, now, userId)
      : db.prepare("UPDATE client_users SET last_login_at = ? WHERE id = ?").bind(now, userId),
    db.prepare("DELETE FROM client_sessions WHERE expires_at < ?").bind(now),
  ]);
  setCookie(c, CLIENT_COOKIE, token, { httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
}

/** The session id (a hash) for the current cookie, if there is one. */
export async function currentSessionId(c: Context<AppEnv>): Promise<string | null> {
  const token = getCookie(c, CLIENT_COOKIE);
  return token && token.length <= MAX_TOKEN ? sha256Hex(token) : null;
}

export async function loadClientUser(c: Context<AppEnv>): Promise<PortalUser | null> {
  const sessionId = await currentSessionId(c);
  if (!sessionId) return null;
  return c.env.DB.prepare(
    `SELECT ${USER_COLUMNS}, cl.name AS client_name, cl.company AS client_company
     FROM client_sessions s
     JOIN client_users u ON u.id = s.user_id
     JOIN clients cl ON cl.id = u.client_id
     WHERE s.id = ? AND s.expires_at > ?`,
  )
    .bind(sessionId, nowIso())
    .first<PortalUser>();
}

export async function endClientSession(c: Context<AppEnv>) {
  const sessionId = await currentSessionId(c);
  if (sessionId) await c.env.DB.prepare("DELETE FROM client_sessions WHERE id = ?").bind(sessionId).run();
  deleteCookie(c, CLIENT_COOKIE, { path: "/", secure: true });
}

/** Sign someone out on every other device, keeping this one. */
export function endOtherSessions(db: D1Database, userId: string, keepSessionId: string | null) {
  return db.prepare("DELETE FROM client_sessions WHERE user_id = ? AND id != ?").bind(userId, keepSessionId ?? "").run();
}

/* ---------------- One-time links: invites, sign-in links and codes, sign-ups ---------------- */

export interface NewLink {
  kind: LinkKind;
  email: string;
  clientId?: string | null;
  userId?: string | null;
  name?: string | null;
  role?: ClientRole;
  /** For an invite: whether they'll see billing. They do unless it's false. */
  billing?: boolean;
  createdBy?: string | null;
  /** Where to go after signing in ({ next }), or a sign-up's details. */
  payload?: unknown;
  /** Also make a 6-digit code (for links we email). */
  withCode?: boolean;
  ttlMs?: number;
}

/**
 * Make a one-time link. A newer link replaces any earlier unused one of the same kind for the same
 * person: earlier invites are deleted, earlier sign-in and sign-up links expire (an unconfirmed
 * sign-up stays listed in admin).
 */
export async function createLink(db: D1Database, input: NewLink): Promise<{ id: string; token: string; code: string | null }> {
  const token = secureToken();
  const id = await sha256Hex(token);
  const code = input.withCode ? signInCode() : null;
  const email = normalizeEmail(input.email);
  const now = nowIso();
  await db.batch([
    input.kind === "invite"
      ? db.prepare("DELETE FROM client_links WHERE kind = 'invite' AND email = ? AND used_at IS NULL").bind(email)
      : db.prepare("UPDATE client_links SET expires_at = ? WHERE kind = ? AND email = ? AND used_at IS NULL AND expires_at > ?").bind(now, input.kind, email, now),
    db.prepare("DELETE FROM client_links WHERE expires_at < ?").bind(isoIn(-KEEP_LINKS_DAYS * 86_400_000)),
    db
      .prepare(
        "INSERT INTO client_links (id, kind, client_id, user_id, email, name, role, billing, code_hash, payload, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        id,
        input.kind,
        input.clientId ?? null,
        input.userId ?? null,
        email,
        input.name?.trim().slice(0, 200) || null,
        input.role ?? "member",
        input.billing === false ? 0 : 1,
        code ? await sha256Hex(`${id}:${code}`) : null,
        input.payload === undefined ? null : JSON.stringify(input.payload),
        input.createdBy ?? null,
        isoIn(input.ttlMs ?? LINK_TTL[input.kind]),
      ),
  ]);
  return { id, token, code };
}

/** Forget a link whose email couldn't be sent, so it doesn't count against the hourly limit or wait in admin. */
export function dropLink(db: D1Database, linkId: string) {
  return db.prepare("DELETE FROM client_links WHERE id = ?").bind(linkId).run();
}

/** How many sign-in and sign-up emails went to this address in the last hour. */
export async function recentEmails(db: D1Database, email: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM client_links WHERE email = ? AND kind IN ('login', 'signup') AND code_hash IS NOT NULL AND created_at > ?")
    .bind(normalizeEmail(email), isoIn(-3_600_000))
    .first<{ n: number }>();
  return row?.n ?? 0;
}

function usable(link: ClientLink | null): link is ClientLink {
  return Boolean(link && !link.used_at && link.expires_at > nowIso() && link.attempts < MAX_CODE_ATTEMPTS);
}

/** A link that exists, is one of these kinds, hasn't been used and hasn't expired. */
export async function findLink(db: D1Database, token: string | undefined, kinds: LinkKind[]): Promise<ClientLink | null> {
  if (!token || token.length > MAX_TOKEN) return null;
  const link = await db.prepare("SELECT * FROM client_links WHERE id = ?").bind(await sha256Hex(token)).first<ClientLink>();
  return usable(link) && kinds.includes(link.kind) ? link : null;
}

/**
 * Check a 6-digit code someone typed for this email. Returns the link it belongs to, or null.
 * Each wrong code counts against every code still open for the address, so guessing runs out fast.
 */
export async function checkCode(db: D1Database, email: string, code: string): Promise<ClientLink | null> {
  const { results } = await db
    .prepare("SELECT * FROM client_links WHERE email = ? AND kind IN ('login', 'signup') AND code_hash IS NOT NULL AND used_at IS NULL AND expires_at > ? AND attempts < ?")
    .bind(normalizeEmail(email), nowIso(), MAX_CODE_ATTEMPTS)
    .all<ClientLink>();
  for (const link of results ?? []) {
    if (link.code_hash === (await sha256Hex(`${link.id}:${code}`))) return link;
  }
  if (results?.length) {
    await db.batch(results.map((l) => db.prepare("UPDATE client_links SET attempts = attempts + 1 WHERE id = ?").bind(l.id)));
  }
  return null;
}

/** The newest link still waiting for this email, to send again. */
export function latestOpenLink(db: D1Database, email: string, kind: "login" | "signup") {
  return db
    .prepare("SELECT * FROM client_links WHERE email = ? AND kind = ? AND used_at IS NULL AND created_at > ? ORDER BY created_at DESC LIMIT 1")
    .bind(normalizeEmail(email), kind, isoIn(-86_400_000))
    .first<ClientLink>();
}

/** Marks a link used. Run it in the same batch as what the link does, or call .run(). Only the first use counts. */
export function markLinkUsed(db: D1Database, linkId: string) {
  return db.prepare("UPDATE client_links SET used_at = ? WHERE id = ? AND used_at IS NULL").bind(nowIso(), linkId);
}

/** Use a link once: false if someone else used it a moment ago (a double click, an email scanner). */
export async function claimLink(db: D1Database, linkId: string): Promise<boolean> {
  const res = await markLinkUsed(db, linkId).run();
  return (res.meta.changes ?? 0) > 0;
}

export function linkPayload<T>(link: ClientLink): T | null {
  try {
    return link.payload ? (JSON.parse(link.payload) as T) : null;
  } catch {
    return null;
  }
}

export async function pendingInvites(db: D1Database, clientId: string): Promise<ClientLink[]> {
  const { results } = await db
    .prepare("SELECT * FROM client_links WHERE client_id = ? AND kind = 'invite' AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC")
    .bind(clientId, nowIso())
    .all<ClientLink>();
  return results ?? [];
}

/** An absolute link on the host this request came in on (workers.dev now, builtonce.org later). */
export function absoluteUrl(c: Context<AppEnv>, path: string): string {
  return new URL(path, new URL(c.req.url).origin).toString();
}

/** False when a POST came from another site. A missing Origin header (older browsers) is allowed, as in admin. */
export function sameOrigin(c: Context<AppEnv>): boolean {
  const origin = c.req.header("origin");
  if (!origin || origin === "null") return !origin;
  try {
    return new URL(origin).host === new URL(c.req.url).host;
  } catch {
    return false;
  }
}

/** Where to go after signing in: only a portal path on this site. */
export function safePortalNext(next: unknown): string {
  const n = typeof next === "string" ? next : "";
  return /^\/portal(\/|$|\?)/.test(n) && !n.startsWith("//") && !n.includes("\\") ? n : "/portal";
}
