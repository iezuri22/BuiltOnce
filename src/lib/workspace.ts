import { Buffer } from "node:buffer";
import { logActivity, touchProject } from "./services";
import type { Note } from "./types";
import { nowIso, randomId } from "./util";

/**
 * A project's workspace: the notes and requirements shared with the client, mockups to approve, one running
 * conversation, links to the product, and tutorials. Everything starts private and is shared from admin.
 */

export type ItemKind = "mockup" | "link" | "tutorial";

export const MOCKUP_STATUSES = { review: "To review", approved: "Approved", changes: "Changes requested" } as const;
export type MockupStatus = keyof typeof MOCKUP_STATUSES;

export const LINK_STATUSES = { live: "Live", preview: "Preview" } as const;
export type LinkStatus = keyof typeof LINK_STATUSES;

export interface StoredFile {
  id: string;
  item_id: string;
  name: string;
  type: string;
  size: number;
  position: number;
  created_at: string;
}

export interface ProjectItem {
  id: string;
  project_id: string;
  kind: ItemKind;
  title: string;
  body: string | null;
  url: string | null;
  status: string | null;
  version: number;
  position: number;
  shared_at: string | null;
  answered_by: string | null;
  answered_at: string | null;
  created_at: string;
  updated_at: string;
  files: StoredFile[];
}

export interface ProjectMessage {
  id: number;
  project_id: string;
  author: "client" | "team";
  user_id: string | null;
  author_name: string;
  about: string | null;
  body: string;
  created_at: string;
}

/* ---------------- Links ---------------- */

/** A web address someone typed, tidied. Null unless it's http(s), so a link can't run script. */
export function webUrl(input: unknown): string | null {
  const text = typeof input === "string" ? input.trim().slice(0, 2000) : "";
  if (!text || /\s/.test(text)) return null;
  try {
    // "example.com:8080" names a port; "mailto:" and the like name a scheme.
    const u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
}

/** "example.com/pricing" for showing beside a link. */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return (u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname)).slice(0, 60);
  } catch {
    return url.slice(0, 60);
  }
}

/** The address to embed for a YouTube, Vimeo or Loom video. Null for anything else, which stays a link. */
export function videoEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const id = (v: string | null | undefined, ok: RegExp) => (v && ok.test(v) ? v : null);
  if (host === "youtu.be" || host === "youtube.com") {
    const yt = id(host === "youtu.be" ? parts[0] : parts[0] === "watch" ? u.searchParams.get("v") : ["embed", "shorts", "live"].includes(parts[0] ?? "") ? parts[1] : null, /^[\w-]{6,20}$/);
    return yt && `https://www.youtube-nocookie.com/embed/${yt}`;
  }
  if (host === "vimeo.com") {
    const v = id(parts[0], /^\d{5,12}$/);
    const hash = id(parts[1], /^[0-9a-f]{6,20}$/);
    return v && `https://player.vimeo.com/video/${v}${hash ? `?h=${hash}` : ""}`;
  }
  if (host === "loom.com") {
    const l = id(parts[0] === "share" || parts[0] === "embed" ? parts[1] : null, /^[0-9a-f]{20,40}$/);
    return l && `https://www.loom.com/embed/${l}`;
  }
  return null;
}

/* ---------------- Files ---------------- */

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_FILES = 12;
/** For one upload, so it fits in the Worker's memory. */
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;
/** base64 characters in a row: a multiple of 4, so each piece decodes by itself, and well under D1's 2 MB. */
const CHUNK = 1_200_000;

/** What a file really is, from its first bytes. Only images and PDFs are kept, whatever the browser says it sent. */
export function sniffType(bytes: Uint8Array): string | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (text(0, 4) === "GIF8") return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

export const isImage = (f: Pick<StoredFile, "type">) => f.type.startsWith("image/");

export interface Upload {
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** Checks what was uploaded. Gives back the files, or a sentence saying what's wrong. */
export async function readUploads(input: unknown): Promise<Upload[] | string> {
  const files = [input ?? []].flat().filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) return `Add up to ${MAX_FILES} files at a time.`;
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return "Those files are over 40 MB together. Add them as two mockups.";
  const out: Upload[] = [];
  for (const f of files) {
    const name = f.name.replace(/[^\w .()-]+/g, "").trim().slice(-120) || "file";
    if (f.size > MAX_FILE_BYTES) return `${name} is over 8 MB. Export a smaller one.`;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const type = sniffType(bytes);
    if (!type) return `${name} isn't an image or a PDF.`;
    out.push({ name, type, bytes });
  }
  return out;
}

/** Swaps an item's files for new ones. */
async function saveFiles(db: D1Database, itemId: string, uploads: Upload[]) {
  await db.prepare("DELETE FROM files WHERE item_id = ?").bind(itemId).run();
  for (const [n, f] of uploads.entries()) {
    const id = randomId(20);
    const data = Buffer.from(f.bytes).toString("base64");
    await db.prepare("INSERT INTO files (id, item_id, name, type, size, position) VALUES (?, ?, ?, ?, ?, ?)").bind(id, itemId, f.name, f.type, f.bytes.length, n).run();
    for (let i = 0; i * CHUNK < data.length; i++) {
      await db.prepare("INSERT INTO file_chunks (file_id, position, data) VALUES (?, ?, ?)").bind(id, i, data.slice(i * CHUNK, (i + 1) * CHUNK)).run();
    }
  }
}

/** A file's contents. For a client, only if it's theirs and it has been shared. */
export async function fileResponse(db: D1Database, fileId: string, clientId?: string): Promise<Response | null> {
  const file = await db
    .prepare(
      `SELECT f.* FROM files f JOIN project_items i ON i.id = f.item_id JOIN projects p ON p.id = i.project_id
       WHERE f.id = ?1 AND (?2 IS NULL OR (p.client_id = ?2 AND i.shared_at IS NOT NULL))`,
    )
    .bind(fileId, clientId ?? null)
    .first<StoredFile>();
  if (!file) return null;
  const { results } = await db.prepare("SELECT data FROM file_chunks WHERE file_id = ? ORDER BY position").bind(file.id).all<{ data: string }>();
  const bytes = Buffer.concat((results ?? []).map((r) => Buffer.from(r.data, "base64")));
  return new Response(bytes, {
    headers: {
      "Content-Type": file.type,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `inline; filename="${file.name.replace(/["\\]/g, "")}"`,
      // A file never changes: a new version is a new file.
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}

/* ---------------- Mockups, links and tutorials ---------------- */

async function withFiles(db: D1Database, items: Omit<ProjectItem, "files">[]): Promise<ProjectItem[]> {
  if (!items.length) return [];
  const { results } = await db
    .prepare("SELECT f.* FROM files f JOIN project_items i ON i.id = f.item_id WHERE i.project_id = ? ORDER BY f.item_id, f.position")
    .bind(items[0]!.project_id)
    .all<StoredFile>();
  return items.map((i) => ({ ...i, files: (results ?? []).filter((f) => f.item_id === i.id) }));
}

/** A project's items. Mockups show the ones to review first; the rest keep the order they were added. */
export async function listItems(db: D1Database, projectId: string, opts: { kind?: ItemKind; shared?: boolean } = {}): Promise<ProjectItem[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM project_items WHERE project_id = ?1 AND (?2 IS NULL OR kind = ?2) ${opts.shared ? "AND shared_at IS NOT NULL" : ""}
       ORDER BY kind, CASE status WHEN 'review' THEN 0 WHEN 'changes' THEN 1 WHEN 'live' THEN 0 ELSE 2 END, position, created_at`,
    )
    .bind(projectId, opts.kind ?? null)
    .all<Omit<ProjectItem, "files">>();
  return withFiles(db, results ?? []);
}

export async function getItem(db: D1Database, projectId: string, id: string): Promise<ProjectItem | null> {
  const item = await db.prepare("SELECT * FROM project_items WHERE id = ? AND project_id = ?").bind(id, projectId).first<Omit<ProjectItem, "files">>();
  return item ? (await withFiles(db, [item]))[0]! : null;
}

export interface ItemInput {
  title: string;
  body: string | null;
  url: string | null;
  status: string | null;
  uploads: Upload[];
}

const KIND_WORDS: Record<ItemKind, string> = { mockup: "Mockup", link: "Product link", tutorial: "Tutorial" };

export async function addItem(db: D1Database, projectId: string, kind: ItemKind, input: ItemInput, share: boolean): Promise<string> {
  const id = randomId();
  const last = await db.prepare("SELECT COALESCE(MAX(position), 0) AS n FROM project_items WHERE project_id = ? AND kind = ?").bind(projectId, kind).first<{ n: number }>();
  await db
    .prepare("INSERT INTO project_items (id, project_id, kind, title, body, url, status, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, projectId, kind, input.title, input.body, input.url, kind === "mockup" ? "review" : input.status, (last?.n ?? 0) + 1)
    .run();
  // Shared last, so nobody opens it before its pictures are in.
  await saveFiles(db, id, input.uploads);
  if (share) await shareItem(db, projectId, id, true);
  await touchProject(db, projectId);
  await logActivity(db, projectId, kind, `${KIND_WORDS[kind]} ${share ? "shared" : "saved as a draft"}: ${input.title}`);
  return id;
}

/** Saves changes. New pictures or a new design link on a mockup make a new version, which is up for review again. True if they did. */
export async function updateItem(db: D1Database, item: ProjectItem, input: ItemInput): Promise<boolean> {
  const revised = item.kind === "mockup" && (input.uploads.length > 0 || (input.url ?? "") !== (item.url ?? ""));
  if (input.uploads.length) await saveFiles(db, item.id, input.uploads);
  await db
    .prepare("UPDATE project_items SET title = ?, body = ?, url = ?, status = ?, version = ?, shared_at = ?, answered_by = ?, answered_at = ?, updated_at = ? WHERE id = ?")
    .bind(
      input.title,
      input.body,
      input.url,
      item.kind === "mockup" ? (revised ? "review" : item.status) : input.status,
      item.version + (revised && item.shared_at ? 1 : 0),
      revised && item.shared_at ? nowIso() : item.shared_at,
      revised ? null : item.answered_by,
      revised ? null : item.answered_at,
      nowIso(),
      item.id,
    )
    .run();
  if (revised) await logActivity(db, item.project_id, item.kind, `New version of the mockup: ${input.title}`);
  return revised;
}

export async function shareItem(db: D1Database, projectId: string, id: string, share: boolean) {
  await db.prepare("UPDATE project_items SET shared_at = ?, updated_at = ? WHERE id = ? AND project_id = ?").bind(share ? nowIso() : null, nowIso(), id, projectId).run();
}

/** Puts an item one place earlier among its kind. */
export async function moveItemUp(db: D1Database, item: ProjectItem) {
  const before = await db
    .prepare("SELECT id, position FROM project_items WHERE project_id = ? AND kind = ? AND position < ? ORDER BY position DESC LIMIT 1")
    .bind(item.project_id, item.kind, item.position)
    .first<{ id: string; position: number }>();
  if (!before) return;
  await db.batch([
    db.prepare("UPDATE project_items SET position = ? WHERE id = ?").bind(before.position, item.id),
    db.prepare("UPDATE project_items SET position = ? WHERE id = ?").bind(item.position, before.id),
  ]);
}

export async function deleteItem(db: D1Database, projectId: string, id: string) {
  await db.prepare("DELETE FROM project_items WHERE id = ? AND project_id = ?").bind(id, projectId).run();
}

/** The client approves a mockup or asks for changes. Either way it joins the project's messages. False if this version isn't up for review. */
export async function answerMockup(
  db: D1Database,
  item: ProjectItem,
  user: { id: string; name: string },
  answer: { approve: boolean; version: number; words: string },
): Promise<boolean> {
  const status: MockupStatus = answer.approve ? "approved" : "changes";
  const done = await db
    .prepare("UPDATE project_items SET status = ?, answered_by = ?, answered_at = ?, updated_at = ? WHERE id = ? AND kind = 'mockup' AND shared_at IS NOT NULL AND version = ? AND status = 'review'")
    .bind(status, user.name, nowIso(), nowIso(), item.id, answer.version)
    .run();
  if (!done.meta.changes) return false;
  const body = answer.approve ? ["Approved.", answer.words].filter(Boolean).join("\n\n") : answer.words;
  await sendProjectMessage(db, { projectId: item.project_id, author: "client", userId: user.id, authorName: user.name, about: item.title, body });
  await logActivity(db, item.project_id, "mockup", `${user.name} ${answer.approve ? "approved" : "asked for changes to"} the mockup: ${item.title}`);
  return true;
}

/* ---------------- Notes and requirements ---------------- */

export async function sharedNotes(db: D1Database, projectId: string): Promise<Note[]> {
  const { results } = await db.prepare("SELECT * FROM notes WHERE project_id = ? AND shared_at IS NOT NULL AND kind != 'intake' ORDER BY created_at DESC").bind(projectId).all<Note>();
  return results ?? [];
}

export async function shareNote(db: D1Database, projectId: string, noteId: string, share: boolean) {
  await db.prepare("UPDATE notes SET shared_at = ? WHERE id = ? AND project_id = ?").bind(share ? nowIso() : null, noteId, projectId).run();
}

/** Copies the working requirements to where the client sees them, or takes them away. */
export async function shareRequirements(db: D1Database, projectId: string, share: boolean) {
  await (share
    ? db.prepare("UPDATE projects SET shared_requirements_json = requirements_json, requirements_shared_at = ? WHERE id = ?").bind(nowIso(), projectId)
    : db.prepare("UPDATE projects SET shared_requirements_json = NULL, requirements_shared_at = NULL WHERE id = ?").bind(projectId)
  ).run();
}

/* ---------------- Messages ---------------- */

export async function sendProjectMessage(
  db: D1Database,
  m: { projectId: string; author: "client" | "team"; userId?: string | null; authorName: string; about?: string | null; body: string },
) {
  await db
    .prepare("INSERT INTO project_messages (project_id, author, user_id, author_name, about, body) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(m.projectId, m.author, m.userId ?? null, m.authorName, m.about?.slice(0, 200) || null, m.body.slice(0, 10000))
    .run();
  await touchProject(db, m.projectId);
}

/** The conversation, oldest first: the latest 300 messages. */
export async function projectMessages(db: D1Database, projectId: string): Promise<ProjectMessage[]> {
  const { results } = await db
    .prepare("SELECT * FROM (SELECT * FROM project_messages WHERE project_id = ? ORDER BY id DESC LIMIT 300) ORDER BY id")
    .bind(projectId)
    .all<ProjectMessage>();
  return results ?? [];
}

export async function markSeen(db: D1Database, userId: string, projectId: string, messageId: number) {
  await db
    .prepare("INSERT INTO project_seen (user_id, project_id, message_id) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, project_id) DO UPDATE SET message_id = MAX(message_id, ?3)")
    .bind(userId, projectId, messageId)
    .run();
}

export async function markTeamSeen(db: D1Database, projectId: string, messageId: number) {
  await db.prepare("UPDATE projects SET team_seen_message = MAX(team_seen_message, ?) WHERE id = ?").bind(messageId, projectId).run();
}

/** What one person has waiting in each of their projects: messages they haven't opened, and mockups to review. */
export interface ProjectWaiting {
  project_id: string;
  project_name: string;
  messages: number;
  last_message: string | null;
  mockups: number;
  /** The first mockup to review. */
  mockup: string | null;
}

export async function waitingByProject(db: D1Database, user: { id: string; client_id: string }): Promise<ProjectWaiting[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT p.id AS project_id, p.name AS project_name, p.updated_at,
           (SELECT COUNT(*) FROM project_messages m WHERE m.project_id = p.id AND m.author = 'team' AND m.id > COALESCE(s.message_id, 0)) AS messages,
           (SELECT substr(m.body, 1, 200) FROM project_messages m WHERE m.project_id = p.id AND m.author = 'team' ORDER BY m.id DESC LIMIT 1) AS last_message,
           (SELECT COUNT(*) FROM project_items i WHERE i.project_id = p.id AND i.kind = 'mockup' AND i.status = 'review' AND i.shared_at IS NOT NULL) AS mockups,
           (SELECT i.title FROM project_items i WHERE i.project_id = p.id AND i.kind = 'mockup' AND i.status = 'review' AND i.shared_at IS NOT NULL ORDER BY i.position LIMIT 1) AS mockup
         FROM projects p LEFT JOIN project_seen s ON s.project_id = p.id AND s.user_id = ?1
         WHERE p.client_id = ?2 AND p.status != 'lost'
       ) WHERE messages > 0 OR mockups > 0 ORDER BY updated_at DESC`,
    )
    .bind(user.id, user.client_id)
    .all<ProjectWaiting>();
  return results ?? [];
}

/** Every open project's conversation: its latest message, and how many this person hasn't opened. */
export interface Conversation {
  project_id: string;
  project_name: string;
  unread: number;
  last_author: "client" | "team" | null;
  last_name: string | null;
  last_body: string | null;
  last_at: string | null;
}

export async function conversations(db: D1Database, user: { id: string; client_id: string }): Promise<Conversation[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id AS project_id, p.name AS project_name, m.author AS last_author, m.author_name AS last_name, substr(m.body, 1, 200) AS last_body, m.created_at AS last_at,
         (SELECT COUNT(*) FROM project_messages x WHERE x.project_id = p.id AND x.author = 'team' AND x.id > COALESCE(s.message_id, 0)) AS unread
       FROM projects p
       LEFT JOIN project_messages m ON m.id = (SELECT MAX(x.id) FROM project_messages x WHERE x.project_id = p.id)
       LEFT JOIN project_seen s ON s.project_id = p.id AND s.user_id = ?1
       WHERE p.client_id = ?2 AND p.status != 'lost' ORDER BY COALESCE(m.id, 0) DESC, p.updated_at DESC`,
    )
    .bind(user.id, user.client_id)
    .all<Conversation>();
  return results ?? [];
}

/** The last message this person has opened. */
export async function lastSeen(db: D1Database, userId: string, projectId: string): Promise<number> {
  return (await db.prepare("SELECT message_id FROM project_seen WHERE user_id = ? AND project_id = ?").bind(userId, projectId).first<{ message_id: number }>())?.message_id ?? 0;
}

/** Projects with client messages the team hasn't opened. */
export interface TeamUnread {
  project_id: string;
  project_name: string;
  client_name: string;
  client_company: string | null;
  unread: number;
  author_name: string;
  body: string;
  created_at: string;
}

export async function teamUnread(db: D1Database): Promise<TeamUnread[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id AS project_id, p.name AS project_name, cl.name AS client_name, cl.company AS client_company, m.author_name, substr(m.body, 1, 200) AS body, m.created_at,
         (SELECT COUNT(*) FROM project_messages x WHERE x.project_id = p.id AND x.author = 'client' AND x.id > p.team_seen_message) AS unread
       FROM projects p JOIN clients cl ON cl.id = p.client_id
       JOIN project_messages m ON m.id = (SELECT MAX(x.id) FROM project_messages x WHERE x.project_id = p.id AND x.author = 'client')
       WHERE m.id > p.team_seen_message ORDER BY m.id DESC LIMIT 100`,
    )
    .all<TeamUnread>();
  return results ?? [];
}
