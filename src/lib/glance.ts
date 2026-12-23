import { type PipelineProject, nextStep, pipeline } from "./pipeline";
import { type Health, type WorkTask, allTasks, updatesDue } from "./progress";
import { addDays, dayOf, formatMoney, shortDate } from "./util";
import { teamUnread } from "./workspace";

/** What's going on in each project: how it's going, what we do next and what we're waiting on the client for. */

export interface Move {
  side: "team" | "client";
  title: string;
  due: string | null;
  /** Past its date. */
  late: boolean;
  href: string;
}

/** Everything open on one project, before it's put into words. */
export interface OpenItems {
  tasks: Pick<WorkTask, "id" | "side" | "title" | "due_on">[];
  /** Who wrote last, when we haven't read it. */
  unread: string | null;
  requests: { id: string; title: string }[];
  meetings: { id: string; title: string | null }[];
  invoices: { number: string; amount_cents: number; due_date: string | null }[];
  quotes: { number: string; total_cents: number }[];
  mockups: string[];
  /** The requirements are waiting for a yes. */
  approve: boolean;
  /** Finished features they haven't tried. */
  ready: number;
  failed: string[];
  updateDue: boolean;
  update: { id: string; health: Health; summary: string; on: string } | null;
  latest: { text: string; on: string }[];
}

export const nothingOpen = (): OpenItems => ({ tasks: [], unread: null, requests: [], meetings: [], invoices: [], quotes: [], mockups: [], approve: false, ready: 0, failed: [], updateDue: false, update: null, latest: [] });

export interface Glance {
  project: PipelineProject;
  /** Null when there's no work under way to judge. */
  health: Health | null;
  /** What makes it at risk or delayed, in a few words. */
  why: string;
  /** The phase it's on, or the next to start. */
  phase: { name: string; end: string | null; late: boolean; started: boolean } | null;
  ours: Move[];
  theirs: Move[];
  update: OpenItems["update"];
  latest: OpenItems["latest"];
}

const RANK: Record<Health, number> = { on_track: 0, at_risk: 1, delayed: 2 };
const worse = (a: Health, b: Health) => (RANK[a] >= RANK[b] ? a : b);
/** An update says how it was going when it was posted. After this it's old news. */
const UPDATE_COUNTS_DAYS = 21;

export function glance(p: PipelineProject, open: OpenItems, today: string): Glance {
  const base = `/admin/projects/${p.id}`;
  const active = p.status === "active";
  const moves: (Move & { now?: boolean })[] = [];
  const add = (side: Move["side"], title: string, href: string, due: string | null = null, now = false) => moves.push({ side, title, href, due, late: Boolean(due && due < today), now });

  const phase = active ? (p.phases.find((x) => x.status === "in_progress") ?? p.phases.find((x) => x.status === "planned")) : undefined;
  const dates = p.plan?.segments.find((s) => s.phase.id === phase?.id);
  const started = phase?.status === "in_progress";
  const phaseLate = Boolean(started && dates && dates.end < today);
  if (active) {
    if (!p.phases.length) add("team", "Add the plan", `${base}?tab=plan`, null, true);
    else if (!p.start_date) add("team", "Set a start date", `${base}?tab=plan`, null, true);
    if (phaseLate) add("team", `Finish ${phase!.name}`, `${base}?tab=plan`, dates!.end);
    else if (phase && !started && dates && dates.start <= today) add("team", `Start ${phase.name}`, `${base}?tab=plan`, dates.start);
  }

  if (open.unread) add("team", `Reply to ${open.unread}`, `${base}?tab=messages`, null, true);
  for (const r of open.requests) add("team", `Reply about “${r.title}”`, `/admin/requests/${r.id}`, null, true);
  for (const m of open.meetings) add("team", `Check the notes from ${m.title || "the last meeting"}`, `${base}/meetings/${m.id}`, null, true);
  for (const t of open.tasks) add(t.side, t.title, `${base}?tab=tasks#${t.side === "team" ? "ours" : "task"}-${t.id}`, t.due_on);
  if (open.updateDue) add("team", "Post a weekly update", `${base}?tab=updates#add-update`);

  for (const i of open.invoices) add("client", `Pay ${i.number}, ${formatMoney(i.amount_cents)}`, `${base}?tab=billing`, i.due_date);
  for (const name of open.failed) add("client", `Update the card for ${name}`, `${base}?tab=maintenance`, null, true);
  for (const q of open.quotes) add("client", `Accept ${q.number}, ${formatMoney(q.total_cents)}`, `${base}?tab=quote`, null, true);
  if (open.approve) add("client", "Approve the requirements", `${base}?tab=requirements`, null, true);
  if (open.mockups.length) add("client", open.mockups.length === 1 ? `Review the ${open.mockups[0]} mockup` : `Review ${open.mockups.length} mockups`, `${base}?tab=mockups`, null, true);
  if (open.ready) add("client", open.ready === 1 ? "Try a finished feature" : `Try ${open.ready} finished features`, `${base}?tab=requirements`);

  const next = nextStep({ ...p, hasRequirements: Boolean(p.requirements_json), phases: p.phases.length, care: Boolean(p.care) });
  if (next && !next.waiting) add("team", next.short, `${base}?tab=${next.tab}`, null, true);

  // Late first, the longest wait at the top. Then what can be done now, then by date, then the rest.
  const order = (m: Move & { now?: boolean }) => (m.late ? 0 : m.now ? 1 : m.due ? 2 : 3);
  moves.sort((a, b) => order(a) - order(b) || (a.due ?? "").localeCompare(b.due ?? ""));
  const side = (s: Move["side"]) => moves.filter((m) => m.side === s).map(({ now, ...m }) => m);

  const late = moves.filter((m) => m.late).length;
  const said = open.update && open.update.on >= addDays(today, -UPDATE_COUNTS_DAYS) ? open.update : null;
  let health: Health | null = null;
  let why = "";
  if (active) {
    const seen: Health = phaseLate ? "delayed" : late ? "at_risk" : "on_track";
    health = worse(seen, said?.health ?? "on_track");
    if (phaseLate) why = `${phase!.name} was due ${shortDate(dates!.end)}`;
    else if (late) why = `${late} late`;
    else if (health !== "on_track") why = `From the ${shortDate(said!.on)} update`;
  }
  return {
    project: p,
    health,
    why,
    phase: phase ? { name: phase.name, end: dates?.end ?? null, late: phaseLate, started } : null,
    ours: side("team"),
    theirs: side("client"),
    update: open.update,
    latest: open.latest,
  };
}

/** The ones that need the most help first, then the first to finish. */
export const byNeed = (a: Glance, b: Glance) =>
  (b.health ? RANK[b.health] : -1) - (a.health ? RANK[a.health] : -1) || (a.project.plan?.end ?? "9999").localeCompare(b.project.plan?.end ?? "9999");

const LATEST = 4;

export async function glances(db: D1Database, today: string): Promise<Glance[]> {
  const [projects, tasks, unread, due, rows] = await Promise.all([
    pipeline(db, today),
    allTasks(db, { since: "9999" }),
    teamUnread(db),
    updatesDue(db),
    db.batch([
      db.prepare(
        `SELECT r.project_id, r.id, r.title FROM requests r WHERE r.status IN ('open', 'in_progress')
           AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client' ORDER BY r.urgency = 'urgent' DESC, r.updated_at`,
      ),
      db.prepare("SELECT project_id, id, title FROM notes WHERE found_json IS NOT NULL AND applied_at IS NULL ORDER BY created_at"),
      db.prepare("SELECT project_id, number, amount_cents, due_date FROM invoices WHERE status = 'open' ORDER BY due_date"),
      db.prepare("SELECT project_id, number, total_cents FROM quotes WHERE status = 'sent' ORDER BY sent_at"),
      db.prepare("SELECT project_id, title FROM project_items WHERE kind = 'mockup' AND status = 'review' AND shared_at IS NOT NULL ORDER BY position"),
      db.prepare(
        `SELECT p.id AS project_id, (p.shared_requirements_json IS NOT NULL AND p.approved_requirements_json IS NOT p.shared_requirements_json AND p.status IN ('inquiry', 'discovery', 'proposal', 'active')) AS approve,
           (SELECT COUNT(*) FROM requirement_progress r WHERE r.project_id = p.id AND r.status = 'ready' AND p.shared_requirements_json IS NOT NULL) AS ready
         FROM projects p WHERE p.shared_requirements_json IS NOT NULL`,
      ),
      db.prepare("SELECT project_id, name FROM maintenance_plans WHERE status = 'past_due'"),
      db.prepare(
        `SELECT project_id, id, health, summary, posted_at FROM (SELECT u.*, ROW_NUMBER() OVER (PARTITION BY project_id ORDER BY posted_at DESC) AS n FROM project_updates u WHERE posted_at IS NOT NULL) WHERE n = 1`,
      ),
      db
        .prepare(
          `SELECT project_id, text, at FROM (SELECT x.*, ROW_NUMBER() OVER (PARTITION BY project_id ORDER BY at DESC) AS n FROM (
             SELECT project_id, 'Done: ' || title AS text, done_at AS at FROM team_tasks WHERE done_at IS NOT NULL
             UNION ALL SELECT project_id, COALESCE(done_by, 'The client') || ' finished: ' || title, done_at FROM project_tasks WHERE done_at IS NOT NULL
             UNION ALL SELECT project_id, COALESCE(NULLIF(title, ''), 'Meeting'), met_on FROM notes WHERE met_on IS NOT NULL
             UNION ALL SELECT project_id, message, created_at FROM activity WHERE project_id IS NOT NULL AND kind NOT IN ('task', 'note', 'update')
           ) x) WHERE n <= ?`,
        )
        .bind(LATEST),
    ]),
  ]);
  const all = new Map(projects.map((p) => [p.id, nothingOpen()]));
  const each = (i: number, put: (o: OpenItems, r: any) => void) => {
    for (const r of (rows[i]!.results ?? []) as { project_id: string }[]) {
      const o = all.get(r.project_id);
      if (o) put(o, r);
    }
  };
  for (const t of tasks) all.get(t.project_id)?.tasks.push(t);
  for (const m of unread) if (all.has(m.project_id)) all.get(m.project_id)!.unread = m.author_name;
  for (const u of due) if (all.has(u.id)) all.get(u.id)!.updateDue = true;
  each(0, (o, r) => o.requests.push(r));
  each(1, (o, r) => o.meetings.push(r));
  each(2, (o, r) => o.invoices.push(r));
  each(3, (o, r) => o.quotes.push(r));
  each(4, (o, r) => o.mockups.push(r.title));
  each(5, (o, r) => Object.assign(o, { approve: Boolean(r.approve), ready: r.ready }));
  each(6, (o, r) => o.failed.push(r.name));
  each(7, (o, r) => (o.update = { id: r.id, health: r.health, summary: r.summary, on: dayOf(r.posted_at) }));
  each(8, (o, r) => o.latest.push({ text: r.text, on: dayOf(r.at) }));
  return projects.map((p) => glance(p, all.get(p.id)!, today));
}
