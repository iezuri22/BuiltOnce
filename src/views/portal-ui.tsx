import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { type PortalUser, clientLabel, seesBilling } from "../lib/accounts";
import { type ActivityItem, CLIENT_PROJECT_STATUS, type RoadSegment, portalNav, projectName } from "../lib/portal";
import type { Phase } from "../lib/types";
import { addDays, dayOf, formatDate, formatMoment, shortDate } from "../lib/util";
import { Head } from "./site";

export { shortDate };

/** The parts the client portal and the pages clients open from a link (proposals, invoices, care plans, billing) share. */

export const PORTAL_CSS = "/css/portal.css";

const ICONS = {
  overview: "M4 13h7V4H4zM13 20h7v-9h-7zM4 20h7v-4H4zM13 8h7V4h-7z",
  projects: "M3.5 6.5h6l2 2.5h9v10h-17z",
  requests: "M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17",
  messages: "M4 5h16v11H9.5L5 20v-4H4zM8.5 9h7M8.5 12h4.5",
  mockup: "M3.5 4.5h17v15h-17zM3.5 15.5l5-5 4.5 4.5 2.5-2.5 5 5M15 8.8h.01",
  link: "M13.5 4.5h6v6M19.5 4.5l-8.5 8.5M17 14v5.5H4.5V7H10",
  tutorial: "M3.5 5h17v14h-17zM10.3 9v6l5-3z",
  file: "M6 3.5h8l4 4v13H6zM14 3.5v4h4",
  billing: "M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8zM9 8h6M9 12h6",
  team: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.1 1.9 6.5 5.5M16 4.4a3.4 3.4 0 0 1 0 6.3M18 14.9c2 .7 3.2 2.4 3.5 5.1",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.6-3.7 3.4-5.5 7.5-5.5s6.9 1.8 7.5 5.5",
  proposal: "M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6",
  invoice: "M3.5 6h17v12h-17zM3.5 10h17M7 14.5h3",
  care: "M20 11a8 8 0 0 0-14.4-4L4 9M4 4.5v4.5h4.5M4 13a8 8 0 0 0 14.4 4L20 15M20 19.5v-4.5h-4.5",
  reply: "M10 8V4.5L3.5 11l6.5 6.5V14c5 0 8 1.5 10.5 5-.5-6-4-10.5-10.5-11z",
  search: "M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6zM15.7 15.7L20.5 20.5",
  update: "M4 19.5h16M6.5 15.5v-4M11 15.5v-8M15.5 15.5v-6M20 15.5V5",
  todo: "M4.5 4.5h15v15h-15zM8.5 12.2l2.6 2.6 4.6-5.2",
  build: "M12 3.5l8 4.5v8l-8 4.5L4 16V8zM4.2 8.1L12 12.5l7.8-4.4M12 12.5v8",
  upload: "M12 16V4.5M7 9l5-4.8L17 9M4.5 15.5v4h15v-4",
  attach: "M20 11.4l-8.3 8.3a5.2 5.2 0 0 1-7.4-7.4L12.9 3.7a3.5 3.5 0 0 1 4.9 4.9l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7",
  megaphone: "M4 10v4.5h3.5L16 19V5.5L7.5 10zM19 9.5a4 4 0 0 1 0 5.5M8.5 14.8l1.2 4.7",
  settings: "M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9M15 9.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM9 18.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z",
  calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8",
  flag: "M5.5 20.5v-16M5.5 5h12l-2.5 4 2.5 4h-12",
  question: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM9.6 9.6c.2-1.5 1.2-2.3 2.5-2.3 1.4 0 2.4.9 2.4 2.1 0 1.8-2.4 1.9-2.4 3.7M12 16.3h.01",
  alert: "M12 4l8.5 15.5h-17zM12 10v4.5M12 17h.01",
  next: "M9 5.5l6.5 6.5L9 18.5",
  back: "M15 5.5L8.5 12l6.5 6.5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  print: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z",
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** A moment. The server writes it in the business's time; portal.js turns it into the reader's own time. */
export function When({ at }: { at: string }) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return <>—</>;
  return (
    <time datetime={d.toISOString()} data-local>
      {formatMoment(at, { timeZoneName: "short" })}
    </time>
  );
}

export type Tone = "action" | "live" | "done" | "info" | "quiet" | "late";

export function Pill({ tone, children }: { tone: Tone; children: any }) {
  return <span class={`pill pill-${tone}`}>{children}</span>;
}

/** A project's status in the client's words. */
export const ProjectPill = ({ status }: { status: string }) => <Pill tone={projectTone(status)}>{CLIENT_PROJECT_STATUS[status] ?? status}</Pill>;

function projectTone(status: string): Tone {
  if (status === "active" || status === "maintenance") return "live";
  if (status === "complete") return "done";
  if (status === "proposal") return "action";
  return status === "lost" ? "quiet" : "info";
}

export function Avatar({ name, team = false }: { name: string; team?: boolean }) {
  return (
    <span class={team ? "avatar avatar-team" : "avatar"} aria-hidden="true">
      {team ? "B" : initials(name)}
    </span>
  );
}

export function ErrorAlert({ error }: { error?: any }) {
  return error ? (
    <p class="alert alert-error" role="alert">
      {error}
    </p>
  ) : null;
}

export function PortalLogo({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} class="logo" aria-label={label}>
      <span class="logo-mark" aria-hidden="true">
        B
      </span>
      Built Once
    </a>
  );
}

/* ---------------- The signed-in shell ---------------- */

const NAV: [href: string, label: string, icon: IconName][] = [
  ["/portal", "Overview", "overview"],
  ["/portal/projects", "Projects", "projects"],
  ["/portal/messages", "Messages", "messages"],
  ["/portal/requests", "Requests", "requests"],
  ["/portal/billing", "Billing", "billing"],
  ["/portal/team", "Team", "team"],
];

/** Every signed-in page: a menu with what's waiting, then the page. On a phone the menu becomes a bar at the bottom. */
export async function AppLayout({ c, title, ok, children }: { c: Context<AppEnv>; title: string; ok?: string; children: any }) {
  const s = c.get("settings");
  const u = c.get("clientUser") as PortalUser;
  const org = clientLabel(u);
  const path = new URL(c.req.url).pathname.replace(/\/$/, "") || "/";
  const nav = await portalNav(c.env.DB, u);
  const counts: Record<string, [number, string]> = {
    "/portal/projects": [nav.todo, "waiting on you"],
    "/portal/messages": [nav.messages, nav.messages === 1 ? "new message" : "new messages"],
    "/portal/requests": [nav.replies, nav.replies === 1 ? "reply waiting" : "replies waiting"],
    "/portal/billing": [nav.due, "to pay or approve"],
  };
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head meta={{ title, description: `${s.business_name} client portal`, path, siteUrl: c.env.SITE_URL, settings: s, noindex: true, css: [PORTAL_CSS, "/css/files.css"] }} />
        <body class="app">
          <a class="skip" href="#main">
            Skip to content
          </a>
          <header class="side">
            <div class="side-brand">
              <PortalLogo href="/portal" label="Client portal home" />
            </div>
            <p class="side-org">
              <span>Client portal</span>
              <strong>{org}</strong>
            </p>
            <form action="/portal/search" class="side-search" role="search">
              <label>
                <span class="sr-only">Search</span>
                <Icon name="search" />
                <input type="search" name="q" placeholder="Search" maxlength={100} value={path === "/portal/search" ? (c.req.query("q") ?? "") : ""} />
              </label>
            </form>
            <nav class="side-nav" aria-label="Portal">
              {NAV.filter(([href]) => href !== "/portal/billing" || seesBilling(u)).map(([href, label, icon]) => {
                const active = href === "/portal" ? path === href : path.startsWith(href);
                const [n, what] = counts[href] ?? [0, ""];
                return (
                  <a href={href} aria-current={active ? "page" : undefined}>
                    <Icon name={icon} />
                    <span>{label}</span>
                    {n > 0 && (
                      <b class="side-count" aria-label={`${n} ${what}`}>
                        {n}
                      </b>
                    )}
                  </a>
                );
              })}
            </nav>
            {nav.projects.length > 0 && (
              <nav class="side-projects" aria-label="Projects">
                <p>Projects</p>
                {nav.projects.slice(0, 6).map((p) => (
                  <a href={`/portal/projects/${p.id}`} aria-current={`${path}/`.startsWith(`/portal/projects/${p.id}/`) ? "page" : undefined}>
                    <i class={`dot dot-${p.status}`} aria-hidden="true" />
                    <span>{projectName(p.name, org)}</span>
                  </a>
                ))}
              </nav>
            )}
            <div class="side-user">
              <a href="/portal/search" class="side-find" aria-label="Search">
                <Icon name="search" />
              </a>
              <a href="/portal/account" aria-label={`Account: ${u.name}`} aria-current={path === "/portal/account" ? "page" : undefined}>
                <Avatar name={u.name} />
                <span>
                  <strong>{u.name}</strong>
                  <small>Account</small>
                </span>
              </a>
              <form method="post" action="/portal/logout">
                <button type="submit">Sign out</button>
              </form>
            </div>
          </header>
          <div class="app-page">
            <main class="app-main" id="main">
              {ok && (
                <p class="alert alert-ok" role="status">
                  {ok}
                </p>
              )}
              {children}
            </main>
            <footer class="app-footer">
              <span>{s.business_name}</span>
              <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
            </footer>
          </div>
          <script src="/js/files.js" defer />
          <script src="/js/portal.js" defer />
        </body>
      </html>
    </>
  );
}

/** The top of a page: where it sits, its name, and what can be done from here. */
export function PageTop({ title, crumbs, sub, pill, children }: { title: string; crumbs?: [href: string, label: string][]; sub?: any; pill?: any; children?: any }) {
  return (
    <header class="app-head">
      <div>
        {crumbs && (
          <nav class="crumbs" aria-label="Breadcrumb">
            {crumbs.map(([href, label]) => (
              <a href={href}>{label}</a>
            ))}
          </nav>
        )}
        <div class="app-title">
          <h1>{title}</h1>
          {pill}
        </div>
        {sub && <p class="app-sub">{sub}</p>}
      </div>
      {children && <div class="app-actions">{children}</div>}
    </header>
  );
}

/** A row of figures under one roof. */
export function Figures({ items }: { items: { label: string; value: string; note?: any; href?: string; strong?: boolean }[] }) {
  return (
    <dl class="figures">
      {items.map((f) => (
        <div class={f.strong ? "figure figure-strong" : "figure"}>
          <dt>{f.label}</dt>
          <dd>
            <strong>{f.value}</strong>
            {f.note && <span>{f.href ? <a href={f.href}>{f.note}</a> : f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------------- Time ---------------- */

const day = (iso: string) => Date.parse(dayOf(iso) + "T00:00:00Z") / 86_400_000;
const pct = (n: number) => `${(Math.min(1, Math.max(0, n)) * 100).toFixed(2)}%`;

/** A stretch of time to draw on: where any date falls across it, and dates to mark along the top. */
export class TimeSpan {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {}

  /** 0 at the start, 1 at the end. */
  at(iso: string): number {
    return (day(iso) - day(this.from)) / (day(this.to) - day(this.from) + 1);
  }

  /** Whole months when it's long, weeks when it's short. Never more than eight. */
  ticks(): { iso: string; label: string }[] {
    const days = day(this.to) - day(this.from) + 1;
    const out: { iso: string; label: string }[] = [];
    if (days > 75) {
      const every = Math.ceil(days / 30.4 / 8);
      const d = new Date(this.from.slice(0, 7) + "-01T00:00:00Z");
      for (let i = 0; d.toISOString().slice(0, 10) <= this.to; i++, d.setUTCMonth(d.getUTCMonth() + 1)) {
        const iso = d.toISOString().slice(0, 10);
        if (iso >= this.from && i % every === 0) out.push({ iso, label: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(d) });
      }
      return out;
    }
    const step = 7 * Math.max(1, Math.ceil(days / 7 / 7));
    for (let i = 0; i < days; i += step) {
      const iso = addDays(this.from, i);
      out.push({ iso, label: formatDate(iso).replace(/, \d{4}$/, "") });
    }
    return out;
  }
}

/** The dates along the top and the lines down through the rows, with today marked. */
export function TimeAxis({ span, today }: { span: TimeSpan; today: string }) {
  const now = today >= span.from && today <= span.to;
  const here = span.at(today) + 0.5 / (day(span.to) - day(span.from) + 1);
  // The Today tag needs room: a date it would cover is left out, sooner on a phone (about 300px of calendar) than on a wide screen (about 420px).
  const covered = (t: { iso: string; label: string }) => {
    const gap = here - span.at(t.iso);
    const px = 32 + 7 * t.label.length;
    if (!now || gap < -20 / 300 || gap > px / 300) return "tick";
    return gap > -20 / 420 && gap < px / 420 ? "tick tick-bare" : "tick tick-tight";
  };
  return (
    <div class="axis" aria-hidden="true">
      {span.ticks().map((t) => (
        <span class={covered(t)} style={`left:${pct(span.at(t.iso))}`}>
          <span>{t.label}</span>
        </span>
      ))}
      {now && (
        <span class="today" style={`left:${pct(here)}`}>
          <b>Today</b>
        </span>
      )}
    </div>
  );
}

/** One phase as a bar. What's done is solid; what's under way fills to today. */
export function Bar({ seg, span, label, proposed = false }: { seg: RoadSegment<Phase>; span: TimeSpan; label?: boolean; proposed?: boolean }) {
  const a = Math.max(0, span.at(seg.start));
  const b = Math.min(1, span.at(addDays(seg.end, 1)));
  if (b <= 0 || a >= 1) return null;
  return (
    <span class={`bar bar-${proposed ? "proposed" : seg.state}`} style={`left:${pct(a)};width:${pct(b - a)}`}>
      {seg.state === "now" && !proposed && <i style={`width:${pct(seg.through)}`} />}
      {label && <span>{seg.phase.name}</span>}
    </span>
  );
}

/* ---------------- What happened ---------------- */

const DID: Record<ActivityItem["kind"], IconName> = {
  project: "projects",
  proposal: "proposal",
  accepted: "check",
  paid: "invoice",
  client: "messages",
  team: "reply",
  work: "care",
  brief: "proposal",
  mockup: "mockup",
  link: "link",
  tutorial: "tutorial",
  update: "update",
  task: "todo",
  built: "build",
};

export function History({ items, org }: { items: ActivityItem[]; org: string }) {
  return (
    <ol class="history">
      {items.map((x) => (
        <li class={`did did-${x.kind}`}>
          <Icon name={DID[x.kind]} />
          <a href={x.href}>{x.title}</a>
          <span>{projectName(x.detail, org)}</span>
          <time datetime={x.at}>{shortDate(x.at)}</time>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- Pages opened from a link ---------------- */

/** Proposals, invoices, care plans and billing: a sheet of paper on a desk. They print as documents too. */
export function DocLayout({ c, title, children }: { c: Context<AppEnv>; title: string; children: any }) {
  const s = c.get("settings");
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head
          meta={{ title, description: `${title} from ${s.business_name}`, path: new URL(c.req.url).pathname, siteUrl: c.env.SITE_URL, settings: s, noindex: true, css: PORTAL_CSS }}
        />
        <body class="desk">
          <header class="desk-top">
            <PortalLogo href="/" label="Built Once home" />
            <div>
              <button type="button" class="desk-print" data-print hidden>
                <Icon name="print" />
                <span>Print or save</span>
              </button>
              {c.get("clientUser") ? <a href="/portal">Your portal</a> : <a href={`mailto:${s.contact_email}`}>Questions?</a>}
            </div>
          </header>
          <main class="desk-main">{children}</main>
          <footer class="desk-foot">
            {s.business_name} · {s.owner_name} · <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
          </footer>
          <script src="/js/portal.js" defer />
        </body>
      </html>
    </>
  );
}
