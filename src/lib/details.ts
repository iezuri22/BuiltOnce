import { alike, words } from "./compare";
import { BUILD_STATUSES, HEALTH, buildProgress, listTasks, listTeamTasks, listUpdates } from "./progress";
import { parseStoredRequirements } from "./requirements";
import type { ProjectWithClient } from "./types";
import { lines, shortDate } from "./util";
import type { StoredFile } from "./workspace";

/** What's behind each thing a meeting lists by name: its photos and files, what was written about it, and its own page. */

export interface Detail {
  kind: string;
  /** What it is, or what was asked for. */
  about: string;
  /** "Done Dec 17 by Maria Chen". */
  when: string;
  files: StoredFile[];
  /** What the client wrote about it in the portal. */
  replies: { by: string; on: string; body: string; files: StoredFile[] }[];
  link: { href: string; label: string } | null;
}

export interface Details {
  of(title: string): Detail | null;
  /** What still needs an answer, as it is today. */
  questions: string[];
}

type Row<T> = T & Record<string, unknown>;

export async function projectDetails(db: D1Database, p: ProjectWithClient): Promise<Details> {
  const [tasks, ours, progress, updates, rest] = await Promise.all([
    listTasks(db, p.id),
    listTeamTasks(db, p.id),
    buildProgress(db, p.id),
    listUpdates(db, p.id, { posted: true }),
    db.batch([
      db
        .prepare("SELECT f.*, m.request_id AS on_request FROM files f LEFT JOIN request_messages m ON m.id = f.request_message_id WHERE f.project_id = ? ORDER BY f.created_at, f.position")
        .bind(p.id),
      db
        .prepare(
          "SELECT id, author_name, topic, about, body, created_at FROM project_messages WHERE project_id = ? AND author = 'client' AND (topic = 'question' OR topic GLOB 'req:*' OR topic GLOB 'item:*') ORDER BY id DESC LIMIT 300",
        )
        .bind(p.id),
      db.prepare("SELECT id, title, body, status, answered_by, answered_at FROM project_items WHERE project_id = ? AND kind = 'mockup'").bind(p.id),
      db
        .prepare(
          "SELECT r.id, r.title, r.status, r.updated_at, (SELECT m.body FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at LIMIT 1) AS body FROM requests r WHERE r.project_id = ? ORDER BY r.updated_at DESC LIMIT 100",
        )
        .bind(p.id),
    ]),
  ]);
  const [files, messages, mockups, requests] = rest.map((r) => r.results ?? []) as [
    Row<StoredFile & { on_request: string | null }>[],
    Row<{ id: number; author_name: string; topic: string; about: string | null; body: string; created_at: string }>[],
    Row<{ id: string; title: string; body: string | null; status: string; answered_by: string | null; answered_at: string | null }>[],
    Row<{ id: string; title: string; status: string; updated_at: string; body: string | null }>[],
  ];
  const req = parseStoredRequirements(p.requirements_json);
  const base = `/admin/projects/${p.id}`;
  const replies = (on: (m: (typeof messages)[number]) => boolean) =>
    messages.filter(on).map((m) => ({ by: m.author_name, on: shortDate(m.created_at), body: m.body, files: files.filter((f) => f.message_id === m.id) })).reverse();

  const all = new Map<string, Detail>();
  // The first of two with the same name is the one that's kept.
  const add = (title: string, d: Omit<Detail, "files" | "replies"> & Partial<Detail>) => {
    if (!all.has(words(title))) all.set(words(title), { files: [], replies: [], ...d });
  };
  for (const f of req?.features ?? []) {
    const at = progress.get(f.id);
    add(f.title, {
      kind: "Requirement",
      about: f.detail,
      when: at ? `${BUILD_STATUSES[at.status]} ${shortDate(at.updated_at)}` : "",
      files: files.filter((x) => f.files.includes(x.id)),
      replies: replies((m) => m.topic === `req:${f.id}`),
      link: { href: `${base}/requirement/${f.id}`, label: "Open the requirement" },
    });
  }
  for (const t of tasks)
    add(t.title, {
      kind: "Client's to-do",
      about: t.detail ?? "",
      when: t.done_at ? `Done ${shortDate(t.done_at)}${t.done_by ? ` by ${t.done_by}` : ""}` : t.due_on ? `Due ${shortDate(t.due_on)}` : "",
      link: { href: `${base}?tab=tasks`, label: "Open tasks" },
    });
  for (const t of ours)
    add(t.title, {
      kind: "Our next step",
      about: t.detail ?? "",
      when: t.done_at ? `Done ${shortDate(t.done_at)}` : t.due_on ? `Due ${shortDate(t.due_on)}` : "",
      link: { href: `${base}?tab=tasks`, label: "Open tasks" },
    });
  for (const m of mockups) {
    const mine = files.filter((f) => f.item_id === m.id);
    const shown = Math.max(1, ...mine.map((f) => f.version));
    const d = {
      kind: "Mockup",
      about: m.body ?? "",
      when: m.answered_at ? `${m.status === "approved" ? "Approved" : "Changes asked for"} ${shortDate(m.answered_at)}${m.answered_by ? ` by ${m.answered_by}` : ""}` : "",
      files: mine.filter((f) => f.version === shown),
      replies: replies((x) => x.topic === `item:${m.id}`),
      link: { href: `${base}/mockup/${m.id}`, label: "Open the mockup" },
    };
    add(`Mockup approved: ${m.title}`, d);
    add(`Changes asked for: ${m.title}`, d);
  }
  for (const r of requests) {
    const d = {
      kind: "Request",
      about: r.body ?? "",
      when: r.status === "done" ? `Done ${shortDate(r.updated_at)}` : "",
      files: files.filter((f) => f.on_request === r.id),
      link: { href: `/admin/requests/${r.id}`, label: "Open the request" },
    };
    add(r.title, d);
    add(`Urgent request: ${r.title}`, d);
  }
  for (const u of updates) {
    const d = { kind: "Weekly update", about: u.summary, when: `Posted ${shortDate(u.posted_at)}`, files: u.files, link: { href: `${base}?tab=updates`, label: "Open updates" } };
    for (const line of lines(u.done ?? "")) add(line, d);
    add(`${HEALTH[u.health]}: ${u.summary}`, { ...d, about: u.body ?? "" });
  }
  for (const q of new Set(messages.flatMap((m) => (m.topic === "question" && m.about ? [m.about] : []))))
    add(q, { kind: "Open question", about: "", when: "", replies: replies((m) => m.topic === "question" && m.about === q), link: { href: `${base}?tab=requirements`, label: "Open requirements" } });

  return {
    of: (title) => all.get(words(title)) ?? all.get(words(title.slice(0, 200))) ?? [...all].find(([key]) => alike(key, title))?.[1] ?? null,
    questions: req?.questions ?? [],
  };
}
