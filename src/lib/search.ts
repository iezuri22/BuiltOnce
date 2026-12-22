import { CLIENT_PROJECT_STATUS, invoiceTitle, projectName } from "./portal";
import { parseStoredRequirements } from "./requirements";
import type { ProjectWithClient } from "./types";
import { projectLibrary } from "./workspace";

/** Search across everything a client can see in their portal. */

export const SEARCH_GROUPS = ["Projects", "To do", "Requirements", "Notes", "Mockups", "Product and tutorials", "Updates", "Messages", "Requests", "Files", "Billing"] as const;
export type SearchGroup = (typeof SEARCH_GROUPS)[number];

export interface Found {
  group: SearchGroup;
  title: string;
  /** The words around the match, when it wasn't in the title. */
  excerpt: string | null;
  project: string;
  at: string | null;
  href: string;
}

/** Lines of a list as one line. */
const inline = (text: string | null | undefined) => (text ?? "").split(/\n+/).map((x) => x.trim()).filter(Boolean).join(", ");

/** The part of a text around the first match, on one line. */
export function excerpt(text: string | null | undefined, words: string[], room = 150): string | null {
  const plain = (text ?? "").replace(/[*_#`>]+/g, "").replace(/\s+/g, " ").trim();
  const low = plain.toLowerCase();
  const at = Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return null;
  const from = at < room / 2 ? 0 : low.indexOf(" ", at - room / 3) + 1;
  return `${from > 0 ? "… " : ""}${plain.slice(from, from + room).trim()}${from + room < plain.length ? " …" : ""}`;
}

const MAX_EACH = 12;

/** Everything with all the words in it, in the order of SEARCH_GROUPS, newest first in each. */
export async function searchPortal(db: D1Database, client: { id: string; org: string; billing: boolean }, query: string): Promise<Found[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  /** Rows with all the words, anywhere in these columns. */
  const find = (select: string, columns: string[], newest: string, shown = "1") => {
    const text = columns.map((x) => `COALESCE(${x}, '')`).join(" || ' ' || ");
    // Not LIKE: D1 cuts its patterns off at 50 bytes.
    const match = words.map(() => `AND instr(lower(${text}), ?) > 0`).join(" ");
    return db.prepare(`${select} WHERE p.client_id = ? AND ${shown} ${match} ORDER BY ${newest} DESC LIMIT ${MAX_EACH}`).bind(client.id, ...words);
  };
  const [projects, items, notes, updates, tasks, messages, requests, invoices, quotes] = await db.batch([
    db.prepare("SELECT p.* FROM projects p WHERE p.client_id = ? ORDER BY p.updated_at DESC").bind(client.id),
    find("SELECT x.*, p.name FROM project_items x JOIN projects p ON p.id = x.project_id", ["x.title", "x.body", "x.url"], "x.shared_at", "x.shared_at IS NOT NULL"),
    find("SELECT x.*, p.name FROM notes x JOIN projects p ON p.id = x.project_id", ["x.title", "x.body"], "x.created_at", "x.shared_at IS NOT NULL AND x.kind != 'intake'"),
    find("SELECT x.*, p.name FROM project_updates x JOIN projects p ON p.id = x.project_id", ["x.summary", "x.done", "x.next", "x.body"], "x.posted_at", "x.posted_at IS NOT NULL"),
    find("SELECT x.*, p.name FROM project_tasks x JOIN projects p ON p.id = x.project_id", ["x.title", "x.detail"], "x.created_at"),
    find("SELECT x.*, p.name FROM project_messages x JOIN projects p ON p.id = x.project_id", ["x.body", "x.about", "x.author_name"], "x.id"),
    find(
      "SELECT r.id, r.title, r.updated_at, p.name, x.body FROM requests r JOIN projects p ON p.id = r.project_id JOIN request_messages x ON x.request_id = r.id",
      ["r.title", "x.body", "x.author_name"],
      "r.updated_at",
    ),
    find("SELECT x.*, p.name FROM invoices x JOIN projects p ON p.id = x.project_id", ["x.number", "x.description"], "x.created_at", "x.status IN ('open', 'paid')"),
    find("SELECT x.*, p.name FROM quotes x JOIN projects p ON p.id = x.project_id", ["x.number", "p.name"], "x.created_at", "x.status IN ('sent', 'accepted')"),
  ]);
  const rows = (r: D1Result | undefined) => (r?.results ?? []) as any[];
  const has = (...text: (string | null | undefined)[]) => {
    const all = text.filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => all.includes(w));
  };
  const all = rows(projects) as ProjectWithClient[];
  const named = (name: string) => projectName(name, client.org);
  const page = (id: string) => `/portal/projects/${id}`;
  const files = await Promise.all(all.map((p) => projectLibrary(db, p)));
  const seen = new Set<string>();
  const found: Found[] = [
    ...all.filter((p) => has(named(p.name), p.summary)).map((p): Found => ({ group: "Projects", title: named(p.name), excerpt: p.summary ? excerpt(p.summary, words) : null, project: CLIENT_PROJECT_STATUS[p.status] ?? "", at: p.updated_at, href: page(p.id) })),
    ...rows(tasks).map((x): Found => ({ group: "To do", title: x.title, excerpt: excerpt(x.detail, words), project: named(x.name), at: x.created_at, href: `${page(x.project_id)}/todo#task-${x.id}` })),
    ...all.flatMap((p) =>
      (parseStoredRequirements(p.shared_requirements_json)?.features ?? [])
        .filter((f) => has(f.title, f.detail, f.description, ...f.done))
        .map((f): Found => ({ group: "Requirements", title: f.title, excerpt: excerpt([f.detail, f.description, ...f.done].join(" "), words) ?? f.detail, project: named(p.name), at: null, href: `${page(p.id)}/requirements/${f.id}` })),
    ),
    ...rows(notes).map((x): Found => ({ group: "Notes", title: x.title || "Notes", excerpt: excerpt(x.body, words), project: named(x.name), at: x.created_at, href: `${page(x.project_id)}/requirements?note=${x.id}#note-${x.id}` })),
    ...rows(items).map((x): Found => ({
      group: x.kind === "mockup" ? "Mockups" : "Product and tutorials",
      title: x.title,
      excerpt: excerpt(x.body, words),
      project: named(x.name),
      at: x.shared_at,
      href: `${page(x.project_id)}/${x.kind === "mockup" ? `mockups/${x.id}` : x.kind === "tutorial" ? `tutorials/${x.id}` : "product"}`,
    })),
    ...rows(updates).map((x): Found => ({ group: "Updates", title: x.summary, excerpt: excerpt([inline(x.done), inline(x.next), x.body].filter(Boolean).join(". "), words), project: named(x.name), at: x.posted_at, href: `${page(x.project_id)}/updates#update-${x.id}` })),
    ...rows(messages).map((x): Found => ({
      group: "Messages",
      title: x.about ? `${x.author_name} on ${x.about}` : x.author_name,
      excerpt: excerpt(x.body, words) ?? (x.body ? x.body.slice(0, 150) : "Sent a file"),
      project: named(x.name),
      at: x.created_at,
      href: x.topic ? `${page(x.project_id)}/about?topic=${encodeURIComponent(x.topic)}` : `${page(x.project_id)}/messages#m${x.id}`,
    })),
    // A request can match in several messages: show it once.
    ...rows(requests)
      .filter((x) => !seen.has(x.id) && Boolean(seen.add(x.id)))
      .map((x): Found => ({ group: "Requests", title: x.title, excerpt: excerpt(x.body, words), project: named(x.name), at: x.updated_at, href: `/portal/requests/${x.id}` })),
    ...files.flatMap((list, i) =>
      list
        .filter((f) => has(f.name, f.from))
        .slice(0, MAX_EACH)
        .map((f): Found => ({ group: "Files", title: f.name, excerpt: f.from || null, project: named(all[i]!.name), at: f.created_at, href: `/portal/files/${f.id}` })),
    ),
    ...(client.billing
      ? [
          ...rows(quotes).map((x): Found => ({ group: "Billing", title: `Proposal ${x.number}`, excerpt: null, project: named(x.name), at: x.created_at, href: `/p/${x.token}` })),
          ...rows(invoices).map((x): Found => ({ group: "Billing", title: `Invoice ${x.number}`, excerpt: invoiceTitle({ description: x.description, project_name: x.name }), project: named(x.name), at: x.created_at, href: `/i/${x.token}` })),
        ]
      : []),
  ];
  return found;
}
