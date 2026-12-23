import { type Change, MOVES, alike, words } from "./compare";
import { type Owner, parseFound, readFollowUp } from "./meetings";
import { clientProjectView, isBuilt, roadmap } from "./portal";
import { type Health, type ProjectTask, type ProjectUpdate, type TeamTask, buildProgress, listTasks, listTeamTasks, listUpdates } from "./progress";
import { parseStoredRequirements } from "./requirements";
import { getPhases } from "./services";
import type { Invoice, Note, Phase, ProjectWithClient } from "./types";
import { addDays, dayOf, lines, shortDate, todayIso } from "./util";
import { type StoredFile, projectLibrary, sharedNotes } from "./workspace";

/**
 * What has happened on a project: every meeting, and everything finished, decided or moved, in one or between them.
 * There's one for the team, and one for the client with only what they've been shown or told.
 */

export interface Happening {
  on: string;
  /** "late" is still open after its date, which is the day it's under. */
  group: "done" | "changed" | "late";
  title: string;
  /** What the project's details know it as. */
  look: string;
  /** "Client's to-do", "Requirement". */
  what: string;
  /** For a change: "Answered", "New date". */
  move: string;
  /** The answer, the new wording, or why. */
  note: string;
  /** Days past its date, or how many days later the date is now. Less than 0 for sooner. */
  days: number;
  /** The date it had, or for one that moved, the date it has now. */
  due?: string | null;
  quote: string;
  meeting: Pick<TimelineMeeting, "id" | "title" | "on"> | null;
  /** In the portal: the page that has it, and its photos and files. */
  href?: string;
  files?: StoredFile[];
}

export interface TimelineMeeting {
  id: string;
  title: string;
  kind: string;
  on: string;
  /** Read, and waiting to be checked. */
  waiting: boolean;
  /** How it compared with where the project was, in a sentence. */
  lead: string;
  /** What everyone took away from it. */
  steps: { title: string; side: Owner; due_on: string | null }[];
  risks: string[];
  /** How it starts, for one that hasn't been read. */
  text: string;
  /** Whether it's in the client's timeline too: its follow-up was posted, or they can read its notes. */
  shared: boolean;
}

export interface PhaseInfo {
  id: string;
  name: string;
  status: string;
  about: string;
  includes: string[];
  /** Null until the project has a start date. */
  start: string | null;
  end: string | null;
  invoice: Pick<Invoice, "number" | "amount_cents" | "status" | "due_date" | "paid_at" | "token"> | null;
}

/** A weekly update, for how that week went. */
export interface WeekUpdate {
  id: string;
  on: string;
  health: Health;
  summary: string;
}

export interface Timeline {
  /** The project's own page. */
  base: string;
  /** Latest first. */
  meetings: TimelineMeeting[];
  happened: Happening[];
  /** Still open after its date, the longest first. */
  late: Happening[];
  updates: WeekUpdate[];
  phases: PhaseInfo[];
}

export interface Period {
  id: string;
  title: string;
  from: string;
  to: string;
  /** The phases it falls in, for a week. */
  phases: string[];
  phase: PhaseInfo | null;
  meetings: TimelineMeeting[];
  done: Happening[];
  changed: Happening[];
  /** Everything that's late, in the week or phase it is now. */
  late: Happening[];
  /** The week's own update. */
  update: WeekUpdate | null;
  /** How many days late a phase finished, or is so far. */
  days: number;
  /** Weeks in a row with nothing in them. */
  quiet: number;
}

const READY = "Ready for the client to try";
const WHAT: Record<Change["kind"], string> = { task: "Client's to-do", ours: "Our next step", requirement: "Requirement", phase: "Schedule", question: "Question", risk: "Risk", limit: "Limit" };

const DAY = 86_400_000;
const daysFrom = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** How many days later the second date is, from dates as they're written: "by Dec 18", "Jan 20". They're never more than half a year apart. */
export function daysLater(was: string, now: string): number {
  const [a, b] = [was, now].map((s) => /[A-Z][a-z]{2} \d{1,2}(?!\d)/.exec(s)?.[0]);
  if (!a || !b) return 0;
  const days = Math.round((Date.parse(`${b}, 2026 UTC`) - Date.parse(`${a}, 2026 UTC`)) / DAY);
  return Number.isNaN(days) ? 0 : days < -182 ? days + 365 : days > 182 ? days - 365 : days;
}

/** One update a meeting made, as something that happened. Null for one that isn't worth a line. */
function fromChange(x: Change, meeting: TimelineMeeting): Happening | null {
  const done = x.to === "done" || x.to === "ready";
  if (x.to === "building") return null;
  return {
    on: meeting.on,
    group: done ? "done" : "changed",
    title: x.kind === "phase" && done ? `${x.title} phase` : x.title,
    look: x.title,
    what: x.to === "ready" ? READY : WHAT[x.kind],
    move: x.to === "moved" && x.due_on ? `Now ${shortDate(x.due_on)}` : x.kind === "risk" ? "Risk closed" : x.to === "dropped" ? "Taken out" : ((MOVES[x.kind] as Record<string, string>)[x.to] ?? ""),
    note: x.note,
    days: x.to === "moved" && x.due_on ? daysLater(x.was, shortDate(x.due_on)) : 0,
    due: x.to === "moved" ? x.due_on : null,
    quote: x.quote,
    meeting,
  };
}

/** The notes a follow-up is posted as. */
const RECAP = /^Recap: /;
export const recapTitle = (title: string) => `Recap: ${title}`.slice(0, 200);

const exactly = (a: string, b: string) => words(a) === words(b);

/** Adds what was finished outside a meeting. What a meeting finished is there already, under the day it was said. */
const adder =
  (happened: Happening[], ready: string) =>
  (at: string | null | undefined, title: string, what: string, { same = exactly, due, ...more }: Partial<Happening> & { same?: (a: string, b: string) => boolean } = {}) => {
    if (!at) return;
    const days = (on: string) => (due ? Math.max(0, daysFrom(due, on)) : 0);
    // Ready to try and done are two different days.
    const known = happened.find((x) => x.group === "done" && (what === ready || x.what !== ready) && same(x.title, title));
    if (known && due) Object.assign(known, { days: days(known.on), due });
    if (!known) happened.push({ on: dayOf(at), group: "done", title, look: title, what, move: "", note: "", days: days(dayOf(at)), due, quote: "", meeting: null, ...more });
    // In the portal, its own page says more than the follow-up it was in. An update says no more than that.
    else if (more.href && known.href?.includes("?note=") && same === exactly) Object.assign(known, { what, href: more.href, files: more.files });
  };

const lateOnes = (tasks: (ProjectTask | TeamTask)[], what: string, today: string, page?: (id: string) => string) =>
  tasks.flatMap((t): Happening[] =>
    !t.done_at && t.due_on && t.due_on < today
      ? [{ on: t.due_on, group: "late", title: t.title, look: t.title, what, move: "", note: "", days: daysFrom(t.due_on, today), due: t.due_on, quote: "", meeting: null, ...(page && { href: page(t.id) }) }]
      : [],
  );
const longest = (a: Happening, b: Happening) => b.days - a.days;
const weekUpdates = (updates: ProjectUpdate[]) => updates.map((u): WeekUpdate => ({ id: u.id, on: dayOf(u.posted_at!), health: u.health, summary: u.summary }));

const PHASE_LOG = "SELECT message, created_at FROM activity WHERE project_id = ? AND kind = 'phase' ORDER BY id DESC LIMIT 200";
type PhaseLog = { message: string; created_at: string }[];
type Plan = ReturnType<typeof roadmap<Phase>> | null;

/** The day each finished phase was marked done. One with no record goes by its date in the plan. */
const phasesDone = (phases: Phase[], plan: Plan, log: PhaseLog, today: string) =>
  phases.flatMap((x, i) => {
    const end = plan?.segments[i]?.end;
    return x.status === "done" ? [{ name: x.name, at: log.find((l) => l.message === `Phase “${x.name}” marked done`)?.created_at ?? (end && end > today ? today : end), due: end }] : [];
  });

const phaseInfo = (phases: Phase[], plan: Plan, invoices: Invoice[] = []) =>
  phases.map(
    (x, i): PhaseInfo => ({
      id: x.id,
      name: x.name,
      status: x.status,
      about: x.description ?? "",
      includes: lines(x.deliverables),
      start: plan?.segments[i]?.start ?? null,
      end: plan?.segments[i]?.end ?? null,
      invoice: invoices.find((v) => v.phase_id === x.id) ?? null,
    }),
  );

export async function projectTimeline(db: D1Database, p: ProjectWithClient): Promise<Timeline> {
  const today = todayIso();
  const [phases, progress, tasks, ours, updates, rest] = await Promise.all([
    getPhases(db, p.id),
    buildProgress(db, p.id),
    listTasks(db, p.id),
    listTeamTasks(db, p.id),
    listUpdates(db, p.id, { posted: true }),
    db.batch([
      db
        .prepare(
          // A shared follow-up repeats the meeting it came from.
          `SELECT id, kind, title, substr(body, 1, 600) AS body, found_json, applied_at, created_at, met_on, shared_at FROM notes
           WHERE project_id = ? AND (kind IN ('meeting', 'call') OR found_json IS NOT NULL) AND COALESCE(title, '') NOT LIKE 'Recap: %'
           ORDER BY COALESCE(met_on, substr(created_at, 1, 10)) DESC, created_at DESC LIMIT 200`,
        )
        .bind(p.id),
      db.prepare("SELECT title, status, answered_at FROM project_items WHERE project_id = ? AND kind = 'mockup'").bind(p.id),
      db.prepare("SELECT title, updated_at FROM requests WHERE project_id = ? AND status = 'done'").bind(p.id),
      db.prepare(PHASE_LOG).bind(p.id),
      db.prepare("SELECT number, phase_id, amount_cents, status, due_date, paid_at, token FROM invoices WHERE project_id = ? AND phase_id IS NOT NULL AND status != 'void'").bind(p.id),
      db.prepare("SELECT id, title, met_on FROM notes WHERE project_id = ? AND shared_at IS NOT NULL AND title LIKE 'Recap: %'").bind(p.id),
    ]),
  ]);
  const [notes, mockups, requests, phaseLog, invoices, recaps] = rest.map((r) => r.results ?? []) as unknown as [
    Note[],
    { title: string; status: string; answered_at: string | null }[],
    { title: string; updated_at: string }[],
    PhaseLog,
    Invoice[],
    Pick<Note, "id" | "title" | "met_on">[],
  ];

  const plan = phases.length && p.start_date ? roadmap(phases, p.start_date, today) : null;
  const happened: Happening[] = [];
  const meetings = notes.map((n): TimelineMeeting => {
    const found = parseFound(n.found_json);
    const added = Boolean(n.applied_at);
    const meeting: TimelineMeeting = {
      id: n.id,
      title: n.title || (n.kind === "call" ? "Call" : "Meeting"),
      kind: n.kind,
      on: n.met_on ?? dayOf(n.created_at),
      waiting: Boolean(found) && !added,
      lead: found?.comparison.split(/(?<=[a-z\d)”"][.!?])\s+(?=[A-Z“"])/)[0] ?? "",
      steps: (found?.steps ?? []).map((x) => ({ title: x.title, side: x.owner, due_on: x.due_on })),
      risks: found?.risks ?? [],
      text: found ? "" : n.body,
      shared: Boolean(n.shared_at) || recaps.some((r) => r.id === found?.posted || (r.met_on === n.met_on && r.title === recapTitle(n.title ?? ""))),
    };
    // Nothing it found has happened until it's been checked and added.
    if (found && added) {
      const plain = { on: meeting.on, group: "changed" as const, meeting };
      happened.push(
        ...found.changes.map((x) => fromChange(x, meeting)).filter((x) => x !== null),
        ...found.features.map((f) => ({ ...plain, title: f.title, look: f.title, what: "Requirement", move: f.isNew === undefined ? "Updated" : f.isNew ? "Added" : "More detail", note: f.detail, days: 0, quote: f.quote })),
      );
    }
    return meeting;
  });

  /* Finished between meetings. */
  const req = parseStoredRequirements(p.requirements_json);
  const add = adder(happened, READY);
  for (const x of phasesDone(phases, plan, phaseLog, today)) add(x.at, `${x.name} phase`, "Schedule", { due: x.due });
  for (const f of req?.features ?? []) {
    const at = progress.get(f.id);
    if (at?.status === "done") add(at.updated_at, f.title, at.confirmed_by ? `Requirement, confirmed by ${at.confirmed_by}` : "Requirement");
    else if (at?.status === "ready") add(at.updated_at, f.title, READY);
  }
  for (const t of tasks) add(t.done_at, t.title, t.done_by && !t.done_by.endsWith(" team") ? `Client's to-do, by ${t.done_by}` : "Client's to-do", { due: t.due_on });
  for (const t of ours) add(t.done_at, t.title, "Our next step", { due: t.due_on });
  for (const m of mockups) if (m.status === "approved") add(m.answered_at, m.title, "Mockup approved", { look: `Mockup approved: ${m.title}` });
  for (const r of requests) add(r.updated_at, r.title, "Request");
  for (const u of updates) for (const line of lines(u.done ?? "")) add(u.posted_at, line, "Weekly update", { same: alike });

  return {
    base: `/admin/projects/${p.id}`,
    meetings,
    happened: happened.sort((a, b) => b.on.localeCompare(a.on)),
    late: [...lateOnes(tasks, "Client's to-do", today), ...lateOnes(ours, "Our next step", today)].sort(longest),
    updates: weekUpdates(updates),
    phases: phaseInfo(phases, plan, invoices),
  };
}

/* ---------------- For the client ---------------- */

const TRY = "Ready for you to try";

/**
 * The same, as the client sees it. A meeting is in it once its follow-up is posted or its notes are shared, with what the
 * follow-up says and nothing else from the meeting. The rest comes from what's in their portal already: never our own
 * next steps, risks, limits, or anything that hasn't been shared.
 */
export async function clientTimeline(db: D1Database, p: ProjectWithClient, opts: { billing: boolean }): Promise<Timeline> {
  const today = todayIso();
  const base = `/portal/projects/${p.id}`;
  const [view, notes, progress, tasks, updates, library, mocks, log] = await Promise.all([
    clientProjectView(db, p),
    sharedNotes(db, p.id),
    buildProgress(db, p.id),
    listTasks(db, p.id),
    listUpdates(db, p.id, { posted: true }),
    projectLibrary(db, p),
    db
      .prepare("SELECT id, title, status, answered_at, answered_by FROM project_items WHERE project_id = ? AND kind = 'mockup' AND shared_at IS NOT NULL AND answered_at IS NOT NULL")
      .bind(p.id)
      .all<{ id: string; title: string; status: string; answered_at: string; answered_by: string | null }>(),
    db.prepare(PHASE_LOG).bind(p.id).all<PhaseLog[number]>(),
  ]);
  const features = parseStoredRequirements(p.shared_requirements_json)?.features ?? [];
  const phases = isBuilt(p.status) ? view.phases : [];
  const plan = phases.length && p.start_date ? roadmap(phases, p.start_date, today) : null;
  const filesOn = (kind: (typeof library)[number]["on"]["kind"], id: string) => library.filter((f) => f.on.kind === kind && f.on.id === id);
  const featurePage = (f: (typeof features)[number]) => ({ href: `${base}/requirements/${f.id}`, files: filesOn("requirement", f.id) });
  const by = (who: string | null) => (who ? `By ${who}` : "");

  const happened: Happening[] = [];
  const met = notes.filter((n) => n.kind === "meeting" || n.kind === "call");
  const nameOf = (n: Note) => (n.title ?? "").replace(RECAP, "");
  const meetings = met
    // A meeting whose notes and follow-up are both shared is there once.
    .filter((n) => RECAP.test(n.title ?? "") || !met.some((r) => RECAP.test(r.title ?? "") && nameOf(r) === n.title && r.met_on === n.met_on))
    .map((n): TimelineMeeting => {
      const recap = RECAP.test(n.title ?? "");
      const told = recap ? readFollowUp(n.body) : [];
      const meeting: TimelineMeeting = {
        id: n.id,
        title: nameOf(n) || (n.kind === "call" ? "Call" : "Meeting"),
        kind: n.kind,
        on: n.met_on ?? dayOf(n.created_at),
        waiting: false,
        lead: "",
        steps: told.filter((x) => x.group === "theirs").map((x) => ({ title: x.title, side: "client", due_on: null })),
        risks: [],
        text: "",
        shared: true,
      };
      const href = `${base}/requirements?note=${n.id}#note-${n.id}`;
      for (const x of told) {
        if (x.group === "theirs") continue;
        const f = features.find((y) => exactly(y.title, x.title));
        happened.push({ on: meeting.on, group: x.group, title: x.title, look: x.title, what: x.group === "done" && x.move ? TRY : meeting.title, move: x.group === "done" ? "" : x.move, note: x.note, days: /^Now /.test(x.move) ? daysLater(x.note, x.move) : 0, quote: "", meeting, href, ...(f && featurePage(f)), ...(x.group === "changed" && { files: [] }) });
      }
      return meeting;
    });

  const add = adder(happened, TRY);
  for (const x of phasesDone(phases, plan, log.results ?? [], today)) add(x.at, `${x.name} phase`, "Schedule", { href: base, due: x.due });
  for (const f of features) {
    const at = progress.get(f.id);
    if (at?.status === "done") add(at.updated_at, f.title, at.confirmed_by ? `Requirement, confirmed by ${at.confirmed_by}` : "Requirement", featurePage(f));
    else if (at?.status === "ready") add(at.updated_at, f.title, TRY, featurePage(f));
  }
  for (const t of tasks) add(t.done_at, t.title, t.done_by && !t.done_by.endsWith(" team") ? `To-do, by ${t.done_by}` : "To-do", { href: `${base}/todo#task-${t.id}`, due: t.due_on });
  for (const r of view.requests) if (r.status === "done") add(r.updated_at, r.title, "Request", { href: `/portal/requests/${r.id}`, files: filesOn("request", r.id) });
  const mockups = (mocks.results ?? []).map((m) => ({ ...m, page: { href: `${base}/mockups/${m.id}`, files: filesOn("mockup", m.id) } }));
  for (const m of mockups) if (m.status === "approved") add(m.answered_at, m.title, "Mockup approved", m.page);
  for (const u of updates) for (const line of lines(u.done ?? "")) add(u.posted_at, line, "Weekly update", { same: alike, href: `${base}/updates#update-${u.id}` });

  const change = (at: string | null, title: string, move: string, note: string, page: { href: string; files?: StoredFile[] }) => {
    if (at) happened.push({ on: dayOf(at), group: "changed", title, look: title, what: "", move, note, days: 0, quote: "", meeting: null, ...page });
  };
  for (const m of mockups) if (m.status === "changes") change(m.answered_at, m.title, "Changes asked for", by(m.answered_by), m.page);
  if (features.length) change(p.requirements_approved_at, "Requirements", "Approved", by(p.requirements_approved_by), { href: `${base}/requirements` });
  if (opts.billing) for (const q of view.quotes) if (q.status === "accepted") change(q.accepted_at, `Proposal ${q.number}`, "Approved", by(q.accepted_name), { href: `/p/${q.token}` });

  return {
    base,
    meetings: meetings.sort((a, b) => b.on.localeCompare(a.on)),
    happened: happened.sort((a, b) => b.on.localeCompare(a.on)),
    late: lateOnes(tasks, "To-do", today, (id) => `${base}/todo#task-${id}`).sort(longest),
    updates: weekUpdates(updates),
    phases: phaseInfo(phases, plan),
  };
}

/* ---------------- By week, and by phase ---------------- */

const within = (t: Timeline, inside: (day: string) => boolean) => ({
  meetings: t.meetings.filter((x) => inside(x.on)),
  done: t.happened.filter((x) => x.group === "done" && inside(x.on)),
  changed: t.happened.filter((x) => x.group === "changed" && inside(x.on)),
});

/** The phase a day belongs to: -1 before the work, and the last one after it. A later phase hasn't begun while an earlier one is still open. */
export function phaseOn(phases: PhaseInfo[], day: string): number {
  if (!phases[0]?.start || day < phases[0].start) return -1;
  const by = phases.findIndex((x) => day <= x.end!);
  const open = phases.findIndex((x) => x.status !== "done");
  return Math.min(by < 0 ? phases.length - 1 : by, open < 0 ? phases.length - 1 : open);
}

const monday = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** "Dec 14 to 20", or "Dec 28 to Jan 3". */
export const span = (from: string, to: string) => {
  const [a, b] = [shortDate(from), shortDate(to)];
  return a === b ? a : from.slice(0, 7) === to.slice(0, 7) ? `${a.replace(/, \d{4}$/, "")} to ${b.replace(/^[A-Z][a-z]+ /, "")}` : `${a} to ${b}`;
};

/** Every week since the first thing happened, latest first. Quiet weeks in a row are put together. */
export function byWeek(t: Timeline, today: string): Period[] {
  const first = [...t.meetings, ...t.happened, ...t.updates].reduce((min, x) => (x.on < min ? x.on : min), today);
  const this_ = monday(today);
  const out: Period[] = [];
  for (let from = this_; from >= monday(first); from = addDays(from, -7)) {
    const to = addDays(from, 6);
    // Something dated ahead of today goes with this week.
    const inside = (day: string) => day >= from && (day <= to || from === this_);
    const has = { ...within(t, inside), late: from === this_ ? t.late : [], update: t.updates.find((x) => inside(x.on)) ?? null, days: 0 };
    const quiet = has.update || has.meetings.length + has.done.length + has.changed.length + has.late.length ? 0 : 1;
    const last = out.at(-1);
    if (quiet && last?.quiet) {
      last.quiet++;
      last.from = from;
      last.title = `${last.quiet} quiet weeks`;
      continue;
    }
    const at = [...new Set([from, addDays(from, 3), to < today ? to : today].map((day) => phaseOn(t.phases, day)))].filter((i) => i >= 0);
    out.push({ id: `week-${from}`, title: from === this_ ? "This week" : from === addDays(this_, -7) ? "Last week" : span(from, to), from, to, phases: at.map((i) => t.phases[i]!.name), phase: null, ...has, quiet });
  }
  return out;
}

/** Each phase in order, with what came before the work at the top when something did. */
export function byPhase(t: Timeline, today = todayIso()): Period[] {
  if (!t.phases[0]?.start) return [];
  const before = within(t, (day) => phaseOn(t.phases, day) < 0);
  const start = t.phases[0].start;
  const none = { phases: [], quiet: 0, late: [], update: null, days: 0 };
  const now = phaseOn(t.phases, today);
  return [
    ...(before.meetings.length + before.done.length + before.changed.length ? [{ id: "phase-before", title: "Before the work began", from: "", to: addDays(start, -1), phase: null, ...before, ...none }] : []),
    ...t.phases.map((x, i) => ({ id: `phase-${x.id}`, title: x.name, from: x.start!, to: x.end!, phase: x, ...within(t, (day) => phaseOn(t.phases, day) === i), ...none, late: i === now ? t.late : [] })).map((x) => ({
      ...x,
      days: x.phase.status === "done" ? (t.happened.find((d) => d.title === `${x.title} phase`)?.days ?? 0) : x.phase.status === "in_progress" ? Math.max(0, daysFrom(x.to, today)) : 0,
      // Each phase says for itself that it's done, and one that finished late isn't part of the next.
      done: x.done.filter((d) => !t.phases.some((y) => d.title === `${y.name} phase`)),
    })),
  ];
}
