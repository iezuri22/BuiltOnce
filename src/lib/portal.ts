import type { Context } from "hono";
import type { AppEnv } from "../env";
import { notifyOwner } from "./email";
import { extractRequirementsHeuristic, projectTypes, shortType, typeNames } from "./requirements";
import { createProject, logActivity, touchProject } from "./services";
import type { Invoice, MaintenancePlan, Note, Phase, ProjectWithClient, Quote } from "./types";
import { clampText, nowIso, randomId, randomToken } from "./util";

/** Project statuses in the words a client would use. */
export const CLIENT_PROJECT_STATUS: Record<string, string> = {
  inquiry: "Request received",
  discovery: "In discovery",
  proposal: "Proposal ready",
  active: "In progress",
  complete: "Complete",
  maintenance: "On a care plan",
  lost: "Closed",
};

export const REQUEST_KINDS = {
  change: "Change or new feature",
  bug: "Something isn't working",
  question: "Question",
} as const;
export type RequestKind = keyof typeof REQUEST_KINDS;

export const REQUEST_STATUSES = {
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  declined: "Won't do",
} as const;
export type RequestStatus = keyof typeof REQUEST_STATUSES;

export function isRequestKind(v: unknown): v is RequestKind {
  return typeof v === "string" && Object.hasOwn(REQUEST_KINDS, v);
}

export function isRequestStatus(v: unknown): v is RequestStatus {
  return typeof v === "string" && Object.hasOwn(REQUEST_STATUSES, v);
}

export interface PortalRequest {
  id: string;
  project_id: string;
  user_id: string | null;
  kind: RequestKind;
  title: string;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
}

/** A request with its project, client, who sent it and who spoke last. */
export interface RequestRow extends PortalRequest {
  project_name: string;
  client_id: string;
  client_name: string;
  client_company: string | null;
  author_name: string | null;
  message_count: number;
  last_author: "client" | "team" | null;
}

export interface RequestMessage {
  id: string;
  request_id: string;
  author: "client" | "team";
  user_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
}

const REQUEST_SELECT = `SELECT r.*, p.name AS project_name, p.client_id, cl.name AS client_name, cl.company AS client_company,
    u.name AS author_name,
    (SELECT COUNT(*) FROM request_messages m WHERE m.request_id = r.id) AS message_count,
    (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_author
  FROM requests r
  JOIN projects p ON p.id = r.project_id
  JOIN clients cl ON cl.id = p.client_id
  LEFT JOIN client_users u ON u.id = r.user_id`;

/* ---------------- New projects from clients ---------------- */

/** Fields from the project form: type (one or several), business, needs (one to a line), details, goals, timeline, website. Others are ignored. */
export type ProjectRequestValues = Record<string, string | undefined>;

/** A client asks for a new project: it lands in admin as a new inquiry with their words as an intake note. */
export async function submitProjectRequest(
  c: Context<AppEnv>,
  input: { clientId: string; company: string | null; person: { name: string; email: string }; values: ProjectRequestValues },
): Promise<string> {
  const db = c.env.DB;
  const { person, company } = input;
  const v = input.values;
  const details = v.details ?? "";
  const needs = (v.needs ?? "")
    .split("\n")
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 40);
  const types = projectTypes(v.type);
  const told = [details, v.goals && `What success looks like: ${v.goals}`, [v.timeline && `Timeline: ${v.timeline}`, v.website && `Website: ${v.website}`].filter(Boolean).join("\n")].filter(Boolean).join("\n\n");
  const req = extractRequirementsHeuristic(told, needs);
  // A project is filed under one type, the first they chose. None chosen: guess it from what they told us.
  const type = types[0] ?? req.suggested_type;
  const projectName = `${company || person.name} — ${typeNames(types.length ? types : [type])}`;
  const summary = clampText([needs.join(", "), details.split(/\n/)[0]].filter(Boolean).join(". "), 280);
  const about = [types.length > 1 && `Asked for: ${types.map(shortType).join(", ")}`, v.business && `Business: ${v.business}`].filter(Boolean).join("\n");
  const asked = [about, needs.map((n) => `- ${n}`).join("\n")].filter(Boolean).join("\n\n");
  const projectId = await createProject(db, {
    clientId: input.clientId,
    name: projectName,
    type,
    status: "inquiry",
    summary,
    desiredTimeline: v.timeline || null,
  });
  const noteBody = [asked, told].filter(Boolean).join("\n\n");
  await db.batch([
    db
      .prepare("INSERT INTO notes (id, project_id, kind, title, body) VALUES (?, ?, 'intake', ?, ?)")
      .bind(crypto.randomUUID(), projectId, `Project request from ${person.name}`, noteBody),
    db
      .prepare("UPDATE projects SET requirements_json = ?, requirements_source = 'heuristic', requirements_updated_at = ? WHERE id = ?")
      .bind(JSON.stringify({ ...req, summary: needs.length ? summary : req.summary, suggested_type: type }), nowIso(), projectId),
  ]);
  await logActivity(db, projectId, "inquiry", `New inquiry from ${person.name}${company ? ` (${company})` : ""}`);
  c.executionCtx.waitUntil(
    notifyOwner(
      c.env,
      `New inquiry: ${projectName}`,
      `${person.name} <${person.email}>${v.timeline ? `\nTimeline: ${v.timeline}` : ""}\n\n${[asked, details].filter(Boolean).join("\n\n")}\n\nOpen: ${new URL(c.req.url).origin}/admin/projects/${projectId}`,
    ),
  );
  return projectId;
}

/* ---------------- What a client can see ---------------- */

/** A project, only if it belongs to this client. */
export function getClientProject(db: D1Database, clientId: string, projectId: string) {
  return db
    .prepare(
      `SELECT p.*, c.name AS client_name, c.company AS client_company, c.email AS client_email
       FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = ? AND p.client_id = ?`,
    )
    .bind(projectId, clientId)
    .first<ProjectWithClient>();
}

export interface ClientProjectView {
  quotes: Quote[];
  invoices: Invoice[];
  plans: MaintenancePlan[];
  phases: Phase[];
  intake: Note[];
  requests: RequestRow[];
  /** Phases are shown once a proposal has gone out, not while the plan is still a draft. */
  showPlan: boolean;
}

export async function clientProjectView(db: D1Database, project: ProjectWithClient): Promise<ClientProjectView> {
  const [q, i, m, ph, n, r] = await db.batch([
    db.prepare("SELECT * FROM quotes WHERE project_id = ? AND status IN ('sent','accepted','declined') ORDER BY created_at DESC").bind(project.id),
    db.prepare("SELECT * FROM invoices WHERE project_id = ? AND status IN ('draft','open','paid') ORDER BY number").bind(project.id),
    db.prepare("SELECT * FROM maintenance_plans WHERE project_id = ? AND status != 'draft' ORDER BY created_at DESC").bind(project.id),
    db.prepare("SELECT * FROM phases WHERE project_id = ? ORDER BY position").bind(project.id),
    db.prepare("SELECT * FROM notes WHERE project_id = ? AND kind = 'intake' ORDER BY created_at").bind(project.id),
    db.prepare(`${REQUEST_SELECT} WHERE r.project_id = ? ORDER BY r.updated_at DESC`).bind(project.id),
  ]);
  const quotes = (q.results ?? []) as Quote[];
  const showPlan = quotes.some((x) => x.status === "sent" || x.status === "accepted") || ["active", "complete", "maintenance"].includes(project.status);
  return {
    quotes,
    invoices: (i.results ?? []) as Invoice[],
    plans: (m.results ?? []) as MaintenancePlan[],
    phases: (ph.results ?? []) as Phase[],
    intake: (n.results ?? []) as Note[],
    requests: (r.results ?? []) as RequestRow[],
    showPlan,
  };
}

export interface ClientOverview {
  projects: (ProjectWithClient & { phase_count: number; phases_done: number })[];
  proposals: (Quote & { project_name: string })[];
  invoices: (Invoice & { project_name: string })[];
  plans: (MaintenancePlan & { project_name: string })[];
  requests: RequestRow[];
}

/** Everything on a client's portal home: projects, and what's waiting on them. */
export async function clientOverview(db: D1Database, clientId: string): Promise<ClientOverview> {
  const [p, q, i, m, r] = await db.batch([
    db
      .prepare(
        `SELECT p.*, c.name AS client_name, c.company AS client_company, c.email AS client_email,
           (SELECT COUNT(*) FROM phases ph WHERE ph.project_id = p.id) AS phase_count,
           (SELECT COUNT(*) FROM phases ph WHERE ph.project_id = p.id AND ph.status = 'done') AS phases_done
         FROM projects p JOIN clients c ON c.id = p.client_id
         WHERE p.client_id = ? ORDER BY p.status = 'lost', p.updated_at DESC`,
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT q.*, p.name AS project_name FROM quotes q JOIN projects p ON p.id = q.project_id
         WHERE p.client_id = ? AND q.status = 'sent' ORDER BY q.created_at DESC`,
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT i.*, p.name AS project_name FROM invoices i JOIN projects p ON p.id = i.project_id
         WHERE p.client_id = ? AND i.status = 'open' ORDER BY i.due_date, i.number`,
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT m.*, p.name AS project_name FROM maintenance_plans m JOIN projects p ON p.id = m.project_id
         WHERE p.client_id = ? AND m.status IN ('pending','past_due') ORDER BY m.created_at DESC`,
      )
      .bind(clientId),
    db.prepare(`${REQUEST_SELECT} WHERE p.client_id = ? ORDER BY r.updated_at DESC LIMIT 6`).bind(clientId),
  ]);
  return {
    projects: (p.results ?? []) as ClientOverview["projects"],
    proposals: (q.results ?? []) as ClientOverview["proposals"],
    invoices: (i.results ?? []) as ClientOverview["invoices"],
    plans: (m.results ?? []) as ClientOverview["plans"],
    requests: (r.results ?? []) as RequestRow[],
  };
}

/* ---------------- Requests ---------------- */

export async function createRequest(
  db: D1Database,
  input: { projectId: string; user: { id: string; name: string }; kind: RequestKind; title: string; body: string },
): Promise<string> {
  const id = randomId();
  await db.batch([
    db
      .prepare("INSERT INTO requests (id, project_id, user_id, kind, title) VALUES (?, ?, ?, ?, ?)")
      .bind(id, input.projectId, input.user.id, input.kind, input.title.slice(0, 200)),
    db
      .prepare("INSERT INTO request_messages (id, request_id, author, user_id, author_name, body) VALUES (?, ?, 'client', ?, ?, ?)")
      .bind(randomId(), id, input.user.id, input.user.name, input.body.slice(0, 10000)),
  ]);
  await touchProject(db, input.projectId);
  await logActivity(db, input.projectId, "request", `${input.user.name} asked: ${input.title}`);
  return id;
}

/** Add a message. A client writing on a closed request reopens it. */
export async function addRequestMessage(
  db: D1Database,
  request: PortalRequest,
  input: { author: "client" | "team"; userId?: string | null; authorName: string; body: string; status?: RequestStatus },
) {
  const reopen = input.author === "client" && (request.status === "done" || request.status === "declined");
  const status = input.status ?? (reopen ? "open" : request.status);
  await db.batch([
    db
      .prepare("INSERT INTO request_messages (id, request_id, author, user_id, author_name, body) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(randomId(), request.id, input.author, input.userId ?? null, input.authorName, input.body.slice(0, 10000)),
    db.prepare("UPDATE requests SET status = ?, updated_at = ? WHERE id = ?").bind(status, nowIso(), request.id),
  ]);
}

export function getRequest(db: D1Database, id: string) {
  return db.prepare(`${REQUEST_SELECT} WHERE r.id = ?`).bind(id).first<RequestRow>();
}

export async function requestMessages(db: D1Database, requestId: string): Promise<RequestMessage[]> {
  const { results } = await db
    .prepare("SELECT * FROM request_messages WHERE request_id = ? ORDER BY created_at, rowid")
    .bind(requestId)
    .all<RequestMessage>();
  return results ?? [];
}

export async function listRequests(db: D1Database, filter: "waiting" | "open" | "all"): Promise<RequestRow[]> {
  const where =
    filter === "all"
      ? ""
      : filter === "open"
        ? "WHERE r.status IN ('open','in_progress')"
        : "WHERE r.status IN ('open','in_progress') AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client'";
  const { results } = await db.prepare(`${REQUEST_SELECT} ${where} ORDER BY r.updated_at DESC LIMIT 200`).all<RequestRow>();
  return results ?? [];
}

/**
 * A new client record for someone who signs up. Sign-up never attaches to an existing client found by
 * email: the address isn't verified, so admin merges duplicates or invites people to an existing client.
 */
export async function createClientRecord(
  db: D1Database,
  input: { name: string; email: string; company?: string | null; phone?: string | null; website?: string | null; source?: string | null },
): Promise<string> {
  const id = randomId();
  await db
    .prepare("INSERT INTO clients (id, name, company, email, phone, website, source) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(
      id,
      input.name.trim().slice(0, 200),
      input.company?.trim().slice(0, 200) || null,
      input.email.trim().toLowerCase(),
      input.phone?.trim().slice(0, 50) || null,
      input.website?.trim().slice(0, 300) || null,
      input.source?.trim().slice(0, 200) || null,
    )
    .run();
  return id;
}

export async function listClientRequests(db: D1Database, clientId: string): Promise<RequestRow[]> {
  const { results } = await db
    .prepare(`${REQUEST_SELECT} WHERE p.client_id = ? ORDER BY r.status IN ('done','declined'), r.updated_at DESC LIMIT 200`)
    .bind(clientId)
    .all<RequestRow>();
  return results ?? [];
}

/** Requests for one project, newest activity first (admin project page). */
export async function projectRequests(db: D1Database, projectId: string): Promise<RequestRow[]> {
  const { results } = await db.prepare(`${REQUEST_SELECT} WHERE r.project_id = ? ORDER BY r.updated_at DESC`).bind(projectId).all<RequestRow>();
  return results ?? [];
}

/** Open requests whose last message is from the client: the team owes a reply. */
export async function countWaitingRequests(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM requests r WHERE r.status IN ('open','in_progress')
       AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client'`,
    )
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/* ---------------- Billing page for clients who don't use the portal ---------------- */

export interface ClientBilling {
  invoices: (Invoice & { project_name: string })[];
  proposals: (Quote & { project_name: string })[];
  plans: (MaintenancePlan & { project_name: string })[];
}

/** Everything a client can pay or start: open and paid invoices, proposals waiting, care plans. */
export async function clientBilling(db: D1Database, clientId: string): Promise<ClientBilling> {
  const [i, q, m] = await db.batch([
    db
      .prepare(
        `SELECT i.*, p.name AS project_name FROM invoices i JOIN projects p ON p.id = i.project_id
         WHERE p.client_id = ? AND i.status IN ('open', 'paid')
         ORDER BY i.status = 'paid', CASE WHEN i.status = 'open' THEN i.due_date END, i.paid_at DESC, i.number DESC LIMIT 100`,
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT q.*, p.name AS project_name FROM quotes q JOIN projects p ON p.id = q.project_id
         WHERE p.client_id = ? AND q.status = 'sent' ORDER BY q.created_at DESC`,
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT m.*, p.name AS project_name FROM maintenance_plans m JOIN projects p ON p.id = m.project_id
         WHERE p.client_id = ? AND m.status IN ('pending', 'active', 'past_due', 'paused')
         ORDER BY m.status = 'active', m.created_at DESC`,
      )
      .bind(clientId),
  ]);
  return {
    invoices: (i.results ?? []) as ClientBilling["invoices"],
    proposals: (q.results ?? []) as ClientBilling["proposals"],
    plans: (m.results ?? []) as ClientBilling["plans"],
  };
}

/** The client's billing link token, made the first time it's needed. */
export async function billingToken(db: D1Database, clientId: string, opts: { rotate?: boolean } = {}): Promise<string | null> {
  if (!opts.rotate) {
    const row = await db.prepare("SELECT billing_token FROM clients WHERE id = ?").bind(clientId).first<{ billing_token: string | null }>();
    if (!row) return null;
    if (row.billing_token) return row.billing_token;
  }
  const token = randomToken();
  await db.prepare("UPDATE clients SET billing_token = ?, updated_at = ? WHERE id = ?").bind(token, nowIso(), clientId).run();
  return token;
}
