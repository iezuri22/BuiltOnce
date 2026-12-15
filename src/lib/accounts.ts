import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env";
import { hashPassword, secureToken, sha256Hex } from "./passwords";
import { nowIso, randomId } from "./util";

/**
 * Client portal accounts. A client (a company) can have several people who sign in;
 * each sees every project of that client. Sessions live in the database so signing
 * out, changing a password or removing someone from a team takes effect at once.
 */

export const CLIENT_COOKIE = "bo_client";
const SESSION_DAYS = 30;
const INVITE_DAYS = 14;
const RESET_HOURS = 24;
const MAX_TOKEN = 128;

export type ClientRole = "owner" | "member";
export const CLIENT_ROLES: Record<ClientRole, string> = { owner: "Owner", member: "Member" };

export interface ClientUser {
  id: string;
  client_id: string;
  name: string;
  email: string;
  role: ClientRole;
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
  kind: "invite" | "reset";
  client_id: string;
  user_id: string | null;
  email: string;
  name: string | null;
  role: ClientRole;
  created_by: string | null;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

const USER_COLUMNS = "u.id, u.client_id, u.name, u.email, u.role, u.last_login_at, u.created_at, u.updated_at";

function isoIn(ms: number): string {
  return new Date(Date.now() + ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isClientRole(v: unknown): v is ClientRole {
  return v === "owner" || v === "member";
}

/** The company name people at this client see, falling back to the contact's name. */
export function clientLabel(u: { client_company: string | null; client_name: string }): string {
  return u.client_company || u.client_name;
}

/* ---------------- People ---------------- */

export function findUserForLogin(db: D1Database, email: string) {
  return db
    .prepare(`SELECT ${USER_COLUMNS}, u.password_hash FROM client_users u WHERE u.email = ?`)
    .bind(normalizeEmail(email))
    .first<ClientUser & { password_hash: string }>();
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

export async function createClientUser(
  db: D1Database,
  input: { clientId: string; name: string; email: string; password: string; role: ClientRole },
): Promise<string> {
  const id = randomId();
  await db
    .prepare("INSERT INTO client_users (id, client_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, input.clientId, input.name.trim().slice(0, 200), normalizeEmail(input.email), await hashPassword(input.password), input.role)
    .run();
  return id;
}

/** Set a new password and sign the person out everywhere else. */
export async function setPassword(db: D1Database, userId: string, password: string, keepSessionId?: string) {
  await db.batch([
    db.prepare("UPDATE client_users SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await hashPassword(password), nowIso(), userId),
    keepSessionId
      ? db.prepare("DELETE FROM client_sessions WHERE user_id = ? AND id != ?").bind(userId, keepSessionId)
      : db.prepare("DELETE FROM client_sessions WHERE user_id = ?").bind(userId),
  ]);
}

/* ---------------- Sessions ---------------- */

export async function startClientSession(c: Context<AppEnv>, userId: string) {
  const db = c.env.DB;
  const token = secureToken();
  await db.batch([
    db.prepare("INSERT INTO client_sessions (id, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256Hex(token), userId, isoIn(SESSION_DAYS * 86_400_000)),
    db.prepare("UPDATE client_users SET last_login_at = ? WHERE id = ?").bind(nowIso(), userId),
    db.prepare("DELETE FROM client_sessions WHERE expires_at < ?").bind(nowIso()),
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

/* ---------------- One-time links: invites and password resets ---------------- */

export async function createLink(
  db: D1Database,
  input: { kind: "invite" | "reset"; clientId: string; userId?: string | null; email: string; name?: string | null; role?: ClientRole; createdBy?: string | null },
): Promise<string> {
  const token = secureToken();
  const email = normalizeEmail(input.email);
  const ttl = input.kind === "invite" ? INVITE_DAYS * 86_400_000 : RESET_HOURS * 3_600_000;
  // A newer link replaces any earlier unused one of the same kind for the same person.
  await db.batch([
    db.prepare("DELETE FROM client_links WHERE kind = ? AND email = ? AND used_at IS NULL").bind(input.kind, email),
    db
      .prepare("INSERT INTO client_links (id, kind, client_id, user_id, email, name, role, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(
        await sha256Hex(token),
        input.kind,
        input.clientId,
        input.userId ?? null,
        email,
        input.name?.trim().slice(0, 200) || null,
        input.role ?? "member",
        input.createdBy ?? null,
        isoIn(ttl),
      ),
  ]);
  return token;
}

/** A link that exists, matches its kind, hasn't been used and hasn't expired. */
export async function findLink(db: D1Database, token: string | undefined, kind: "invite" | "reset"): Promise<ClientLink | null> {
  if (!token || token.length > MAX_TOKEN) return null;
  const link = await db.prepare("SELECT * FROM client_links WHERE id = ? AND kind = ?").bind(await sha256Hex(token), kind).first<ClientLink>();
  if (!link || link.used_at || link.expires_at < nowIso()) return null;
  return link;
}

export function markLinkUsed(db: D1Database, linkId: string) {
  return db.prepare("UPDATE client_links SET used_at = ? WHERE id = ?").bind(nowIso(), linkId);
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
