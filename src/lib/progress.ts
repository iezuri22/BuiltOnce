import { type Changes, type Feature, countChanges, parseStoredRequirements, requirementChanges } from "./requirements";
import { logActivity, touchProject } from "./services";
import type { ProjectWithClient } from "./types";
import { addDays, nowIso, randomId } from "./util";
import { type StoredFile, type Upload, saveFiles, sendProjectMessage } from "./workspace";

/** How a project is going, for the client: updates from the team, what we need from them, and requirements they approve and watch get built. */

/* ---------------- Updates ---------------- */

export const HEALTH = { on_track: "On track", at_risk: "At risk", delayed: "Delayed" } as const;
export type Health = keyof typeof HEALTH;
export const isHealth = (v: unknown): v is Health => typeof v === "string" && Object.hasOwn(HEALTH, v);

/** The Process page promises an update every week. */
export const UPDATE_EVERY_DAYS = 7;

export interface ProjectUpdate {
  id: string;
  project_id: string;
  health: Health;
  summary: string;
  /** One thing to a line. */
  done: string | null;
  next: string | null;
  body: string | null;
  /** Null while it's a draft. */
  posted_at: string | null;
  created_at: string;
  updated_at: string;
  files: StoredFile[];
}

/** A project's updates, newest first. Drafts come first of all, unless only posted ones are wanted. */
export async function listUpdates(db: D1Database, projectId: string, opts: { posted?: boolean } = {}): Promise<ProjectUpdate[]> {
  const [u, f] = await db.batch([
    db
      .prepare(`SELECT * FROM project_updates WHERE project_id = ? ${opts.posted ? "AND posted_at IS NOT NULL" : ""} ORDER BY posted_at IS NOT NULL, posted_at DESC, created_at DESC LIMIT 200`)
      .bind(projectId),
    db.prepare("SELECT * FROM files WHERE project_id = ? AND update_id IS NOT NULL ORDER BY created_at, position").bind(projectId),
  ]);
  const files = (f!.results ?? []) as StoredFile[];
  return ((u!.results ?? []) as Omit<ProjectUpdate, "files">[]).map((x) => ({ ...x, files: files.filter((y) => y.update_id === x.id) }));
}

export async function getUpdate(db: D1Database, projectId: string, id: string): Promise<ProjectUpdate | null> {
  return (await listUpdates(db, projectId)).find((u) => u.id === id) ?? null;
}

export interface UpdateInput {
  health: Health;
  summary: string;
  done: string | null;
  next: string | null;
  body: string | null;
  uploads: Upload[];
}

/** Saves an update, new or changed. Posting is separate, so nobody reads it before its files are in. */
export async function saveUpdate(db: D1Database, projectId: string, id: string | null, input: UpdateInput): Promise<string> {
  const key = id ?? randomId();
  await db
    .prepare(
      `INSERT INTO project_updates (id, project_id, health, summary, done, next, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT (id) DO UPDATE SET health = ?3, summary = ?4, done = ?5, next = ?6, body = ?7, updated_at = ?8`,
    )
    .bind(key, projectId, input.health, input.summary, input.done, input.next, input.body, nowIso())
    .run();
  await saveFiles(db, projectId, { update: key }, input.uploads);
  return key;
}

export async function postUpdate(db: D1Database, projectId: string, id: string) {
  await db.prepare("UPDATE project_updates SET posted_at = COALESCE(posted_at, ?) WHERE id = ? AND project_id = ?").bind(nowIso(), id, projectId).run();
  await touchProject(db, projectId);
  await logActivity(db, projectId, "update", "Update posted for the client");
}

export async function deleteUpdate(db: D1Database, projectId: string, id: string) {
  await db.prepare("DELETE FROM project_updates WHERE id = ? AND project_id = ?").bind(id, projectId).run();
}

/** The newest update of each of a client's open projects, latest first. */
export async function latestUpdates(db: D1Database, clientId: string): Promise<(Omit<ProjectUpdate, "files"> & { project_name: string })[]> {
  const { results } = await db
    .prepare(
      `SELECT u.*, p.name AS project_name FROM project_updates u JOIN projects p ON p.id = u.project_id
       WHERE p.client_id = ? AND p.status != 'lost' AND u.posted_at IS NOT NULL
         AND u.id = (SELECT x.id FROM project_updates x WHERE x.project_id = p.id AND x.posted_at IS NOT NULL ORDER BY x.posted_at DESC, x.created_at DESC LIMIT 1)
       ORDER BY u.posted_at DESC`,
    )
    .bind(clientId)
    .all<Omit<ProjectUpdate, "files"> & { project_name: string }>();
  return results ?? [];
}

/** Remembers that someone has read a project's updates. */
export async function markUpdatesSeen(db: D1Database, userId: string, projectId: string) {
  await db
    .prepare("INSERT INTO project_seen (user_id, project_id, updates_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, project_id) DO UPDATE SET updates_at = ?3")
    .bind(userId, projectId, nowIso())
    .run();
}

export interface UpdateDue {
  id: string;
  name: string;
  last: string | null;
  /** When the work began. */
  start: string;
}

/** Projects being built that have gone a week without an update. */
export async function updatesDue(db: D1Database): Promise<UpdateDue[]> {
  const since = new Date(Date.now() - UPDATE_EVERY_DAYS * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const { results } = await db
    .prepare(
      `SELECT * FROM (SELECT p.id, p.name, COALESCE(p.start_date, p.created_at) AS start, (SELECT MAX(u.posted_at) FROM project_updates u WHERE u.project_id = p.id) AS last
         FROM projects p WHERE p.status = 'active')
       WHERE COALESCE(last, start) < ?1 ORDER BY COALESCE(last, start) LIMIT 12`,
    )
    .bind(since)
    .all<UpdateDue>();
  return results ?? [];
}

/* ---------------- What we need from the client ---------------- */

export interface ProjectTask {
  id: string;
  project_id: string;
  title: string;
  detail: string | null;
  due_on: string | null;
  done_at: string | null;
  /** Who ticked it off. */
  done_by: string | null;
  created_at: string;
}

const TASK_ORDER = "t.done_at IS NOT NULL, t.done_at DESC, t.due_on IS NULL, t.due_on, t.created_at";

/** What's still needed first, soonest due at the top, then what's done. */
export async function listTasks(db: D1Database, projectId: string): Promise<ProjectTask[]> {
  const { results } = await db.prepare(`SELECT t.* FROM project_tasks t WHERE t.project_id = ? ORDER BY ${TASK_ORDER} LIMIT 200`).bind(projectId).all<ProjectTask>();
  return results ?? [];
}

/** Everything open across a client's projects. */
export async function openTasks(db: D1Database, clientId: string): Promise<(ProjectTask & { project_name: string })[]> {
  const { results } = await db
    .prepare(`SELECT t.*, p.name AS project_name FROM project_tasks t JOIN projects p ON p.id = t.project_id WHERE p.client_id = ? AND p.status != 'lost' AND t.done_at IS NULL ORDER BY ${TASK_ORDER} LIMIT 50`)
    .bind(clientId)
    .all<ProjectTask & { project_name: string }>();
  return results ?? [];
}

/* ---------------- What the team said it would do ---------------- */

/** Only ever shown in admin. */
export interface TeamTask {
  id: string;
  project_id: string;
  title: string;
  detail: string | null;
  due_on: string | null;
  done_at: string | null;
  created_at: string;
}

export async function listTeamTasks(db: D1Database, projectId: string): Promise<TeamTask[]> {
  const { results } = await db.prepare(`SELECT t.* FROM team_tasks t WHERE t.project_id = ? ORDER BY ${TASK_ORDER} LIMIT 200`).bind(projectId).all<TeamTask>();
  return results ?? [];
}

export type Side = "team" | "client";

/** Something to do and whose it is: ours, or the client's. */
export interface WorkTask extends ProjectTask {
  side: Side;
  project_name: string;
  client_name: string;
  client_company: string | null;
}

/** Everything to do across projects, soonest first, then what's been finished since a given moment. */
export async function allTasks(db: D1Database, { project = null, since }: { project?: string | null; since: string }): Promise<WorkTask[]> {
  const { results } = await db
    .prepare(
      `SELECT t.*, p.name AS project_name, c.name AS client_name, c.company AS client_company
       FROM (SELECT 'team' AS side, id, project_id, title, detail, due_on, done_at, NULL AS done_by, created_at FROM team_tasks
             UNION ALL SELECT 'client', id, project_id, title, detail, due_on, done_at, done_by, created_at FROM project_tasks) t
       JOIN projects p ON p.id = t.project_id JOIN clients c ON c.id = p.client_id
       WHERE (?1 IS NULL OR t.project_id = ?1) AND (p.status != 'lost' OR ?1 IS NOT NULL) AND (t.done_at IS NULL OR t.done_at >= ?2)
       ORDER BY ${TASK_ORDER} LIMIT 500`,
    )
    .bind(project, since)
    .all<WorkTask>();
  return results ?? [];
}

export const DUE_GROUPS = { late: "Late", week: "Due this week", later: "Later", none: "No date" } as const;
export type DueGroup = keyof typeof DUE_GROUPS;

/** Which part of the list something open belongs in. */
export function dueGroup(due: string | null, today: string): DueGroup {
  return !due ? "none" : due < today ? "late" : due <= addDays(today, 7) ? "week" : "later";
}

export async function saveTeamTask(db: D1Database, projectId: string, id: string | null, input: TaskInput) {
  await db
    .prepare("INSERT INTO team_tasks (id, project_id, title, detail, due_on) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET title = ?3, detail = ?4, due_on = ?5 WHERE project_id = ?2")
    .bind(id ?? randomId(), projectId, input.title, input.detail, input.due_on)
    .run();
}

/** Ticks one off, or puts it back. Finished ones show up in the list to write the next update from. */
export async function setTeamTaskDone(db: D1Database, projectId: string, id: string, done: boolean): Promise<boolean> {
  const task = await db
    .prepare(`UPDATE team_tasks SET done_at = ? WHERE id = ? AND project_id = ? AND done_at IS ${done ? "" : "NOT "}NULL RETURNING title`)
    .bind(done ? nowIso() : null, id, projectId)
    .first<{ title: string }>();
  if (task && done) await logActivity(db, projectId, "task", `Done: ${task.title}`);
  return Boolean(task);
}

export async function deleteTeamTask(db: D1Database, projectId: string, id: string) {
  await db.prepare("DELETE FROM team_tasks WHERE id = ? AND project_id = ?").bind(id, projectId).run();
}

export function getTask(db: D1Database, projectId: string, id: string) {
  return db.prepare("SELECT * FROM project_tasks WHERE id = ? AND project_id = ?").bind(id, projectId).first<ProjectTask>();
}

export type TaskInput = Pick<ProjectTask, "title" | "detail" | "due_on">;

export async function saveTask(db: D1Database, projectId: string, id: string | null, input: TaskInput): Promise<string> {
  const key = id ?? randomId();
  await db
    .prepare("INSERT INTO project_tasks (id, project_id, title, detail, due_on) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET title = ?3, detail = ?4, due_on = ?5")
    .bind(key, projectId, input.title, input.detail, input.due_on)
    .run();
  if (!id) await logActivity(db, projectId, "task", `Asked the client for: ${input.title}`);
  await touchProject(db, projectId);
  return key;
}

/** Ticks a task off, or puts it back on the list. False if someone got there first. */
export async function setTaskDone(db: D1Database, task: ProjectTask, by: string | null): Promise<boolean> {
  const res = await db
    .prepare(`UPDATE project_tasks SET done_at = ?, done_by = ? WHERE id = ? AND done_at IS ${by ? "" : "NOT "}NULL`)
    .bind(by ? nowIso() : null, by, task.id)
    .run();
  if (!res.meta.changes) return false;
  await logActivity(db, task.project_id, "task", by ? `${by} finished: ${task.title}` : `Back on the client's list: ${task.title}`);
  return true;
}

export async function deleteTask(db: D1Database, projectId: string, id: string) {
  await db.prepare("DELETE FROM project_tasks WHERE id = ? AND project_id = ?").bind(id, projectId).run();
}

/* ---------------- Requirements: approved, then built ---------------- */

export const BUILD_STATUSES = { planned: "Planned", building: "Being built", ready: "Ready to try", done: "Done" } as const;
export type BuildStatus = keyof typeof BUILD_STATUSES;
export const isBuildStatus = (v: unknown): v is BuildStatus => typeof v === "string" && Object.hasOwn(BUILD_STATUSES, v);

export interface Progress {
  status: BuildStatus;
  confirmed_by: string | null;
  updated_at: string;
}

/** How far along each requirement is. Any that isn't here is planned. */
export async function buildProgress(db: D1Database, projectId: string): Promise<Map<string, Progress>> {
  const { results } = await db.prepare("SELECT requirement_id, status, confirmed_by, updated_at FROM requirement_progress WHERE project_id = ?").bind(projectId).all<Progress & { requirement_id: string }>();
  return new Map((results ?? []).map((r) => [r.requirement_id, r]));
}

/** How many requirements are finished in each of a client's projects. */
export async function builtByProject(db: D1Database, clientId: string): Promise<Map<string, number>> {
  const { results } = await db
    .prepare("SELECT r.project_id, COUNT(*) AS n FROM requirement_progress r JOIN projects p ON p.id = r.project_id WHERE p.client_id = ? AND r.status = 'done' GROUP BY r.project_id")
    .bind(clientId)
    .all<{ project_id: string; n: number }>();
  return new Map((results ?? []).map((r) => [r.project_id, r.n]));
}

export async function setBuildStatus(db: D1Database, projectId: string, reqId: string, status: BuildStatus, confirmedBy: string | null = null) {
  await (status === "planned"
    ? db.prepare("DELETE FROM requirement_progress WHERE project_id = ? AND requirement_id = ?").bind(projectId, reqId)
    : db
        .prepare(
          `INSERT INTO requirement_progress (project_id, requirement_id, status, confirmed_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT (project_id, requirement_id) DO UPDATE SET status = ?3, confirmed_by = ?4, updated_at = ?5`,
        )
        .bind(projectId, reqId, status, confirmedBy, nowIso())
  ).run();
}

/** The client tried a finished requirement. It works, or it goes back to being built with what they said. False if it isn't ready any more. */
export async function answerRequirement(
  db: D1Database,
  projectId: string,
  feature: Feature,
  user: { id: string; name: string },
  answer: { works: boolean; words: string; uploads: Upload[] },
): Promise<boolean> {
  const res = await db
    .prepare("UPDATE requirement_progress SET status = ?, confirmed_by = ?, updated_at = ? WHERE project_id = ? AND requirement_id = ? AND status = 'ready'")
    .bind(answer.works ? "done" : "building", answer.works ? user.name : null, nowIso(), projectId, feature.id)
    .run();
  if (!res.meta.changes) return false;
  const body = answer.works ? ["Tried it, it works.", answer.words].filter(Boolean).join("\n\n") : answer.words;
  await sendProjectMessage(db, { projectId, author: "client", userId: user.id, authorName: user.name, about: feature.title, topic: `req:${feature.id}`, body, uploads: answer.uploads });
  await logActivity(db, projectId, "requirements", `${user.name} ${answer.works ? "confirmed" : "found a problem with"}: ${feature.title}`);
  return true;
}

type Approvable = Pick<ProjectWithClient, "status" | "shared_requirements_json" | "approved_requirements_json" | "requirements_shared_at" | "requirements_approved_at" | "requirements_approved_by">;

/** Approving means something until the work is finished. */
export const APPROVABLE = ["inquiry", "discovery", "proposal", "active"];

export interface Approval {
  /** The client still has something to approve. */
  waiting: boolean;
  /** What has changed since they last approved. Null if they never have, or nothing has. */
  changes: Changes | null;
  at: string | null;
  by: string | null;
}

export function approval(p: Approvable): Approval {
  const now = parseStoredRequirements(p.shared_requirements_json);
  const before = parseStoredRequirements(p.approved_requirements_json);
  const changes = now && before ? requirementChanges(now, before) : null;
  const differs = changes && countChanges(changes) > 0;
  return {
    waiting: Boolean(now) && APPROVABLE.includes(p.status) && (!before || Boolean(differs)),
    changes: differs ? changes : null,
    at: before ? p.requirements_approved_at : null,
    by: before ? p.requirements_approved_by : null,
  };
}

/** Approves the requirements as they were when the page was opened. False if the team has shared a newer copy since. */
export async function approveRequirements(db: D1Database, projectId: string, user: { id: string; name: string }, sharedAt: string): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE projects SET approved_requirements_json = shared_requirements_json, requirements_approved_at = ?, requirements_approved_by = ?
       WHERE id = ? AND shared_requirements_json IS NOT NULL AND requirements_shared_at = ? AND approved_requirements_json IS NOT shared_requirements_json`,
    )
    .bind(nowIso(), user.name, projectId, sharedAt)
    .run();
  if (!res.meta.changes) return false;
  await sendProjectMessage(db, { projectId, author: "client", userId: user.id, authorName: user.name, about: "Requirements", topic: "requirements", body: "Approved the requirements." });
  await logActivity(db, projectId, "requirements", `${user.name} approved the requirements`);
  return true;
}
