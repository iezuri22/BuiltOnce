import type { Context } from "hono";
import type { AppEnv } from "../env";
import { notifyOwner } from "./email";
import { scheduleTimeline, type ScheduledPhase, type TimelinePhase } from "./planning";
import { extractRequirementsHeuristic, parseStoredRequirements, projectTypes, shortType, typeNames } from "./requirements";
import { createProject, logActivity, touchProject } from "./services";
import type { Invoice, MaintenancePlan, Note, Phase, ProjectWithClient, Quote } from "./types";
import { clampText, dayOf, formatMoney, nowIso, randomId, randomToken } from "./util";
import { type ProjectWaiting, type StoredFile, type Upload, projectFiles, saveFiles, waitingByProject } from "./workspace";
import { type ClientUser, seesBilling } from "./accounts";
import { HEALTH, type Health } from "./progress";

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
  urgency: "urgent" | "normal";
  /** The client who said it's fixed, once the team marked it done. */
  confirmed_by: string | null;
  confirmed_at: string | null;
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
  /** The start of the latest message. */
  last_body: string | null;
  file_count: number;
}

export interface RequestMessage {
  id: string;
  request_id: string;
  author: "client" | "team";
  user_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
  files: StoredFile[];
}

const REQUEST_SELECT = `SELECT r.*, p.name AS project_name, p.client_id, cl.name AS client_name, cl.company AS client_company,
    u.name AS author_name,
    (SELECT COUNT(*) FROM request_messages m WHERE m.request_id = r.id) AS message_count,
    (SELECT COUNT(*) FROM files f JOIN request_messages m ON m.id = f.request_message_id WHERE m.request_id = r.id) AS file_count,
    (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_author,
    (SELECT CASE m.body WHEN '' THEN 'Sent a file' ELSE substr(m.body, 1, 200) END FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_body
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

/** Invoice descriptions often start with the project's name, which is shown beside them already. */
export function invoiceTitle(i: { description: string; project_name: string }): string {
  return i.description.startsWith(`${i.project_name} — `) ? i.description.slice(i.project_name.length + 3) : i.description;
}

/** Projects are filed as "Northside Builders — Website". The client knows who they are, so they see "Website". */
export function projectName(name: string, org: string): string {
  const prefix = `${org} — `;
  return name.startsWith(prefix) && name.length > prefix.length ? name.slice(prefix.length) : name;
}

/** The statuses in which the agreed phases are what's happening. */
export const isBuilt = (status: string) => ["active", "complete", "maintenance"].includes(status);

/** Is a request waiting for the client? The team spoke last and it isn't closed. */
export const needsReply = (r: Pick<RequestRow, "last_author" | "status">) => r.last_author === "team" && (r.status === "open" || r.status === "in_progress");

/** The team marked it done, and nobody on the client's side has said it's fixed. */
export const needsConfirm = (r: Pick<PortalRequest, "status" | "confirmed_at">) => r.status === "done" && !r.confirmed_at;

export interface RoadSegment<T extends TimelinePhase> extends ScheduledPhase<T> {
  state: "done" | "now" | "next";
  /** How far through the phase today is, from 0 to 1. */
  through: number;
}

/** Phases laid end to end, with how far along each one is today. A phase under way never shows as finished until it's marked done. */
export function roadmap<T extends TimelinePhase & { status: string }>(phases: T[], start: string, today: string): { segments: RoadSegment<T>[]; end: string; current: number } {
  const line = scheduleTimeline(phases, start);
  const day = (iso: string) => Date.parse(dayOf(iso) + "T00:00:00Z") / 86_400_000;
  const segments = line.phases.map((s): RoadSegment<T> => {
    const state = s.phase.status === "done" ? "done" : s.phase.status === "in_progress" ? "now" : "next";
    const gone = (day(today) - day(s.start) + 0.5) / (day(s.end) - day(s.start) + 1);
    return { ...s, state, through: state === "done" ? 1 : state === "next" ? 0 : Math.min(0.96, Math.max(0.04, gone)) };
  });
  return { segments, end: line.end, current: segments.findIndex((s) => s.state === "now") };
}

export interface Brief {
  /** Labelled answers: what they asked for, their kind of business, when they need it. */
  facts: [label: string, value: string][];
  /** What they ticked. */
  needs: string[];
  /** What they wrote themselves. */
  words: string[];
}

/** A project request as submitProjectRequest writes it, taken apart so it can be set out properly. Any other text comes back as words. */
export function readBrief(body: string): Brief {
  const out: Brief = { facts: [], needs: [], words: [] };
  for (const block of body.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const words: string[] = [];
    for (const line of block.split("\n")) {
      const fact = /^(Asked for|Business|What success looks like|Timeline|Website): (.+)$/.exec(line);
      if (fact) out.facts.push([fact[1]!, fact[2]!]);
      else if (line.startsWith("- ")) out.needs.push(line.slice(2).trim());
      else if (line.trim()) words.push(line);
    }
    if (words.length) out.words.push(words.join("\n"));
  }
  return out;
}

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
  /** What they asked for when they started it. */
  intake: Note[];
  requests: RequestRow[];
  /** Phases are shown once a proposal has gone out, not while the plan is still a draft. */
  showPlan: boolean;
}

/** What the client told us when they started the project. */
export const intakeNotes = (db: D1Database, projectId: string) => db.prepare("SELECT * FROM notes WHERE project_id = ? AND kind = 'intake' ORDER BY created_at").bind(projectId);

export async function clientProjectView(db: D1Database, project: ProjectWithClient): Promise<ClientProjectView> {
  const [q, i, m, ph, n, r] = await db.batch([
    db.prepare("SELECT * FROM quotes WHERE project_id = ? AND status IN ('sent','accepted','declined') ORDER BY created_at DESC").bind(project.id),
    db.prepare("SELECT * FROM invoices WHERE project_id = ? AND status IN ('draft','open','paid') ORDER BY number").bind(project.id),
    db.prepare("SELECT * FROM maintenance_plans WHERE project_id = ? AND status != 'draft' ORDER BY created_at DESC").bind(project.id),
    db.prepare("SELECT * FROM phases WHERE project_id = ? ORDER BY position").bind(project.id),
    intakeNotes(db, project.id),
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
  /** Phases of every project, in order. */
  phases: Phase[];
}

/** Everything on a client's portal home: projects, and what's waiting on them. */
export async function clientOverview(db: D1Database, clientId: string): Promise<ClientOverview> {
  const [p, q, i, m, ph] = await db.batch([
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
    db.prepare("SELECT ph.* FROM phases ph JOIN projects p ON p.id = ph.project_id WHERE p.client_id = ? ORDER BY ph.project_id, ph.position").bind(clientId),
  ]);
  return {
    projects: (p.results ?? []) as ClientOverview["projects"],
    proposals: (q.results ?? []) as ClientOverview["proposals"],
    invoices: (i.results ?? []) as ClientOverview["invoices"],
    plans: (m.results ?? []) as ClientOverview["plans"],
    phases: (ph.results ?? []) as Phase[],
  };
}

export interface PortalNav {
  projects: { id: string; name: string; status: string }[];
  /** Requests where the team is waiting for an answer. */
  replies: number;
  /** Invoices, proposals and care plans to pay, approve or start. */
  due: number;
  /** Messages this person hasn't opened. */
  messages: number;
  /** In their projects: mockups to review, things we need, requirements to approve or try. */
  todo: number;
}

/** What's waiting on the client inside a project, leaving out messages. */
export const todoCount = (w: ProjectWaiting | undefined) => (w ? w.mockups + w.tasks + w.approve + w.ready : 0);

/** What the portal's menu shows on every page. */
export async function portalNav(db: D1Database, user: Pick<ClientUser, "id" | "client_id" | "role" | "billing">): Promise<PortalNav> {
  const clientId = user.client_id;
  const waiting = waitingByProject(db, user);
  const [p, r, d] = await db.batch([
    db.prepare("SELECT id, name, status FROM projects WHERE client_id = ? AND status != 'lost' ORDER BY updated_at DESC").bind(clientId),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM requests r JOIN projects p ON p.id = r.project_id WHERE p.client_id = ? AND r.status IN ('open','in_progress')
         AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'team'`,
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM invoices i JOIN projects p ON p.id = i.project_id WHERE p.client_id = ?1 AND i.status = 'open')
           + (SELECT COUNT(*) FROM quotes q JOIN projects p ON p.id = q.project_id WHERE p.client_id = ?1 AND q.status = 'sent')
           + (SELECT COUNT(*) FROM maintenance_plans m JOIN projects p ON p.id = m.project_id WHERE p.client_id = ?1 AND m.status IN ('pending','past_due')) AS n`,
      )
      .bind(clientId),
  ]);
  const n = (x: D1Result | undefined) => (x?.results?.[0] as { n: number } | undefined)?.n ?? 0;
  const w = await waiting;
  return {
    projects: (p?.results ?? []) as PortalNav["projects"],
    replies: n(r),
    due: seesBilling(user) ? n(d) : 0,
    messages: w.reduce((sum, x) => sum + x.messages, 0),
    todo: w.reduce((sum, x) => sum + todoCount(x), 0),
  };
}

export interface ActivityItem {
  at: string;
  kind: "project" | "proposal" | "accepted" | "paid" | "client" | "team" | "work" | "brief" | "mockup" | "link" | "tutorial" | "update" | "task" | "built";
  title: string;
  detail: string;
  href: string;
}

/** What has happened lately, newest first: updates, proposals, payments, messages and care plan work. For one project, or all of a client's. Without billing, nothing about money. */
export async function clientActivity(db: D1Database, clientId: string, opts: { projectId?: string; limit?: number; billing: boolean }): Promise<ActivityItem[]> {
  const limit = opts.limit ?? 8;
  const mine = opts.projectId ? "p.client_id = ? AND p.id = ?" : "p.client_id = ?";
  const query = (sql: string, tail: string, max = limit) => db.prepare(`${sql} WHERE ${mine} ${tail} LIMIT ${max}`).bind(...(opts.projectId ? [clientId, opts.projectId] : [clientId]));
  const [p, q, i, m, l, w, n, t, u, k, b] = await db.batch([
    query("SELECT p.id, p.name, p.created_at, p.requirements_shared_at, p.requirements_approved_at, p.requirements_approved_by FROM projects p", "ORDER BY p.created_at DESC"),
    query("SELECT q.*, p.name FROM quotes q JOIN projects p ON p.id = q.project_id", "AND q.status IN ('sent','accepted') ORDER BY COALESCE(q.accepted_at, q.sent_at) DESC"),
    query("SELECT i.*, p.name FROM invoices i JOIN projects p ON p.id = i.project_id", "AND i.status = 'paid' ORDER BY i.paid_at DESC"),
    query(
      `SELECT m.author, m.author_name, m.created_at, r.id AS request_id, r.title,
         m.rowid = (SELECT MIN(f.rowid) FROM request_messages f WHERE f.request_id = r.id) AS first
       FROM request_messages m JOIN requests r ON r.id = m.request_id JOIN projects p ON p.id = r.project_id`,
      "ORDER BY m.created_at DESC",
      50,
    ),
    query("SELECT l.*, mp.token, mp.project_id, mp.name AS plan, p.name FROM maintenance_logs l JOIN maintenance_plans mp ON mp.id = l.plan_id JOIN projects p ON p.id = mp.project_id", "AND mp.status != 'draft' ORDER BY l.work_date DESC"),
    query("SELECT w.*, p.name FROM project_items w JOIN projects p ON p.id = w.project_id", "AND w.shared_at IS NOT NULL ORDER BY MAX(w.shared_at, COALESCE(w.answered_at, '')) DESC"),
    query("SELECT n.id, n.title, n.shared_at, n.project_id, p.name FROM notes n JOIN projects p ON p.id = n.project_id", "AND n.shared_at IS NOT NULL AND n.kind != 'intake' ORDER BY n.shared_at DESC"),
    // Messages about a mockup or a question are left out: approving a mockup is listed by itself.
    query(
      "SELECT t.author, t.author_name, t.created_at, t.project_id, t.project_id AS request_id, p.name FROM project_messages t JOIN projects p ON p.id = t.project_id",
      "AND t.about IS NULL ORDER BY t.id DESC",
      50,
    ),
    query("SELECT u.id, u.health, u.posted_at, u.project_id, p.name FROM project_updates u JOIN projects p ON p.id = u.project_id", "AND u.posted_at IS NOT NULL ORDER BY u.posted_at DESC"),
    query("SELECT k.id, k.title, k.created_at, k.done_at, k.done_by, k.project_id FROM project_tasks k JOIN projects p ON p.id = k.project_id", "ORDER BY COALESCE(k.done_at, k.created_at) DESC"),
    query(
      "SELECT b.requirement_id, b.status, b.confirmed_by, b.updated_at, b.project_id, p.shared_requirements_json FROM requirement_progress b JOIN projects p ON p.id = b.project_id",
      "AND b.status IN ('ready', 'done') AND p.shared_requirements_json IS NOT NULL ORDER BY b.updated_at DESC",
    ),
  ]);
  const rows = (x: D1Result | undefined) => (x?.results ?? []) as any[];
  const money = (x: D1Result | undefined) => (opts.billing ? rows(x) : []);
  // A conversation can run to many messages. Keep the latest from each side.
  const said = new Set<string>();
  const latest = (x: any) => {
    const side = `${x.request_id} ${x.author}`;
    return !said.has(side) && Boolean(said.add(side));
  };
  const SHARED: Record<string, [title: string, page: string]> = { mockup: ["Mockup to review", "mockups"], link: ["Product link added", "product"], tutorial: ["Tutorial added", "tutorials"] };
  const items: ActivityItem[] = [
    ...rows(p).flatMap((x): ActivityItem[] => [
      { at: x.created_at, kind: "project", title: "Project requested", detail: x.name, href: `/portal/projects/${x.id}` },
      ...(x.requirements_shared_at ? [{ at: x.requirements_shared_at, kind: "brief" as const, title: "Requirements shared", detail: x.name, href: `/portal/projects/${x.id}/requirements` }] : []),
      ...(x.requirements_approved_at
        ? [{ at: x.requirements_approved_at, kind: "accepted" as const, title: `${x.requirements_approved_by} approved the requirements`, detail: x.name, href: `/portal/projects/${x.id}/requirements` }]
        : []),
    ]),
    ...rows(u).map((x): ActivityItem => ({ at: x.posted_at, kind: "update", title: `Update: ${HEALTH[x.health as Health].toLowerCase()}`, detail: x.name, href: `/portal/projects/${x.project_id}/updates#update-${x.id}` })),
    ...rows(k).map((x): ActivityItem => ({
      at: x.done_at ?? x.created_at,
      kind: x.done_at ? "accepted" : "task",
      title: x.done_at ? `${x.done_by} finished a to-do` : "Added to your to-do list",
      detail: x.title,
      href: `/portal/projects/${x.project_id}/todo#task-${x.id}`,
    })),
    ...rows(b).flatMap((x): ActivityItem[] => {
      const f = parseStoredRequirements(x.shared_requirements_json)?.features.find((y) => y.id === x.requirement_id);
      const title = x.status === "ready" ? "Ready to try" : x.confirmed_by ? `${x.confirmed_by} confirmed it works` : "Finished";
      return f ? [{ at: x.updated_at, kind: "built", title, detail: f.title, href: `/portal/projects/${x.project_id}/requirements/${f.id}` }] : [];
    }),
    ...money(q).flatMap((x): ActivityItem[] => [
      ...(x.sent_at ? [{ at: x.sent_at, kind: "proposal" as const, title: `Proposal ${x.number} sent`, detail: x.name, href: `/p/${x.token}` }] : []),
      ...(x.accepted_at ? [{ at: x.accepted_at, kind: "accepted" as const, title: `${x.accepted_name ?? "You"} accepted the proposal`, detail: x.name, href: `/p/${x.token}` }] : []),
    ]),
    ...money(i)
      .filter((x) => x.paid_at)
      .map((x): ActivityItem => ({ at: x.paid_at, kind: "paid", title: `${formatMoney(x.amount_cents)} paid`, detail: `Invoice ${x.number}`, href: `/i/${x.token}` })),
    ...rows(m).filter(latest).map((x): ActivityItem => {
      const team = x.author === "team";
      return { at: x.created_at, kind: team ? "team" : "client", title: team ? "The team replied" : `${x.author_name} ${x.first ? "sent a request" : "replied"}`, detail: x.title, href: `/portal/requests/${x.request_id}` };
    }),
    ...rows(w).flatMap((x): ActivityItem[] => {
      const [title, page] = SHARED[x.kind]!;
      const href = `/portal/projects/${x.project_id}/${page}${x.kind === "link" ? "" : `/${x.id}`}`;
      return [
        { at: x.shared_at, kind: x.kind, title: x.kind === "mockup" && x.version > 1 ? "New version to review" : title, detail: x.title, href },
        ...(x.answered_at ? [{ at: x.answered_at, kind: x.status === "approved" ? ("accepted" as const) : ("client" as const), title: `${x.answered_by} ${x.status === "approved" ? "approved a mockup" : "asked for changes"}`, detail: x.title, href }] : []),
      ];
    }),
    ...rows(n).map((x): ActivityItem => ({ at: x.shared_at, kind: "brief", title: "Notes shared", detail: x.title ?? x.name, href: `/portal/projects/${x.project_id}/requirements#notes` })),
    ...rows(t).filter(latest).map((x): ActivityItem => ({ at: x.created_at, kind: x.author, title: x.author === "team" ? "The team sent a message" : `${x.author_name} sent a message`, detail: x.name, href: `/portal/projects/${x.project_id}/messages` })),
    ...rows(l).map((x): ActivityItem => ({ at: x.work_date, kind: "work", title: x.description, detail: "Care plan work", href: opts.billing ? `/m/${x.token}` : `/portal/projects/${x.project_id}` })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/* ---------------- Requests ---------------- */

export async function createRequest(
  db: D1Database,
  input: { projectId: string; user: { id: string; name: string }; kind: RequestKind; title: string; body: string; urgent?: boolean; uploads?: Upload[] },
): Promise<string> {
  const id = randomId();
  const message = randomId();
  await db.batch([
    db
      .prepare("INSERT INTO requests (id, project_id, user_id, kind, title, urgency) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, input.projectId, input.user.id, input.kind, input.title.slice(0, 200), input.urgent ? "urgent" : "normal"),
    db
      .prepare("INSERT INTO request_messages (id, request_id, author, user_id, author_name, body) VALUES (?, ?, 'client', ?, ?, ?)")
      .bind(message, id, input.user.id, input.user.name, input.body.slice(0, 10000)),
  ]);
  await saveFiles(db, input.projectId, { request: message }, input.uploads ?? []);
  await touchProject(db, input.projectId);
  await logActivity(db, input.projectId, "request", `${input.user.name} asked: ${input.title}`);
  return id;
}

/** Add a message. A client writing on a closed request reopens it. */
export async function addRequestMessage(
  db: D1Database,
  request: PortalRequest,
  input: { author: "client" | "team"; userId?: string | null; authorName: string; body: string; status?: RequestStatus; uploads?: Upload[] },
) {
  const message = randomId();
  const reopen = input.author === "client" && (request.status === "done" || request.status === "declined");
  const status = input.status ?? (reopen ? "open" : request.status);
  await db.batch([
    db
      .prepare("INSERT INTO request_messages (id, request_id, author, user_id, author_name, body) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(message, request.id, input.author, input.userId ?? null, input.authorName, input.body.slice(0, 10000)),
    setRequestStatus(db, request.id, status),
  ]);
  await saveFiles(db, request.project_id, { request: message }, input.uploads ?? []);
}

/** Moves a request along. Anything but "done" forgets that it was confirmed fixed. */
export function setRequestStatus(db: D1Database, id: string, status: RequestStatus) {
  return db
    .prepare("UPDATE requests SET status = ?1, updated_at = ?2, confirmed_by = CASE ?1 WHEN 'done' THEN confirmed_by END, confirmed_at = CASE ?1 WHEN 'done' THEN confirmed_at END WHERE id = ?3")
    .bind(status, nowIso(), id);
}

/** The client says it's fixed. False if it isn't marked done, or someone already said so. */
export async function confirmRequest(db: D1Database, request: PortalRequest, by: string): Promise<boolean> {
  const res = await db.prepare("UPDATE requests SET confirmed_by = ?, confirmed_at = ? WHERE id = ? AND status = 'done' AND confirmed_at IS NULL").bind(by, nowIso(), request.id).run();
  if (!res.meta.changes) return false;
  await logActivity(db, request.project_id, "request", `${by} confirmed it's fixed: ${request.title}`);
  return true;
}

export function getRequest(db: D1Database, id: string) {
  return db.prepare(`${REQUEST_SELECT} WHERE r.id = ?`).bind(id).first<RequestRow>();
}

export async function requestMessages(db: D1Database, request: PortalRequest): Promise<RequestMessage[]> {
  const [{ results }, files] = await Promise.all([
    db.prepare("SELECT * FROM request_messages WHERE request_id = ? ORDER BY created_at, rowid").bind(request.id).all<Omit<RequestMessage, "files">>(),
    projectFiles(db, request.project_id, "request_message"),
  ]);
  return (results ?? []).map((m) => ({ ...m, files: files.filter((f) => f.request_message_id === m.id) }));
}

export async function listRequests(db: D1Database, filter: "waiting" | "open" | "all"): Promise<RequestRow[]> {
  const where =
    filter === "all"
      ? ""
      : filter === "open"
        ? "WHERE r.status IN ('open','in_progress')"
        : "WHERE r.status IN ('open','in_progress') AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client'";
  const { results } = await db.prepare(`${REQUEST_SELECT} ${where} ORDER BY r.urgency = 'urgent' AND r.status IN ('open','in_progress') DESC, r.updated_at DESC LIMIT 200`).all<RequestRow>();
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

/* ---------------- Billing: the portal's page, and the one for clients who don't use it ---------------- */

export interface ClientBilling {
  invoices: (Invoice & { project_name: string })[];
  proposals: (Quote & { project_name: string })[];
  plans: (MaintenancePlan & { project_name: string })[];
}

/** Everything a client can pay or start: open and paid invoices, proposals waiting, care plans. The portal also shows what's scheduled. */
export async function clientBilling(db: D1Database, clientId: string, opts: { scheduled?: boolean } = {}): Promise<ClientBilling> {
  const [i, q, m] = await db.batch([
    db
      .prepare(
        `SELECT i.*, p.name AS project_name FROM invoices i JOIN projects p ON p.id = i.project_id
         WHERE p.client_id = ? AND i.status IN (${opts.scheduled ? "'open', 'draft', 'paid'" : "'open', 'paid'"})
         ORDER BY i.status = 'paid', i.status = 'draft', CASE WHEN i.status = 'open' THEN i.due_date END, i.paid_at DESC, i.number DESC LIMIT 100`,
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

/** The first things a new client can do while we plan: which of them are done. */
export async function firstSteps(db: D1Database, clientId: string): Promise<{ files: boolean; team: boolean; message: boolean }> {
  const row = await db
    .prepare(
      `SELECT
         EXISTS (SELECT 1 FROM files f JOIN projects p ON p.id = f.project_id
           LEFT JOIN project_messages m ON m.id = f.message_id LEFT JOIN request_messages r ON r.id = f.request_message_id
           WHERE p.client_id = ?1 AND 'client' IN (f.author, m.author, r.author)) AS files,
         ((SELECT COUNT(*) FROM client_users WHERE client_id = ?1) > 1
           OR EXISTS (SELECT 1 FROM client_links WHERE client_id = ?1 AND kind = 'invite' AND used_at IS NULL)) AS team,
         EXISTS (SELECT 1 FROM project_messages m JOIN projects p ON p.id = m.project_id WHERE p.client_id = ?1 AND m.author = 'client') AS message`,
    )
    .bind(clientId)
    .first<{ files: number; team: number; message: number }>();
  return { files: Boolean(row?.files), team: Boolean(row?.team), message: Boolean(row?.message) };
}

/** What a care plan has covered this month: hours used, and the work done lately. */
export interface PlanUse {
  used: number;
  recent: { work_date: string; hours: number; description: string }[];
}

export async function planUse(db: D1Database, planIds: string[], today: string): Promise<Map<string, PlanUse>> {
  if (!planIds.length) return new Map();
  const { results } = await db
    .prepare("SELECT plan_id, work_date, hours, description FROM maintenance_logs WHERE plan_id IN (SELECT value FROM json_each(?)) ORDER BY work_date DESC, created_at DESC LIMIT 300")
    .bind(JSON.stringify(planIds))
    .all<{ plan_id: string; work_date: string; hours: number; description: string }>();
  return new Map(
    planIds.map((id) => {
      const mine = (results ?? []).filter((l) => l.plan_id === id);
      const used = mine.filter((l) => l.work_date.slice(0, 7) === today.slice(0, 7)).reduce((n, l) => n + l.hours, 0);
      return [id, { used: Math.round(used * 10) / 10, recent: mine.slice(0, 5) }];
    }),
  );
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
