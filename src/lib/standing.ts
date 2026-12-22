import { type Earlier, type Item, type ProjectState, type Standing, alike } from "./compare";
import { parseFound } from "./meetings";
import { roadmap } from "./portal";
import { HEALTH, type ProjectTask, type TeamTask, buildProgress, listTasks, listTeamTasks, listUpdates } from "./progress";
import { parseStoredRequirements } from "./requirements";
import { getPhases } from "./services";
import type { Note, ProjectWithClient } from "./types";
import { lines, todayIso } from "./util";

/** How much of what was said before is read again. The latest meetings come first. */
export const EARLIER_CHARS = 240_000;

/** Where a project stands, for reading a new meeting against. `note` is that meeting, which is left out of it. */
export async function projectState(db: D1Database, p: ProjectWithClient, note: Pick<Note, "id" | "met_on" | "created_at">): Promise<ProjectState> {
  const met = note.met_on ?? note.created_at.slice(0, 10);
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
          // A shared recap repeats the meeting it came from.
          "SELECT id, kind, title, substr(body, 1, ?1) AS body, found_json, COALESCE(met_on, substr(created_at, 1, 10)) AS day FROM notes WHERE project_id = ?2 AND id != ?3 AND COALESCE(title, '') NOT LIKE 'Recap: %' ORDER BY day DESC, created_at DESC LIMIT 20",
        )
        .bind(EARLIER_CHARS, p.id, note.id),
      db.prepare("SELECT title, status, answered_at FROM project_items WHERE project_id = ? AND kind = 'mockup'").bind(p.id),
      db.prepare("SELECT title, status, urgency, updated_at FROM requests WHERE project_id = ? ORDER BY updated_at DESC LIMIT 100").bind(p.id),
      db.prepare("SELECT message, created_at FROM activity WHERE project_id = ? AND kind = 'phase' ORDER BY id DESC LIMIT 60").bind(p.id),
    ]),
  ]);
  const [notes, mockups, requests, phaseLog] = rest.map((r) => (r.results ?? []) as Record<string, string | null>[]) as [
    { id: string; kind: string; title: string | null; body: string; found_json: string | null; day: string }[],
    { title: string; status: string; answered_at: string | null }[],
    { title: string; status: string; urgency: string; updated_at: string }[],
    { message: string; created_at: string }[],
  ];

  let room = EARLIER_CHARS;
  const earlier = notes.map((n): Earlier => {
    const found = parseFound(n.found_json);
    const text = n.body.slice(0, room);
    room -= text.length;
    return { id: n.id, title: n.title || (n.kind === "intake" ? "Project request" : "Meeting"), on: n.day, text, recap: found?.recap ?? "", left: found?.left ?? [] };
  });
  const last = notes.find((n) => n.day <= met && (n.kind === "meeting" || n.kind === "call"));
  const since = last ? { on: last.day, title: last.title || "Meeting" } : null;

  const req = parseStoredRequirements(p.requirements_json);
  const late = (t: ProjectTask | TeamTask) => !t.done_at && t.due_on;

  /* Finished, latest first. */
  const finished: { at: string; text: string }[] = [
    ...phases
      .filter((x) => x.status === "done")
      .map((x) => ({ at: phaseLog.find((l) => l.message === `Phase “${x.name}” marked done`)?.created_at ?? "", text: `${x.name} phase` })),
    ...(req?.features ?? []).flatMap((f) => (progress.get(f.id)?.status === "done" ? [{ at: progress.get(f.id)!.updated_at, text: f.title }] : [])),
    ...mockups.filter((m) => m.status === "approved").map((m) => ({ at: m.answered_at ?? "", text: `Mockup approved: ${m.title}` })),
    ...[...tasks, ...ours].filter((t) => t.done_at).map((t) => ({ at: t.done_at!, text: t.title })),
    ...requests.filter((r) => r.status === "done").map((r) => ({ at: r.updated_at, text: r.title })),
    ...updates.flatMap((u) => lines(u.done ?? "").map((text) => ({ at: u.posted_at!, text }))),
  ]
    .filter((d) => !since || d.at.slice(0, 10) >= since.on)
    .sort((a, b) => b.at.localeCompare(a.at));

  /* The schedule, once there's a start date. */
  const plan = phases.length && p.start_date ? roadmap(phases, p.start_date, today) : null;
  const at = plan ? plan.segments.findIndex((s) => s.state !== "done") : -1;
  const due = plan?.segments[at];
  const schedule: Standing["schedule"] = plan && {
    phases: plan.segments.map((s) => ({ name: s.phase.name, status: s.phase.status, start: s.start, end: s.end })),
    at,
    late: due && due.end < today ? Math.round((Date.parse(today) - Date.parse(due.end)) / 86_400_000) : 0,
    end: plan.end,
  };

  const health = updates[0] && updates[0].health !== "on_track" ? [`${HEALTH[updates[0].health]}: ${updates[0].summary}`] : [];
  const standing: Standing = {
    on: today,
    since,
    done: finished.reduce<string[]>((all, d) => (all.some((x) => alike(x, d.text)) ? all : [...all, d.text]), []).slice(0, 30),
    schedule,
    risks: [
      ...health,
      ...requests.filter((r) => r.urgency === "urgent" && (r.status === "open" || r.status === "in_progress")).map((r) => `Urgent request: ${r.title}`),
      ...mockups.filter((m) => m.status === "changes").map((m) => `Changes asked for: ${m.title}`),
      ...(req?.risks ?? []),
    ].slice(0, 20),
    open: [...tasks.map((t) => ({ t, who: "client" as const })), ...ours.map((t) => ({ t, who: "team" as const }))]
      .filter(({ t }) => !t.done_at)
      .sort((a, b) => (late(a.t) || "9").localeCompare(late(b.t) || "9"))
      .map(({ t, who }) => ({ who, title: t.title, due_on: t.due_on }))
      .slice(0, 60),
    questions: req?.questions.length ?? 0,
  };

  const said = (kind: "question" | "risk" | "limit", of: string[] = []) => of.map((x): Item => ({ kind, id: x, title: x, status: "", due_on: null }));
  const items: Item[] = [
    ...tasks.map((t): Item => ({ kind: "task", id: t.id, title: t.title, status: t.done_at ? "done" : "", due_on: t.due_on })),
    ...ours.map((t): Item => ({ kind: "ours", id: t.id, title: t.title, status: t.done_at ? "done" : "", due_on: t.due_on })),
    ...(req?.features ?? []).map((f): Item => ({ kind: "requirement", id: f.id, title: f.title, status: (progress.get(f.id)?.status ?? "planned").replace("planned", ""), due_on: null })),
    ...phases.map((x, i): Item => ({ kind: "phase", id: x.id, title: x.name, status: x.status === "planned" ? "" : x.status, due_on: plan?.segments[i]?.end ?? null })),
    ...said("question", req?.questions),
    ...said("risk", req?.risks),
    ...said("limit", req?.constraints),
  ];
  return { standing, items, earlier };
}
