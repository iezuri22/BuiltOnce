import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { scheduleTimeline } from "../../lib/planning";
import { openTeamTasks, updatesDue } from "../../lib/progress";
import { unconfirmedSignups } from "../../lib/signin";
import type { Activity, Phase, Project } from "../../lib/types";
import { addDays, formatDate, formatMoney, todayIso } from "../../lib/util";
import { teamUnread } from "../../lib/workspace";
import { AdminLayout, Badge, Empty } from "../../views/admin-layout";
import { meetingUrl } from "./meetings";
import { TeamTaskRow } from "./progress";

export const dashboardRoutes = new Hono<AppEnv>();

interface MonthRow {
  m: string;
  projects: number;
  maint: number;
}

function monthLabel(ym: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(ym + "-01T00:00:00Z"));
}

function compact(cents: number): string {
  const d = cents / 100;
  if (d >= 1_000_000) return `$${(d / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (d >= 10_000) return `$${Math.round(d / 1000)}K`;
  if (d >= 1000) return `$${(d / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return formatMoney(cents);
}

/** Stacked monthly revenue: projects (blue) + maintenance (orange). Palette validated for CVD separation. */
function RevenueChart({ rows }: { rows: MonthRow[] }) {
  const W = 640;
  const H = 220;
  const padL = 48;
  const padB = 28;
  const padT = 12;
  const plotH = H - padB - padT;
  // With nothing collected yet, the scale runs to $400.
  const max = Math.max(...rows.map((r) => r.projects + r.maint)) || 40_000;
  const niceMax = (() => {
    const raw = max / 100;
    const mag = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].find((s) => (s * mag * 4) >= raw) ?? 10;
    return step * mag * 4 * 100;
  })();
  const y = (v: number) => padT + plotH - (v / niceMax) * plotH;
  const slot = (W - padL) / rows.length;
  const barW = Math.min(44, slot * 0.5);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  return (
    <figure class="chart">
      <div class="legend">
        <span>
          <i class="sw sw-1" /> Projects
        </span>
        <span>
          <i class="sw sw-2" /> Maintenance
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue collected per month, last six months">
        {ticks.map((t) => (
          <g>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} class="grid" />
            <text x={padL - 8} y={y(t) + 4} class="axis" text-anchor="end">
              {compact(t)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x = padL + slot * i + (slot - barW) / 2;
          const pTop = y(r.projects);
          const mTop = y(r.projects + r.maint);
          const gap = r.projects > 0 && r.maint > 0 ? 2 : 0;
          return (
            <g
              class="bar-group"
              tabindex={0}
              data-tip={`${monthLabel(r.m)} ${r.m.slice(0, 4)} · Projects ${formatMoney(r.projects)} · Maintenance ${formatMoney(r.maint)} · Total ${formatMoney(r.projects + r.maint)}`}
            >
              <rect x={padL + slot * i} y={padT} width={slot} height={plotH} class="hit" />
              {r.projects > 0 && <path class="bar-1" d={barPath(x, pTop, barW, y(0) - pTop, r.maint > 0 ? 0 : 4)} />}
              {r.maint > 0 && <path class="bar-2" d={barPath(x, mTop, barW, Math.max(0, pTop - mTop - gap), 4)} />}
              <text x={x + barW / 2} y={H - 8} class="axis" text-anchor="middle">
                {monthLabel(r.m)}
              </text>
            </g>
          );
        })}
      </svg>
      <details class="table-view">
        <summary>Show as table</summary>
        <table class="table">
          <thead>
            <tr>
              <th>Month</th>
              <th class="num">Projects</th>
              <th class="num">Maintenance</th>
              <th class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr>
                <td>
                  {monthLabel(r.m)} {r.m.slice(0, 4)}
                </td>
                <td class="num">{formatMoney(r.projects)}</td>
                <td class="num">{formatMoney(r.maint)}</td>
                <td class="num">{formatMoney(r.projects + r.maint)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Bar with rounded top corners only (data end), square at the baseline. */
function barPath(x: number, top: number, w: number, h: number, r: number): string {
  if (h <= 0) return "";
  const rr = Math.min(r, h, w / 2);
  return `M${x},${top + h} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + w - rr} Q${x + w},${top} ${x + w},${top + rr} V${top + h} Z`;
}

function Stat({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <span class="stat-label">{label}</span>
      <span class="stat-value">{value}</span>
      {sub && <span class="stat-sub">{sub}</span>}
    </>
  );
  return href ? (
    <a class="stat" href={href}>
      {body}
    </a>
  ) : (
    <div class="stat">{body}</div>
  );
}

dashboardRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const today = todayIso();
  const month = today.slice(0, 7);
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }

  const [collected, outstanding, overdue, mrr, pipeline, revenue, inquiries, waitingQuotes, overdueInvoices, followUps, pastDue, needsMaint, active, activity, waitingRequests] =
    await db.batch([
      db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS v FROM payments WHERE substr(paid_at,1,7) = ?").bind(month),
      db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS v, COUNT(*) AS n FROM invoices WHERE status = 'open'"),
      db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS v, COUNT(*) AS n FROM invoices WHERE status = 'open' AND due_date < ?").bind(today),
      db.prepare("SELECT COALESCE(SUM(monthly_cents),0) AS v, COUNT(*) AS n FROM maintenance_plans WHERE status IN ('active','past_due')"),
      db.prepare("SELECT COALESCE(SUM(total_cents),0) AS v, COUNT(*) AS n FROM quotes WHERE status = 'sent'"),
      db
        .prepare(
          `SELECT substr(paid_at,1,7) AS m,
             SUM(CASE WHEN plan_id IS NULL THEN amount_cents ELSE 0 END) AS projects,
             SUM(CASE WHEN plan_id IS NOT NULL THEN amount_cents ELSE 0 END) AS maint
           FROM payments WHERE paid_at >= ? GROUP BY m`,
        )
        .bind(months[0] + "-01"),
      db.prepare(
        "SELECT p.id, p.name, p.created_at, c.name AS client_name FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.status = 'inquiry' ORDER BY p.created_at DESC LIMIT 8",
      ),
      db.prepare(
        "SELECT q.id, q.number, q.project_id, q.total_cents, q.sent_at, q.viewed_at, p.name AS project_name FROM quotes q JOIN projects p ON p.id = q.project_id WHERE q.status = 'sent' ORDER BY q.sent_at LIMIT 8",
      ),
      db
        .prepare(
          "SELECT i.id, i.number, i.project_id, i.amount_cents, i.due_date, p.name AS project_name FROM invoices i JOIN projects p ON p.id = i.project_id WHERE i.status = 'open' AND i.due_date < ? ORDER BY i.due_date LIMIT 8",
        )
        .bind(today),
      db
        .prepare(
          "SELECT id, name, company, next_follow_up FROM prospects WHERE next_follow_up <= ? AND status NOT IN ('won','not_now') ORDER BY next_follow_up LIMIT 8",
        )
        .bind(today),
      db.prepare(
        "SELECT m.id, m.name, m.project_id, p.name AS project_name FROM maintenance_plans m JOIN projects p ON p.id = m.project_id WHERE m.status = 'past_due'",
      ),
      db.prepare(
        "SELECT p.id, p.name FROM projects p WHERE p.status = 'complete' AND NOT EXISTS (SELECT 1 FROM maintenance_plans m WHERE m.project_id = p.id AND m.status IN ('pending','active','past_due','paused')) ORDER BY p.updated_at DESC LIMIT 6",
      ),
      db.prepare(
        "SELECT p.*, c.name AS client_name FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.status = 'active' ORDER BY p.start_date LIMIT 12",
      ),
      db.prepare("SELECT * FROM activity ORDER BY id DESC LIMIT 12"),
      db.prepare(
        `SELECT r.id, r.title, r.updated_at, p.name AS project_name FROM requests r JOIN projects p ON p.id = r.project_id
         WHERE r.status IN ('open','in_progress')
           AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client'
         ORDER BY r.updated_at LIMIT 8`,
      ),
    ]);

  const one = (r: D1Result) => (r.results?.[0] ?? {}) as { v: number; n: number };
  const revMap = new Map(((revenue.results ?? []) as MonthRow[]).map((r) => [r.m, r]));
  const revRows = months.map((m) => revMap.get(m) ?? { m, projects: 0, maint: 0 });

  const activeProjects = (active.results ?? []) as (Project & { client_name: string })[];
  const phaseRows = activeProjects.length
    ? (
        await db
          .prepare(`SELECT * FROM phases WHERE project_id IN (${activeProjects.map(() => "?").join(",")}) ORDER BY project_id, position`)
          .bind(...activeProjects.map((p) => p.id))
          .all<Phase>()
      ).results ?? []
    : [];

  const attention: { href: string; text: string; meta: string; kind: string }[] = [];
  for (const m of await teamUnread(db))
    attention.push({
      href: `/admin/projects/${m.project_id}?tab=messages`,
      text: `${m.unread === 1 ? "Message" : `${m.unread} messages`} from ${m.author_name}`,
      meta: `${m.project_name} · ${formatDate(m.created_at)}`,
      kind: "request",
    });
  for (const r of (waitingRequests.results ?? []) as any[])
    attention.push({ href: `/admin/requests/${r.id}`, text: `Reply: ${r.title}`, meta: `${r.project_name} · ${formatDate(r.updated_at)}`, kind: "request" });
  const toCheck = await db
    .prepare("SELECT n.id, n.title, n.project_id, p.name AS project_name FROM notes n JOIN projects p ON p.id = n.project_id WHERE n.found_json IS NOT NULL AND n.applied_at IS NULL AND p.status != 'lost' ORDER BY n.created_at LIMIT 8")
    .all<{ id: string; title: string | null; project_id: string; project_name: string }>();
  for (const n of toCheck.results ?? [])
    attention.push({ href: meetingUrl(n.project_id, n.id), text: `Check what was found: ${n.title || "Meeting"}`, meta: n.project_name, kind: "quote" });
  for (const p of await updatesDue(db))
    attention.push({ href: `/admin/projects/${p.id}?tab=updates#add-update`, text: `Update due: ${p.name}`, meta: p.last ? `last one ${formatDate(p.last)}` : "none posted yet", kind: "quote" });
  for (const r of (inquiries.results ?? []) as any[])
    attention.push({ href: `/admin/projects/${r.id}`, text: `New inquiry: ${r.name}`, meta: formatDate(r.created_at), kind: "inquiry" });
  // Sign-ups not confirmed within an hour probably won't be: worth a direct email.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  for (const l of (await unconfirmedSignups(db)).filter((x) => x.created_at < hourAgo))
    attention.push({
      href: "/admin/clients#signups",
      text: `Unconfirmed sign-up: ${l.details?.company || l.details?.name || l.email}`,
      meta: formatDate(l.created_at),
      kind: "inquiry",
    });
  for (const r of (overdueInvoices.results ?? []) as any[])
    attention.push({ href: `/admin/projects/${r.project_id}?tab=billing`, text: `Overdue ${r.number} · ${formatMoney(r.amount_cents)}`, meta: `due ${formatDate(r.due_date)}`, kind: "overdue" });
  for (const r of (waitingQuotes.results ?? []) as any[]) {
    const days = r.sent_at ? Math.floor((Date.now() - Date.parse(r.sent_at)) / 86400000) : 0;
    if (days >= 3)
      attention.push({
        href: `/admin/projects/${r.project_id}?tab=quote`,
        text: `Nudge on ${r.number} (${r.project_name})`,
        meta: `${days}d ${r.viewed_at ? "· viewed" : "· not opened"}`,
        kind: "quote",
      });
  }
  for (const r of (followUps.results ?? []) as any[])
    attention.push({ href: `/admin/marketing?tab=prospects#p-${r.id}`, text: `Follow up with ${r.name}${r.company ? ` (${r.company})` : ""}`, meta: formatDate(r.next_follow_up), kind: "follow" });
  for (const r of (pastDue.results ?? []) as any[])
    attention.push({ href: `/admin/projects/${r.project_id}?tab=maintenance`, text: `Maintenance payment failed: ${r.project_name}`, meta: r.name, kind: "overdue" });
  for (const r of (needsMaint.results ?? []) as any[])
    attention.push({ href: `/admin/projects/${r.id}?tab=maintenance`, text: `Offer a maintenance plan: ${r.name}`, meta: "complete", kind: "maint" });

  const ours = await openTeamTasks(db);
  const soon = addDays(today, 7);
  const o = one(outstanding);
  const od = one(overdue);
  const mr = one(mrr);
  const pl = one(pipeline);

  return c.html(
    <AdminLayout
      c={c}
      title="Dashboard"
      actions={
        <>
          <a class="btn btn-ghost" href="/admin/meetings/new">
            Add a meeting
          </a>
          <a class="btn" href="/admin/projects/new">
            New project
          </a>
        </>
      }
    >
      <section class="stats">
        <Stat label="Collected this month" value={formatMoney(one(collected).v)} href="/admin/billing?tab=payments" />
        <Stat
          label="Outstanding"
          value={formatMoney(o.v)}
          sub={`${o.n} open invoice${o.n === 1 ? "" : "s"}${od.n ? ` · ${od.n} overdue` : ""}`}
          href="/admin/billing"
        />
        <Stat label="Maintenance MRR" value={formatMoney(mr.v)} sub={`${mr.n} active plan${mr.n === 1 ? "" : "s"} · ${formatMoney(mr.v * 12)}/yr`} href="/admin/billing?tab=maintenance" />
        <Stat label="Proposals out" value={formatMoney(pl.v)} sub={`${pl.n} awaiting a yes`} href="/admin/projects?status=proposal" />
      </section>

      <div class="grid-2">
        <section class="card">
          <h2>Needs attention</h2>
          {attention.length ? (
            <ul class="attention">
              {attention.slice(0, 12).map((a) => (
                <li class={`att-${a.kind}`}>
                  <a href={a.href}>{a.text}</a>
                  <span class="muted">{a.meta}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nothing waiting on you. Good time for some marketing.</Empty>
          )}
        </section>
        <section class="card">
          <h2>Revenue, last 6 months</h2>
          <RevenueChart rows={revRows} />
        </section>
      </div>

      {ours.length > 0 && (
        <section class="card" id="ours">
          <div class="card-head">
            <h2>Our next steps</h2>
            <span class="muted small">{ours.length} open</span>
          </div>
          <ul class="items">
            {ours.slice(0, 10).map((t) => (
              <TeamTaskRow task={t} today={today} project={t.project_name} from="dashboard" />
            ))}
          </ul>
        </section>
      )}

      <section class="card">
        <h2>Active projects</h2>
        {activeProjects.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Current phase</th>
                <th>Progress</th>
                <th>Finishes</th>
              </tr>
            </thead>
            <tbody>
              {activeProjects.map((p) => {
                const phases = phaseRows.filter((ph) => ph.project_id === p.id);
                const done = phases.filter((ph) => ph.status === "done").length;
                const current = phases.find((ph) => ph.status === "in_progress") ?? phases.find((ph) => ph.status === "planned");
                const sched = p.start_date && phases.length ? scheduleTimeline(phases, p.start_date) : null;
                const currentSched = sched?.phases.find((s) => s.phase.id === current?.id);
                const endingSoon = currentSched && currentSched.end <= soon;
                return (
                  <tr>
                    <td>
                      <a href={`/admin/projects/${p.id}?tab=plan`}>{p.name}</a>
                      <div class="muted small">{p.client_name}</div>
                    </td>
                    <td>
                      {current ? current.name : "—"}
                      {endingSoon && <div class="small warn-text">ends {formatDate(currentSched!.end)}</div>}
                    </td>
                    <td>
                      <div class="meter" title={`${done} of ${phases.length} phases done`}>
                        <span style={`width:${phases.length ? (done / phases.length) * 100 : 0}%`} />
                      </div>
                      <span class="muted small">
                        {done}/{phases.length} phases
                      </span>
                    </td>
                    <td>{sched ? formatDate(sched.end) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>No projects in progress yet.</Empty>
        )}
      </section>

      <section class="card">
        <h2>Recent activity</h2>
        {(activity.results ?? []).length ? (
          <ul class="activity">
            {((activity.results ?? []) as Activity[]).map((a) => (
              <li>
                <Badge status={a.kind} label={a.kind} />
                {a.project_id ? <a href={`/admin/projects/${a.project_id}`}>{a.message}</a> : <span>{a.message}</span>}
                <span class="muted small">{formatDate(a.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Activity shows up here as inquiries, proposals and payments come in.</Empty>
        )}
      </section>
    </AdminLayout>,
  );
});
