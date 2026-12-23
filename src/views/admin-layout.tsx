import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { projectName } from "../lib/portal";
import { type Activity, PROJECT_STATUSES } from "../lib/types";
import { formatMoney, shortDate } from "../lib/util";
import { FONT_URL } from "./site";
import { Icon, type IconName, initials } from "./portal-ui";

/* ---------------- The menu ---------------- */

/** What the menu counts, and the projects it lists. Loaded once for each page in admin. */
export interface AdminNav {
  /** Requests and conversations waiting for a reply. */
  inbox: number;
  /** New inquiries. */
  fresh: number;
  /** Tasks past their date, ours and clients'. */
  late: number;
  /** Invoices past their date. */
  overdue: number;
  projects: { id: string; name: string; status: string; client: string; late: number }[];
}

export async function loadAdminNav(db: D1Database, today: string): Promise<AdminNav> {
  const [counts, projects] = await db.batch<Record<string, string | number>>([
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM requests r WHERE r.status IN ('open', 'in_progress')
              AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client')
           + (SELECT COUNT(*) FROM projects p WHERE EXISTS (SELECT 1 FROM project_messages x WHERE x.project_id = p.id AND x.author = 'client' AND x.id > p.team_seen_message)) AS inbox,
           (SELECT COUNT(*) FROM projects WHERE status = 'inquiry') AS fresh,
           (SELECT COUNT(*) FROM (SELECT project_id, due_on, done_at FROM team_tasks UNION ALL SELECT project_id, due_on, done_at FROM project_tasks) t
              JOIN projects p ON p.id = t.project_id WHERE p.status != 'lost' AND t.done_at IS NULL AND t.due_on < ?1) AS late,
           (SELECT COUNT(*) FROM invoices WHERE status = 'open' AND due_date < ?1) AS overdue`,
      )
      .bind(today),
    db
      .prepare(
        `SELECT p.id, p.name, p.status, COALESCE(NULLIF(c.company, ''), c.name) AS client,
           (SELECT COUNT(*) FROM team_tasks t WHERE t.project_id = p.id AND t.done_at IS NULL AND t.due_on < ?1)
           + (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.done_at IS NULL AND t.due_on < ?1) AS late
         FROM projects p JOIN clients c ON c.id = p.client_id
         WHERE p.status NOT IN ('lost', 'complete') ORDER BY p.status = 'active' DESC, p.updated_at DESC LIMIT 8`,
      )
      .bind(today),
  ]);
  const n = counts!.results?.[0] ?? {};
  return { inbox: Number(n.inbox ?? 0), fresh: Number(n.fresh ?? 0), late: Number(n.late ?? 0), overdue: Number(n.overdue ?? 0), projects: (projects!.results ?? []) as unknown as AdminNav["projects"] };
}

type NavItem = [href: string, label: string, icon: IconName, count?: (n: AdminNav) => number];
const NAV: NavItem[] = [
  ["/admin", "Dashboard", "overview"],
  ["/admin/tasks", "Tasks", "todo", (n) => n.late],
  ["/admin/requests", "Inbox", "messages", (n) => n.inbox],
  ["/admin/projects", "Projects", "projects", (n) => n.fresh],
  ["/admin/clients", "Clients", "team"],
  ["/admin/billing", "Billing", "billing", (n) => n.overdue],
  ["/admin/marketing", "Marketing", "megaphone"],
  ["/admin/settings", "Settings", "settings"],
];

/** The same head for every page in admin, signed in or not. */
export function AdminHead({ title }: { title: string }) {
  return (
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex" />
      <meta name="color-scheme" content="light" />
      <meta name="theme-color" content="#0a1633" />
      <title>{title}</title>
      <link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
      <link rel="stylesheet" href={FONT_URL} />
      <link rel="stylesheet" href="/css/admin.css" />
      <link rel="stylesheet" href="/css/files.css" />
      <script src="/js/files.js" defer />
      <script src="/js/admin.js" defer />
    </head>
  );
}

export function AdminLayout({
  c,
  title,
  heading,
  sub,
  crumbs,
  actions,
  children,
}: {
  c: Context<AppEnv>;
  title: string;
  /** What stands in for the plain title at the top: a mark beside it, or a status after it. */
  heading?: any;
  sub?: any;
  crumbs?: [href: string, label: string];
  actions?: any;
  children: any;
}) {
  const path = new URL(c.req.url).pathname;
  const msg = c.req.query("msg");
  const err = c.req.query("err");
  const s = c.get("settings");
  const nav = c.get("adminNav") ?? { inbox: 0, fresh: 0, late: 0, overdue: 0, projects: [] };
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <AdminHead title={`${title} · ${s.business_name} admin`} />
        <body>
          <div class="shell">
            <aside class="sidebar">
              <a class="brand" href="/admin">
                <span class="brand-mark" aria-hidden="true">
                  B
                </span>
                Built Once
              </a>
              <nav aria-label="Admin">
                {NAV.map(([href, label, icon, count]) => {
                  const active = href === "/admin" ? path === "/admin" || path === "/admin/" : path.startsWith(href) || (href === "/admin/projects" && path.startsWith("/admin/meetings"));
                  const n = count?.(nav) ?? 0;
                  return (
                    <a href={href} class={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                      <Icon name={icon} />
                      <span>{label}</span>
                      {n > 0 && <b class="nav-count">{n}</b>}
                    </a>
                  );
                })}
              </nav>
              {nav.projects.length > 0 && (
                <div class="side-list">
                  <p>Open projects</p>
                  {nav.projects.map((p) => {
                    const here = path.startsWith(`/admin/projects/${p.id}`);
                    return (
                      <a href={`/admin/projects/${p.id}`} class={here ? "active" : ""} aria-current={here ? "true" : undefined}>
                        <i class={`dot s-${p.status}`} />
                        <span>
                          {projectName(p.name, p.client)}
                          <small>{p.client}</small>
                        </span>
                        {p.late > 0 && <b class="side-late">{p.late} late</b>}
                      </a>
                    );
                  })}
                </div>
              )}
              <div class="sidebar-foot">
                <span class="side-me">
                  <span class="mark" aria-hidden="true">
                    {initials(s.owner_name)}
                  </span>
                  <span>
                    {s.owner_name}
                    <a href="/" target="_blank" rel="noopener">
                      View site
                    </a>
                  </span>
                </span>
                <form method="post" action="/admin/logout">
                  <button type="submit" class="linklike">
                    Sign out
                  </button>
                </form>
              </div>
            </aside>
            <main class="content">
              <header class="page-top">
                <div class="page-title">
                  {crumbs && (
                    <a class="crumbs" href={crumbs[0]}>
                      <Icon name="back" />
                      {crumbs[1]}
                    </a>
                  )}
                  {heading ?? <h1>{title}</h1>}
                  {sub && <div class="page-sub">{sub}</div>}
                </div>
                {actions && <div class="page-actions">{actions}</div>}
              </header>
              {msg && (
                <p class="flash flash-ok" role="status">
                  {msg}
                </p>
              )}
              {err && (
                <p class="flash flash-err" role="alert">
                  {err}
                </p>
              )}
              {children}
            </main>
          </div>
        </body>
      </html>
    </>
  );
}

/* ---------------- Shared parts ---------------- */

export type Tone = "plum" | "violet" | "blue" | "teal" | "green" | "navy" | "red" | "grey";
const MARKS: Tone[] = ["teal", "violet", "navy", "plum", "blue", "green"];

/** Always the same colour for the same name. */
export const toneOf = (name: string): Tone => MARKS[[...name].reduce((sum, ch) => (sum * 31 + ch.codePointAt(0)!) >>> 0, 7) % MARKS.length]!;

export function Mark({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span class={`mark t-${toneOf(name)}${small ? " mark-small" : ""}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Tile({ icon, tone }: { icon: IconName; tone: Tone }) {
  return (
    <span class={`tile t-${tone}`} aria-hidden="true">
      <Icon name={icon} />
    </span>
  );
}

export interface StatItem {
  label: string;
  value: string;
  sub?: any;
  href?: string;
  icon: IconName;
  tone: Tone;
}

/** The page's figures, in one row. The first is the one that matters most. */
export function Stats({ items }: { items: StatItem[] }) {
  return (
    <section class="stats">
      {items.map((x, i) => {
        const body = (
          <>
            <Tile icon={x.icon} tone={x.tone} />
            <span class="stat-label">{x.label}</span>
            <span class="stat-value">{x.value}</span>
            {x.sub && <span class="stat-sub">{x.sub}</span>}
          </>
        );
        const cls = i ? "stat" : "stat stat-lead";
        return x.href ? (
          <a class={cls} href={x.href}>
            {body}
          </a>
        ) : (
          <div class={cls}>{body}</div>
        );
      })}
    </section>
  );
}

/** A heading with how many, and what sits under it. */
export function Section({ id, title, count, note, actions, tone, children }: { id?: string; title: string; count?: number; note?: any; actions?: any; tone?: Tone; children: any }) {
  return (
    <section class={`sect${tone ? ` t-${tone}` : ""}`} id={id}>
      <header class="sect-head">
        <h2>{title}</h2>
        {count !== undefined && <span class="count">{count}</span>}
        {note && <span class="sect-note">{note}</span>}
        {actions && <div class="sect-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

/** A list to edit. admin.js gives each item its own line, with a way to add and remove one; without it, it's a line to each in one box. */
export function LinesField({ name, label, items, add, rows, hint, opt, placeholder, max = 5000 }: { name: string; label?: string; items: string[]; add: string; rows?: number; hint?: string; opt?: boolean; placeholder?: string; max?: number }) {
  return (
    <label>
      {label} {opt && <span class="opt">optional</span>} <span class="opt one-per">one per line</span>
      {hint && <span class="hint">{hint}</span>}
      <textarea name={name} rows={rows ?? items.length + 2} maxlength={max} placeholder={placeholder} aria-label={label ? undefined : add.replace(/^Add (an? )?/, "")} data-lines={add}>
        {items.join("\n")}
      </textarea>
    </label>
  );
}

/** Opens over the page from the right, and stays out of the way until it's asked for. */
export function Panel({ id, title, sub, wide = false, children }: { id: string; title: string; sub?: any; wide?: boolean; children: any }) {
  return (
    <aside class={wide ? "panel panel-wide" : "panel"} id={id} popover="auto" aria-label={title}>
      <header class="panel-head">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        <button type="button" class="icon-btn" popovertarget={id} popovertargetaction="hide" aria-label="Close">
          <Icon name="close" />
        </button>
      </header>
      <div class="panel-body">{children}</div>
    </aside>
  );
}

const DID: Record<string, [IconName, Tone]> = {
  inquiry: ["flag", "plum"],
  project: ["projects", "navy"],
  quote: ["proposal", "blue"],
  payment: ["invoice", "green"],
  invoice: ["invoice", "green"],
  billing: ["invoice", "green"],
  maintenance: ["care", "navy"],
  phase: ["calendar", "teal"],
  task: ["todo", "teal"],
  update: ["update", "blue"],
  message: ["messages", "violet"],
  request: ["requests", "violet"],
  requirements: ["requests", "violet"],
  mockup: ["mockup", "plum"],
  file: ["file", "grey"],
  note: ["proposal", "grey"],
  client: ["team", "plum"],
  portal: ["account", "plum"],
  plan: ["calendar", "blue"],
};

/** What happened, newest first. */
export function ActivityList({ items, link = false }: { items: Activity[]; link?: boolean }) {
  if (!items.length) return <Empty>Nothing yet.</Empty>;
  return (
    <ol class="sheet activity">
      {items.map((a) => {
        const [icon, tone] = DID[a.kind] ?? ["next", "grey"];
        return (
          <li>
            <Tile icon={icon} tone={tone} />
            {link && a.project_id ? <a href={`/admin/projects/${a.project_id}`}>{a.message}</a> : <span>{a.message}</span>}
            <time datetime={a.created_at}>{shortDate(a.created_at)}</time>
          </li>
        );
      })}
    </ol>
  );
}

/** Steps as a row of blocks: what's done, what's under way and what's left. */
export function Steps({ states, label }: { states: string[]; label: string }) {
  return (
    <span class="steps" role="img" aria-label={label}>
      {states.map((x) => (
        <i class={x === "done" ? "is-done" : x === "in_progress" ? "is-now" : ""} />
      ))}
    </span>
  );
}

export function Badge({ status, label }: { status: string; label?: string }) {
  const text =
    label ??
    (PROJECT_STATUSES as Record<string, string>)[status] ??
    {
      draft: "Draft",
      open: "Open",
      paid: "Paid",
      void: "Void",
      sent: "Sent",
      accepted: "Accepted",
      declined: "Declined",
      pending: "Offered",
      past_due: "Past due",
      paused: "Paused",
      canceled: "Canceled",
      planned: "Planned",
      in_progress: "In progress",
      done: "Done",
      published: "Published",
      to_contact: "To contact",
      contacted: "Contacted",
      replied: "Replied",
      call_booked: "Call booked",
      won: "Won",
      not_now: "Not now",
      needs: "Needs reply",
    }[status] ??
    status;
  return <span class={`badge b-${status}`}>{text}</span>;
}

export function Tabs({ base, current, tabs }: { base: string; current: string; tabs: [string, string, (number | string)?][] }) {
  return (
    <nav class="tabs" aria-label="Sections">
      {tabs.map(([key, label, count]) => (
        <a href={`${base}?tab=${key}`} class={current === key ? "active" : ""} aria-current={current === key ? "page" : undefined}>
          {label}
          {count ? <span class={typeof count === "string" ? "count is-new" : "count"}>{count}</span> : null}
        </a>
      ))}
    </nav>
  );
}

export function Money({ cents }: { cents: number | null | undefined }) {
  return <span class="num">{formatMoney(cents)}</span>;
}

export function Empty({ children }: { children: any }) {
  return <div class="empty">{children}</div>;
}

export function CopyField({ value, label }: { value: string; label?: string }) {
  return (
    <div class="copy-field">
      <input readonly value={value} aria-label={label ?? "Link"} />
      <button type="button" class="btn btn-small" data-copy={value}>
        Copy
      </button>
    </div>
  );
}

/** Redirect helper with a flash message. */
export function back(c: Context<AppEnv>, url: string, message?: string, error?: string) {
  const u = new URL(url, "http://x");
  if (message) u.searchParams.set("msg", message);
  if (error) u.searchParams.set("err", error);
  return c.redirect(u.pathname + u.search + u.hash, 303);
}
