import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { PROJECT_STATUSES } from "../lib/types";
import { formatMoney } from "../lib/util";

const NAV: [string, string, string][] = [
  ["/admin", "Dashboard", "M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"],
  ["/admin/projects", "Projects", "M3 7h18M3 12h18M3 17h12"],
  ["/admin/clients", "Clients", "M16 14a4 4 0 10-8 0M12 10a3 3 0 100-6 3 3 0 000 6zM4 20h16"],
  ["/admin/requests", "Inbox", "M4 5h16v11H9l-5 4zM8 9h8M8 12h5"],
  ["/admin/billing", "Billing", "M3 6h18v12H3zM3 10h18M7 15h3"],
  ["/admin/marketing", "Marketing", "M4 14l12-6v12L4 14zM4 14v4M16 10a4 4 0 010 4"],
  ["/admin/settings", "Settings", "M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2"],
];

export function AdminLayout({ c, title, children, actions }: { c: Context<AppEnv>; title: string; children: any; actions?: any }) {
  const path = new URL(c.req.url).pathname;
  const msg = c.req.query("msg");
  const err = c.req.query("err");
  const s = c.get("settings");
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="robots" content="noindex" />
          <meta name="color-scheme" content="light" />
          <meta name="theme-color" content="#f4f3ef" />
          <title>{title} · {s.business_name} admin</title>
          <link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:ital,wght@0,400..800;1,400..800&display=swap" />
          <link rel="stylesheet" href="/css/admin.css" />
          <link rel="stylesheet" href="/css/files.css" />
          <script src="/js/files.js" defer />
          <script src="/js/admin.js" defer />
        </head>
        <body>
          <div class="shell">
            <aside class="sidebar">
              <a class="brand" href="/admin">
                <span class="brand-mark" aria-hidden="true">B</span>
                Built Once
              </a>
              <nav>
                {NAV.map(([href, label, icon]) => {
                  const active = href === "/admin" ? path === "/admin" || path === "/admin/" : path.startsWith(href);
                  return (
                    <a href={href} class={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d={icon} />
                      </svg>
                      {label}
                    </a>
                  );
                })}
              </nav>
              <div class="sidebar-foot">
                <a href="/" target="_blank" rel="noopener">
                  View site ↗
                </a>
                <form method="post" action="/admin/logout">
                  <button type="submit" class="linklike">
                    Sign out
                  </button>
                </form>
              </div>
            </aside>
            <main class="content">
              <header class="page-top">
                <h1>{title}</h1>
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
    }[status] ??
    status;
  return <span class={`badge b-${status}`}>{text}</span>;
}

export function Tabs({ base, current, tabs }: { base: string; current: string; tabs: [string, string, number?][] }) {
  return (
    <nav class="tabs" aria-label="Sections">
      {tabs.map(([key, label, count]) => (
        <a href={`${base}?tab=${key}`} class={current === key ? "active" : ""} aria-current={current === key ? "page" : undefined}>
          {label}
          {count ? <span class="count">{count}</span> : null}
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
