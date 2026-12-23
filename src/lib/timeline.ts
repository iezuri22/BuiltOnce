import { type Change, MOVES, alike, words } from "./compare";
import { type Owner, parseFound } from "./meetings";
import { invoiceTitle, roadmap } from "./portal";
import { buildProgress, listTasks, listTeamTasks, listUpdates } from "./progress";
import { parseStoredRequirements } from "./requirements";
import { getPhases } from "./services";
import type { Invoice, Note, ProjectWithClient } from "./types";
import { addDays, dayOf, lines, shortDate, todayIso } from "./util";

/** What has happened on a project: every meeting, and everything finished, decided or moved, in one or between them. */

export interface Happening {
  on: string;
  group: "done" | "changed";
  title: string;
  /** What the project's details know it as. */
  look: string;
  /** "Client's to-do", "Requirement". */
  what: string;
  /** For a change: "Answered", "New date". */
  move: string;
  /** The answer, the new wording, or why. */
  note: string;
  quote: string;
  meeting: Pick<TimelineMeeting, "id" | "title" | "on"> | null;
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

export interface Timeline {
  /** The project's own page. */
  base: string;
  /** Latest first. */
  meetings: TimelineMeeting[];
  happened: Happening[];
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
  /** Weeks in a row with nothing in them. */
  quiet: number;
}

const READY = "Ready for the client to try";
const WHAT: Record<Change["kind"], string> = { task: "Client's to-do", ours: "Our next step", requirement: "Requirement", phase: "Schedule", question: "Question", risk: "Risk", limit: "Limit" };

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
    quote: x.quote,
    meeting,
  };
}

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
          `SELECT id, kind, title, substr(body, 1, 600) AS body, found_json, applied_at, created_at, met_on FROM notes
           WHERE project_id = ? AND (kind IN ('meeting', 'call') OR found_json IS NOT NULL) AND COALESCE(title, '') NOT LIKE 'Recap: %'
           ORDER BY COALESCE(met_on, substr(created_at, 1, 10)) DESC, created_at DESC LIMIT 200`,
        )
        .bind(p.id),
      db.prepare("SELECT title, status, answered_at FROM project_items WHERE project_id = ? AND kind = 'mockup'").bind(p.id),
      db.prepare("SELECT title, updated_at FROM requests WHERE project_id = ? AND status = 'done'").bind(p.id),
      db.prepare("SELECT message, created_at FROM activity WHERE project_id = ? AND kind = 'phase' ORDER BY id DESC LIMIT 200").bind(p.id),
      db.prepare("SELECT number, phase_id, amount_cents, status, due_date, paid_at, token FROM invoices WHERE project_id = ? AND phase_id IS NOT NULL AND status != 'void'").bind(p.id),
    ]),
  ]);
  const [notes, mockups, requests, phaseLog, invoices] = rest.map((r) => r.results ?? []) as unknown as [
    Note[],
    { title: string; status: string; answered_at: string | null }[],
    { title: string; updated_at: string }[],
    { message: string; created_at: string }[],
    Invoice[],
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
    };
    // Nothing it found has happened until it's been checked and added.
    if (found && added) {
      const plain = { on: meeting.on, group: "changed" as const, meeting };
      happened.push(
        ...found.changes.map((x) => fromChange(x, meeting)).filter((x) => x !== null),
        ...found.features.map((f) => ({ ...plain, title: f.title, look: f.title, what: "Requirement", move: f.isNew === undefined ? "Updated" : f.isNew ? "Added" : "More detail", note: f.detail, quote: f.quote })),
      );
    }
    return meeting;
  });

  /* Finished between meetings. What a meeting finished is there already, under the day it was said. */
  const req = parseStoredRequirements(p.requirements_json);
  const exactly = (a: string, b: string) => words(a) === words(b);
  const add = (at: string | null | undefined, title: string, what: string, { look = title, same = exactly } = {}) => {
    // Ready to try and done are two different days.
    const known = happened.some((x) => x.group === "done" && (what === READY || x.what !== READY) && same(x.title, title));
    if (at && !known) happened.push({ on: dayOf(at), group: "done", title, look, what, move: "", note: "", quote: "", meeting: null });
  };
  for (const [i, x] of phases.entries()) {
    // One with no record of the day goes by its date in the plan.
    const end = plan?.segments[i]?.end;
    if (x.status === "done") add(phaseLog.find((l) => l.message === `Phase “${x.name}” marked done`)?.created_at ?? (end && end > today ? today : end), `${x.name} phase`, "Schedule");
  }
  for (const f of req?.features ?? []) {
    const at = progress.get(f.id);
    if (at?.status === "done") add(at.updated_at, f.title, at.confirmed_by ? `Requirement, confirmed by ${at.confirmed_by}` : "Requirement");
    else if (at?.status === "ready") add(at.updated_at, f.title, READY);
  }
  for (const t of tasks) add(t.done_at, t.title, t.done_by && !t.done_by.endsWith(" team") ? `Client's to-do, by ${t.done_by}` : "Client's to-do");
  for (const t of ours) add(t.done_at, t.title, "Our next step");
  for (const m of mockups) if (m.status === "approved") add(m.answered_at, m.title, "Mockup approved", { look: `Mockup approved: ${m.title}` });
  for (const r of requests) add(r.updated_at, r.title, "Request");
  for (const u of updates) for (const line of lines(u.done ?? "")) add(u.posted_at, line, "Weekly update", { same: alike });

  return {
    base: `/admin/projects/${p.id}`,
    meetings,
    happened: happened.sort((a, b) => b.on.localeCompare(a.on)),
    phases: phases.map((x, i) => ({
      id: x.id,
      name: x.name,
      status: x.status,
      about: x.description ?? "",
      includes: lines(x.deliverables),
      start: plan?.segments[i]?.start ?? null,
      end: plan?.segments[i]?.end ?? null,
      invoice: invoices.find((v) => v.phase_id === x.id) ?? null,
    })),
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
  const first = [...t.meetings, ...t.happened].reduce((min, x) => (x.on < min ? x.on : min), today);
  const this_ = monday(today);
  const out: Period[] = [];
  for (let from = this_; from >= monday(first); from = addDays(from, -7)) {
    const to = addDays(from, 6);
    // Something dated ahead of today goes with this week.
    const has = within(t, (day) => day >= from && (day <= to || from === this_));
    const quiet = has.meetings.length + has.done.length + has.changed.length ? 0 : 1;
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
export function byPhase(t: Timeline): Period[] {
  if (!t.phases[0]?.start) return [];
  const before = within(t, (day) => phaseOn(t.phases, day) < 0);
  const start = t.phases[0].start;
  const none = { phases: [], quiet: 0 };
  return [
    ...(before.meetings.length + before.done.length + before.changed.length ? [{ id: "phase-before", title: "Before the work began", from: "", to: addDays(start, -1), phase: null, ...before, ...none }] : []),
    ...t.phases.map((x, i) => ({ id: `phase-${x.id}`, title: x.name, from: x.start!, to: x.end!, phase: x, ...within(t, (day) => phaseOn(t.phases, day) === i), ...none })).map((x) => ({
      ...x,
      // The card says it's done already.
      done: x.done.filter((d) => d.title !== `${x.title} phase`),
    })),
  ];
}
