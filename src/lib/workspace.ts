import { Buffer } from "node:buffer";
import { logActivity, touchProject } from "./services";
import { type Requirements, countChanges, parseStoredRequirements, requirementChanges, withIds } from "./requirements";
import type { Note, ProjectWithClient } from "./types";
import { formatDate, nowIso, randomId } from "./util";

/**
 * A project's workspace: the notes and requirements shared with the client, mockups to approve, one running
 * conversation, links to the product, and tutorials. Everything starts private and is shared from admin. Anyone on the
 * project can comment on what's shared, and attach files.
 */

export type ItemKind = "mockup" | "link" | "tutorial";

export const MOCKUP_STATUSES = { review: "To review", approved: "Approved", changes: "Changes requested" } as const;
export type MockupStatus = keyof typeof MOCKUP_STATUSES;

export const LINK_STATUSES = { live: "Live", preview: "Preview" } as const;
export type LinkStatus = keyof typeof LINK_STATUSES;

export interface StoredFile {
  id: string;
  project_id: string;
  /** What it's attached to: one of these at most. */
  item_id: string | null;
  note_id: string | null;
  message_id: number | null;
  requirement_id: string | null;
  update_id: string | null;
  request_message_id: string | null;
  /** Who added it, for the project's own files. Those are attached to nothing. */
  author: "client" | "team" | null;
  author_name: string | null;
  /** The version of the mockup it came with. */
  version: number;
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
  /** Files from earlier versions of a mockup. */
  earlier: StoredFile[];
}

export interface ProjectMessage {
  id: number;
  project_id: string;
  author: "client" | "team";
  user_id: string | null;
  author_name: string;
  about: string | null;
  topic: string | null;
  body: string;
  created_at: string;
  /** The spot on a screen it points at, from 0 to 1 across and down. */
  pin_file_id: string | null;
  pin_x: number | null;
  pin_y: number | null;
  /** When the team dealt with it. */
  pin_done_at: string | null;
  files: StoredFile[];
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

/** What a client can attach to one project in all, so nobody can fill the database. */
export const MAX_CLIENT_BYTES = 100 * 1024 * 1024;

/** What a file really is, from its first bytes: an image or a PDF, whatever the browser says it sent. These open in the browser. */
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

const OFFICE = { docx: "wordprocessingml.document", xlsx: "spreadsheetml.sheet", pptx: "presentationml.presentation" } as const;
const OLD_OFFICE = { doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint" } as const;

/** The other kinds people can attach: Office documents, text, spreadsheets, iPhone photos and short videos. These only download. */
export function documentType(bytes: Uint8Array, name: string): string | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x50, 0x4b, 0x03, 0x04) && Object.hasOwn(OFFICE, ext)) return `application/vnd.openxmlformats-officedocument.${OFFICE[ext as keyof typeof OFFICE]}`;
  if (starts(0xd0, 0xcf, 0x11, 0xe0) && Object.hasOwn(OLD_OFFICE, ext)) return OLD_OFFICE[ext as keyof typeof OLD_OFFICE];
  if (String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") {
    if (ext === "heic" || ext === "heif") return "image/heic";
    if (ext === "mp4") return "video/mp4";
    if (ext === "mov") return "video/quicktime";
  }
  if ((ext === "txt" || ext === "csv") && !bytes.includes(0)) return ext === "csv" ? "text/csv" : "text/plain";
  return null;
}

/** Shows on the page and opens in the browser. Everything else downloads. */
export const opensInBrowser = (f: Pick<StoredFile, "type">) => /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(f.type);

export const isImage = (f: Pick<StoredFile, "type">) => opensInBrowser(f) && f.type.startsWith("image/");

export interface Upload {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export const UPLOAD_PROBLEMS = {
  many: `Attach up to ${MAX_FILES} files at a time.`,
  total: "Those files are over 40 MB together. Send them in two goes.",
  size: "Each file can be up to 8 MB.",
  type: "That kind of file can't be attached. Send an image, PDF, Word, Excel, PowerPoint, text or CSV file, or a short video.",
  full: "This project has reached its limit for attachments. Send a link to the file instead.",
} as const;

export interface UploadProblem {
  code: keyof typeof UPLOAD_PROBLEMS;
  /** Says which file, for the page that can show it. */
  text: string;
}

/** Checks what was uploaded. Gives back the files, or what's wrong. Mockups and tutorials take images and PDFs; messages take documents too. */
export async function readUploads(input: unknown, opts: { documents?: boolean } = {}): Promise<Upload[] | UploadProblem> {
  const files = [input ?? []].flat().filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) return { code: "many", text: `Add up to ${MAX_FILES} files at a time.` };
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return { code: "total", text: UPLOAD_PROBLEMS.total };
  const out: Upload[] = [];
  for (const f of files) {
    const name = f.name.replace(/[^\w .()-]+/g, "").trim().slice(-120) || "file";
    if (f.size > MAX_FILE_BYTES) return { code: "size", text: `${name} is over 8 MB. Export a smaller one.` };
    const bytes = new Uint8Array(await f.arrayBuffer());
    const type = sniffType(bytes) ?? (opts.documents ? documentType(bytes, name) : null);
    if (!type) return { code: "type", text: opts.documents ? `${name} can't be attached. Use an image, PDF, Word, Excel, PowerPoint, text or CSV file, or a short video.` : `${name} isn't an image or a PDF.` };
    out.push({ name, type, bytes });
  }
  return out;
}

type FileOwner =
  | { item: string; version?: number }
  | { note: string }
  | { message: number }
  | { requirement: string }
  | { update: string }
  | { request: string }
  /** The project itself, with who added them. */
  | { author: "client" | "team"; name: string };

/** Stores files and gives back their ids. */
export async function saveFiles(db: D1Database, projectId: string, owner: FileOwner, uploads: Upload[]): Promise<string[]> {
  const of = (key: string) => (owner as Record<string, string | number | undefined>)[key] ?? null;
  const ids: string[] = [];
  for (const [n, f] of uploads.entries()) {
    const id = randomId(20);
    const data = Buffer.from(f.bytes).toString("base64");
    await db
      .prepare(
        `INSERT INTO files (id, project_id, item_id, note_id, message_id, requirement_id, update_id, request_message_id, author, author_name, version, name, type, size, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        projectId,
        of("item"),
        of("note"),
        of("message"),
        of("requirement"),
        of("update"),
        of("request"),
        of("author"),
        "author" in owner ? owner.name : null,
        of("version") ?? 1,
        f.name,
        f.type,
        f.bytes.length,
        n,
      )
      .run();
    for (let i = 0; i * CHUNK < data.length; i++) {
      await db.prepare("INSERT INTO file_chunks (file_id, position, data) VALUES (?, ?, ?)").bind(id, i, data.slice(i * CHUNK, (i + 1) * CHUNK)).run();
    }
    ids.push(id);
  }
  return ids;
}

/** Whether a client's files fit in what a project can hold. */
export async function clientRoom(db: D1Database, projectId: string, uploads: Upload[]): Promise<boolean> {
  if (!uploads.length) return true;
  const used = await db
    .prepare(
      `SELECT COALESCE(SUM(f.size), 0) AS n FROM files f LEFT JOIN project_messages m ON m.id = f.message_id LEFT JOIN request_messages r ON r.id = f.request_message_id
       WHERE f.project_id = ? AND 'client' IN (m.author, r.author, f.author)`,
    )
    .bind(projectId)
    .first<{ n: number }>();
  return (used?.n ?? 0) + uploads.reduce((n, f) => n + f.bytes.length, 0) <= MAX_CLIENT_BYTES;
}

/** Every file in a project that's attached to one kind of thing. */
export async function projectFiles(db: D1Database, projectId: string, kind: "item" | "note" | "message" | "requirement" | "request_message"): Promise<StoredFile[]> {
  const { results } = await db.prepare(`SELECT * FROM files WHERE project_id = ? AND ${kind}_id IS NOT NULL ORDER BY created_at, position`).bind(projectId).all<StoredFile>();
  return results ?? [];
}

export async function deleteFile(db: D1Database, projectId: string, fileId: string) {
  await db.prepare("DELETE FROM files WHERE id = ? AND project_id = ?").bind(fileId, projectId).run();
}

/** Attached to nothing: the project's own files. */
const LOOSE = "f.item_id IS NULL AND f.note_id IS NULL AND f.message_id IS NULL AND f.requirement_id IS NULL AND f.update_id IS NULL AND f.request_message_id IS NULL";

/** Takes one of the project's own files away. A client can only remove what their side added. False if it isn't one of those. */
export async function deleteOwnFile(db: D1Database, projectId: string, fileId: string, author?: "client"): Promise<boolean> {
  const res = await db
    .prepare(`DELETE FROM files WHERE id IN (SELECT f.id FROM files f WHERE f.id = ?1 AND f.project_id = ?2 AND ${LOOSE} AND (?3 IS NULL OR f.author = ?3))`)
    .bind(fileId, projectId, author ?? null)
    .run();
  return res.meta.changes > 0;
}

/** A file with where it came from. */
export interface LibraryFile extends StoredFile {
  /** Who added it. */
  by: string;
  side: "client" | "team";
  /** What it's on, by name. Empty for the project's own files. */
  from: string;
  on: { kind: "message" | "request" | "mockup" | "tutorial" | "note" | "update" | "requirement" | "project"; id: string };
}

/** Where a client finds what a file is on. */
export function libraryHref(f: LibraryFile): string {
  const page = `/portal/projects/${f.project_id}`;
  switch (f.on.kind) {
    case "message":
      return f.on.id ? `${page}/about?topic=${encodeURIComponent(f.on.id)}` : `${page}/messages`;
    case "request":
      return `/portal/requests/${f.on.id}`;
    case "mockup":
      return `${page}/mockups/${f.on.id}`;
    case "tutorial":
      return `${page}/tutorials/${f.on.id}`;
    case "note":
      return `${page}/requirements?note=${f.on.id}#note-${f.on.id}`;
    case "update":
      return `${page}/updates#update-${f.on.id}`;
    case "requirement":
      return `${page}/requirements/${f.on.id}`;
    case "project":
      return `${page}/files`;
  }
}

/** Every file in a project that the client can see, newest first: their own, and what's on the things we've shared. */
export async function projectLibrary(db: D1Database, project: Pick<ProjectWithClient, "id" | "shared_requirements_json">): Promise<LibraryFile[]> {
  type Row = StoredFile & {
    m_author: "client" | "team" | null;
    m_name: string | null;
    m_about: string | null;
    m_topic: string | null;
    r_author: "client" | "team" | null;
    r_name: string | null;
    r_id: string | null;
    r_title: string | null;
    i_title: string | null;
    i_kind: ItemKind | null;
    i_shown: number;
    i_shared: string | null;
    n_title: string | null;
    n_shared: string | null;
    u_posted: string | null;
  };
  const { results } = await db
    .prepare(
      `SELECT f.*, m.author AS m_author, m.author_name AS m_name, m.about AS m_about, m.topic AS m_topic, rm.author AS r_author, rm.author_name AS r_name, r.id AS r_id, r.title AS r_title,
         i.title AS i_title, i.kind AS i_kind, i.shared_at AS i_shared, (SELECT MAX(x.version) FROM files x WHERE x.item_id = f.item_id) AS i_shown,
         n.title AS n_title, n.shared_at AS n_shared, u.posted_at AS u_posted
       FROM files f LEFT JOIN project_messages m ON m.id = f.message_id LEFT JOIN request_messages rm ON rm.id = f.request_message_id LEFT JOIN requests r ON r.id = rm.request_id
         LEFT JOIN project_items i ON i.id = f.item_id LEFT JOIN notes n ON n.id = f.note_id LEFT JOIN project_updates u ON u.id = f.update_id
       WHERE f.project_id = ? ORDER BY f.created_at DESC, f.position`,
    )
    .bind(project.id)
    .all<Row>();
  const features = parseStoredRequirements(project.shared_requirements_json)?.features ?? [];
  return (results ?? []).flatMap((f): LibraryFile[] => {
    const team = { ...f, by: "Built Once", side: "team" as const };
    // On a message, the id is its topic.
    if (f.message_id) return [{ ...f, by: f.m_name ?? "", side: f.m_author ?? "team", from: f.m_about ?? "Messages", on: { kind: "message", id: f.m_topic ?? "" } }];
    if (f.request_message_id) return [{ ...f, by: f.r_name ?? "", side: f.r_author ?? "team", from: f.r_title ?? "Request", on: { kind: "request", id: f.r_id ?? "" } }];
    if (f.item_id) return f.i_shared && f.version === f.i_shown ? [{ ...team, from: f.i_title ?? "", on: { kind: f.i_kind === "mockup" ? "mockup" : "tutorial", id: f.item_id } }] : [];
    if (f.note_id) return f.n_shared ? [{ ...team, from: f.n_title ?? "Notes", on: { kind: "note", id: f.note_id } }] : [];
    if (f.update_id) return f.u_posted ? [{ ...team, from: "Update", on: { kind: "update", id: f.update_id } }] : [];
    if (f.requirement_id) {
      const on = features.find((x) => x.files.includes(f.id));
      return on ? [{ ...team, from: on.title, on: { kind: "requirement", id: on.id } }] : [];
    }
    return [{ ...f, by: f.author === "client" ? (f.author_name ?? "") : "Built Once", side: f.author ?? "team", from: "", on: { kind: "project", id: "" } }];
  });
}

/** Requirements list their files by id. True where the text names this one. */
const NAMED_IN = (column: string) => `instr(COALESCE(p.${column}, ''), '"' || f.id || '"') > 0`;

/** A file's contents. For a client, only if it's theirs and what it's attached to has been shared. */
export async function fileResponse(db: D1Database, fileId: string, clientId?: string): Promise<Response | null> {
  const file = await db
    .prepare(
      `SELECT f.* FROM files f JOIN projects p ON p.id = f.project_id
       LEFT JOIN project_items i ON i.id = f.item_id LEFT JOIN notes n ON n.id = f.note_id LEFT JOIN project_updates u ON u.id = f.update_id
       WHERE f.id = ?1 AND (?2 IS NULL OR (p.client_id = ?2 AND (
         f.message_id IS NOT NULL OR f.request_message_id IS NOT NULL OR i.shared_at IS NOT NULL OR n.shared_at IS NOT NULL OR u.posted_at IS NOT NULL OR (${LOOSE})
         OR (f.requirement_id IS NOT NULL AND ${NAMED_IN("shared_requirements_json")})
       )))`,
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
      "Content-Disposition": `${opensInBrowser(file) ? "inline" : "attachment"}; filename="${file.name.replace(/["\\]/g, "")}"`,
      // A file never changes: a new version is a new file.
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}

/* ---------------- Mockups, links and tutorials ---------------- */

type BareItem = Omit<ProjectItem, "files" | "earlier">;

/** Each item with the files of its latest version. A new version with only a new link still shows the screens before it. */
async function withFiles(db: D1Database, items: BareItem[]): Promise<ProjectItem[]> {
  if (!items.length) return [];
  const all = await projectFiles(db, items[0]!.project_id, "item");
  return items.map((i) => {
    const mine = all.filter((f) => f.item_id === i.id);
    const latest = Math.max(...mine.map((f) => f.version));
    return { ...i, files: mine.filter((f) => f.version === latest), earlier: mine.filter((f) => f.version !== latest) };
  });
}

/** A project's items. Mockups show the ones to review first; the rest keep the order they were added. */
export async function listItems(db: D1Database, projectId: string, opts: { kind?: ItemKind; shared?: boolean } = {}): Promise<ProjectItem[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM project_items WHERE project_id = ?1 AND (?2 IS NULL OR kind = ?2) ${opts.shared ? "AND shared_at IS NOT NULL" : ""}
       ORDER BY kind, CASE status WHEN 'review' THEN 0 WHEN 'changes' THEN 1 WHEN 'live' THEN 0 ELSE 2 END, position, created_at`,
    )
    .bind(projectId, opts.kind ?? null)
    .all<BareItem>();
  return withFiles(db, results ?? []);
}

export async function getItem(db: D1Database, projectId: string, id: string): Promise<ProjectItem | null> {
  const item = await db.prepare("SELECT * FROM project_items WHERE id = ? AND project_id = ?").bind(id, projectId).first<BareItem>();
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
  await saveFiles(db, projectId, { item: id }, input.uploads);
  if (share) await shareItem(db, projectId, id, true);
  await touchProject(db, projectId);
  await logActivity(db, projectId, kind, `${KIND_WORDS[kind]} ${share ? "shared" : "saved as a draft"}: ${input.title}`);
  return id;
}

/** Saves changes. New pictures or a new design link on a mockup make a new version, which is up for review again. True if they did. */
export async function updateItem(db: D1Database, item: ProjectItem, input: ItemInput): Promise<boolean> {
  const revised = item.kind === "mockup" && (input.uploads.length > 0 || (input.url ?? "") !== (item.url ?? ""));
  const version = item.version + (revised && item.shared_at ? 1 : 0);
  if (input.uploads.length) {
    // Once a client has seen a version of a mockup, it's kept beside the new one.
    if (version === item.version) await db.prepare("DELETE FROM files WHERE item_id = ? AND version = ?").bind(item.id, version).run();
    await saveFiles(db, item.project_id, { item: item.id, version }, input.uploads);
  }
  await db
    .prepare("UPDATE project_items SET title = ?, body = ?, url = ?, status = ?, version = ?, shared_at = ?, answered_by = ?, answered_at = ?, updated_at = ? WHERE id = ?")
    .bind(
      input.title,
      input.body,
      input.url,
      item.kind === "mockup" ? (revised ? "review" : item.status) : input.status,
      version,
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
  await sendProjectMessage(db, { projectId: item.project_id, author: "client", userId: user.id, authorName: user.name, about: item.title, topic: `item:${item.id}`, body });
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

/** Room for three copies in a single row, which D1 holds to 2 MB: the working one, the shared one and the approved one. */
const MAX_BRIEF_BYTES = 600_000;

/** Saves the working copy of the requirements. False if they're too long to keep. */
export async function saveRequirements(db: D1Database, projectId: string, req: Requirements, source: string): Promise<boolean> {
  const json = JSON.stringify(req);
  if (new TextEncoder().encode(json).length > MAX_BRIEF_BYTES) return false;
  await db.batch([
    db.prepare("UPDATE projects SET requirements_json = ?, requirements_source = ?, requirements_updated_at = ?, updated_at = ? WHERE id = ?").bind(json, source, nowIso(), nowIso(), projectId),
    // A requirement that's gone takes its progress with it.
    db
      .prepare("DELETE FROM requirement_progress WHERE project_id = ? AND requirement_id NOT IN (SELECT value FROM json_each(?))")
      .bind(projectId, JSON.stringify(withIds(req.features).map((f) => f.id))),
  ]);
  await dropLooseFiles(db, projectId);
  return true;
}

/** Deletes requirement files that no copy of the requirements lists any more. */
async function dropLooseFiles(db: D1Database, projectId: string) {
  await db
    .prepare(
      `DELETE FROM files WHERE project_id = ? AND requirement_id IS NOT NULL AND id NOT IN (
         SELECT f.id FROM files f JOIN projects p ON p.id = f.project_id WHERE f.requirement_id IS NOT NULL
           AND (${NAMED_IN("requirements_json")} OR ${NAMED_IN("shared_requirements_json")} OR ${NAMED_IN("approved_requirements_json")})
       )`,
    )
    .bind(projectId)
    .run();
}

/** Copies the working requirements to where the client sees them, or takes them away. */
export async function shareRequirements(db: D1Database, projectId: string, share: boolean) {
  await (share
    ? db.prepare("UPDATE projects SET shared_requirements_json = requirements_json, requirements_shared_at = ? WHERE id = ?").bind(nowIso(), projectId)
    : db.prepare("UPDATE projects SET shared_requirements_json = NULL, requirements_shared_at = NULL WHERE id = ?").bind(projectId)
  ).run();
  // Answered questions come and go. If that's all that's different, what the client approved still stands.
  const p = await db.prepare("SELECT shared_requirements_json, approved_requirements_json FROM projects WHERE id = ?").bind(projectId).first<Pick<ProjectWithClient, "shared_requirements_json" | "approved_requirements_json">>();
  const [now, approved] = [parseStoredRequirements(p?.shared_requirements_json ?? null), parseStoredRequirements(p?.approved_requirements_json ?? null)];
  if (now && approved && !countChanges(requirementChanges(now, approved)))
    await db.prepare("UPDATE projects SET approved_requirements_json = shared_requirements_json WHERE id = ?").bind(projectId).run();
  await dropLooseFiles(db, projectId);
}

/* ---------------- Topics: what a comment is about ---------------- */

export interface Topic {
  key: string;
  /** Its name, for the conversation. */
  label: string;
  /** Its page, after /portal/projects/<id>. */
  path: string;
}

/** What a comment can be about, if the client can see it. */
export async function findTopic(db: D1Database, project: Pick<ProjectWithClient, "id" | "shared_requirements_json">, key: unknown): Promise<Topic | null> {
  if (typeof key !== "string") return null;
  const [kind, id = ""] = key.split(/:(.*)/s);
  if (key === "requirements" || key === "question") {
    return project.shared_requirements_json ? { key, label: "Requirements", path: `/requirements#${key === "question" ? "questions" : "comments"}` } : null;
  }
  if (key === "files") return { key, label: "Files", path: "/files" };
  if (kind === "req") {
    const f = parseStoredRequirements(project.shared_requirements_json)?.features.find((x) => x.id === id);
    return f ? { key, label: f.title, path: `/requirements/${f.id}#comments` } : null;
  }
  if (kind === "note") {
    const n = await db.prepare("SELECT id, title FROM notes WHERE id = ? AND project_id = ? AND shared_at IS NOT NULL AND kind != 'intake'").bind(id, project.id).first<{ id: string; title: string | null }>();
    return n ? { key, label: n.title || "Notes", path: `/requirements?note=${n.id}#note-${n.id}` } : null;
  }
  if (kind === "update") {
    const u = await db.prepare("SELECT id, posted_at FROM project_updates WHERE id = ? AND project_id = ? AND posted_at IS NOT NULL").bind(id, project.id).first<{ id: string; posted_at: string }>();
    return u ? { key, label: `Update, ${formatDate(u.posted_at).replace(/, \d{4}$/, "")}`, path: `/updates#update-${u.id}` } : null;
  }
  if (kind === "task") {
    const t = await db.prepare("SELECT id, title FROM project_tasks WHERE id = ? AND project_id = ?").bind(id, project.id).first<{ id: string; title: string }>();
    return t ? { key, label: t.title, path: `/todo#task-${t.id}` } : null;
  }
  if (kind === "item") {
    const i = await getItem(db, project.id, id);
    return i?.shared_at ? { key, label: i.title, path: i.kind === "mockup" ? `/mockups/${i.id}#comments` : i.kind === "tutorial" ? `/tutorials/${i.id}` : "/product" } : null;
  }
  return null;
}
/* ---------------- Messages ---------------- */

export interface Pin {
  file: string;
  x: number;
  y: number;
}

/** The spot a form says a comment points at, if it's on one of this mockup's screens now. */
export function readPin(form: Record<string, unknown>, item: ProjectItem): Pin | null {
  const [x, y] = [Number(form.pin_x), Number(form.pin_y)];
  const file = item.files.find((f) => f.id === form.pin_file && isImage(f));
  if (!file || form.pin_x === "" || form.pin_y === "" || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  return { file: file.id, x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
}

/** Marks a comment on a screen as dealt with, or not. */
export async function setPinDone(db: D1Database, projectId: string, messageId: number, done: boolean) {
  await db.prepare("UPDATE project_messages SET pin_done_at = ? WHERE id = ? AND project_id = ? AND pin_file_id IS NOT NULL").bind(done ? nowIso() : null, messageId, projectId).run();
}

export async function sendProjectMessage(
  db: D1Database,
  m: {
    projectId: string;
    author: "client" | "team";
    userId?: string | null;
    authorName: string;
    about?: string | null;
    topic?: string | null;
    body: string;
    uploads?: Upload[];
    /** The spot on a mockup's screen it points at. */
    pin?: Pin | null;
  },
) {
  const row = await db
    .prepare("INSERT INTO project_messages (project_id, author, user_id, author_name, about, topic, body, pin_file_id, pin_x, pin_y) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(
      m.projectId,
      m.author,
      m.userId ?? null,
      m.authorName,
      m.about?.slice(0, 200) || null,
      m.topic ?? null,
      m.body.slice(0, 10000),
      m.pin?.file ?? null,
      m.pin?.x ?? null,
      m.pin?.y ?? null,
    )
    .first<{ id: number }>();
  if (m.uploads?.length) await saveFiles(db, m.projectId, { message: row!.id }, m.uploads);
  await touchProject(db, m.projectId);
}

/** The latest 300 messages, oldest first. All of them, or only those on the topics that match ("note:*" is every note). */
export async function projectMessages(db: D1Database, projectId: string, topics: string[] = []): Promise<ProjectMessage[]> {
  const only = topics.length ? `AND (${topics.map(() => "topic GLOB ?").join(" OR ")})` : "";
  const [{ results }, files] = await Promise.all([
    db
      .prepare(`SELECT * FROM (SELECT * FROM project_messages WHERE project_id = ? ${only} ORDER BY id DESC LIMIT 300) ORDER BY id`)
      .bind(projectId, ...topics)
      .all<Omit<ProjectMessage, "files">>(),
    projectFiles(db, projectId, "message"),
  ]);
  return (results ?? []).map((m) => ({ ...m, files: files.filter((f) => f.message_id === m.id) }));
}

export interface TopicCount {
  n: number;
  /** From the other side, and not opened yet. */
  fresh: number;
}

/** How many comments each topic has, and how many are new to this reader. */
export async function topicCounts(db: D1Database, projectId: string, from: "client" | "team", seen: number): Promise<Map<string, TopicCount>> {
  const { results } = await db
    .prepare("SELECT topic, COUNT(*) AS n, SUM(author = ?2 AND id > ?3) AS fresh FROM project_messages WHERE project_id = ?1 AND topic IS NOT NULL GROUP BY topic")
    .bind(projectId, from, seen)
    .all<TopicCount & { topic: string }>();
  return new Map((results ?? []).map((r) => [r.topic, { n: r.n, fresh: r.fresh }]));
}

/**
 * How far a reader has read after opening some topics. What's unread is everything past one message, so this stops
 * short of the first new message about something else.
 */
export async function readUpTo(db: D1Database, projectId: string, from: "client" | "team", seen: number, topics: string[]): Promise<number> {
  const row = await db
    .prepare(
      `SELECT MAX(id) AS last, MIN(CASE WHEN author = ? AND id > ? AND (topic IS NULL OR NOT (${topics.map(() => "topic GLOB ?").join(" OR ")})) THEN id END) AS other
       FROM project_messages WHERE project_id = ?`,
    )
    .bind(from, seen, ...topics, projectId)
    .first<{ last: number | null; other: number | null }>();
  return Math.max(seen, row?.other ? row.other - 1 : (row?.last ?? 0));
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
  /** Things we need from them. */
  tasks: number;
  /** 1 when the requirements are waiting for a yes. */
  approve: number;
  /** Finished requirements to try. */
  ready: number;
  /** Updates from the team they haven't read. */
  updates: number;
}

export async function waitingByProject(db: D1Database, user: { id: string; client_id: string }): Promise<ProjectWaiting[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT p.id AS project_id, p.name AS project_name, p.updated_at,
           (SELECT COUNT(*) FROM project_messages m WHERE m.project_id = p.id AND m.author = 'team' AND m.id > COALESCE(s.message_id, 0)) AS messages,
           (SELECT CASE m.body WHEN '' THEN 'Sent a file' ELSE substr(m.body, 1, 200) END FROM project_messages m WHERE m.project_id = p.id AND m.author = 'team' ORDER BY m.id DESC LIMIT 1) AS last_message,
           (SELECT COUNT(*) FROM project_items i WHERE i.project_id = p.id AND i.kind = 'mockup' AND i.status = 'review' AND i.shared_at IS NOT NULL) AS mockups,
           (SELECT i.title FROM project_items i WHERE i.project_id = p.id AND i.kind = 'mockup' AND i.status = 'review' AND i.shared_at IS NOT NULL ORDER BY i.position LIMIT 1) AS mockup,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.done_at IS NULL) AS tasks,
           (p.shared_requirements_json IS NOT NULL AND p.approved_requirements_json IS NOT p.shared_requirements_json AND p.status IN ('inquiry', 'discovery', 'proposal', 'active')) AS approve,
           (SELECT COUNT(*) FROM requirement_progress r WHERE r.project_id = p.id AND r.status = 'ready' AND p.shared_requirements_json IS NOT NULL) AS ready,
           (SELECT COUNT(*) FROM project_updates u WHERE u.project_id = p.id AND u.posted_at > COALESCE(s.updates_at, (SELECT x.created_at FROM client_users x WHERE x.id = ?1))) AS updates
         FROM projects p LEFT JOIN project_seen s ON s.project_id = p.id AND s.user_id = ?1
         WHERE p.client_id = ?2 AND p.status != 'lost'
       ) WHERE messages + mockups + tasks + approve + ready + updates > 0 ORDER BY updated_at DESC`,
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
      `SELECT p.id AS project_id, p.name AS project_name, m.author AS last_author, m.author_name AS last_name, CASE m.body WHEN '' THEN 'Sent a file' ELSE substr(m.body, 1, 200) END AS last_body, m.created_at AS last_at,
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
      `SELECT p.id AS project_id, p.name AS project_name, cl.name AS client_name, cl.company AS client_company, m.author_name, CASE m.body WHEN '' THEN 'Sent a file' ELSE substr(m.body, 1, 200) END AS body, m.created_at,
         (SELECT COUNT(*) FROM project_messages x WHERE x.project_id = p.id AND x.author = 'client' AND x.id > p.team_seen_message) AS unread
       FROM projects p JOIN clients cl ON cl.id = p.client_id
       JOIN project_messages m ON m.id = (SELECT MAX(x.id) FROM project_messages x WHERE x.project_id = p.id AND x.author = 'client')
       WHERE m.id > p.team_seen_message ORDER BY m.id DESC LIMIT 100`,
    )
    .all<TeamUnread>();
  return results ?? [];
}
