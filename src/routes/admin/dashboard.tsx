import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { emailConfigured } from "../../lib/email";
import { type PipelineProject, pipeline } from "../../lib/pipeline";
import { allTasks, dueGroup, updatesDue } from "../../lib/progress";
import { unconfirmedSignups } from "../../lib/signin";
import type { Activity } from "../../lib/types";
import { addDays, clampText, compactMoney, dayOf, formatMoney, formatWeekday, shortDate, todayIso } from "../../lib/util";
import { teamUnread } from "../../lib/workspace";
import { ActivityList, AdminLayout, Empty, Section, Stats, type Tone } from "../../views/admin-layout";
import { CalendarKey, ProjectCalendar } from "../../views/pipeline";
import { Icon } from "../../views/portal-ui";
import { AddTaskPanel, Age, ProjectLink, TaskTable } from "../../views/tasks";
import { meetingUrl } from "./meetings";
import { Notify } from "./tasks";

export const dashboardRoutes = new Hono<AppEnv>();

interface MonthRow {
  m: string;
  projects: number;
  maint: number;
}

function monthLabel(ym: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(ym + "-01T00:00:00Z"));
}

/** Revenue by month: projects, with care plans on top. The two colours are checked for colour-blind readers. */
function RevenueChart({ rows }: { rows: MonthRow[] }) {
  const W = 640;
  const H = 220;
  const padL = 48;
  const padB = 28;
  const padT = 12;
  const plotH = H - padB - padT;
  const max = Math.max(...rows.map((r) => r.projects + r.maint));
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
          <i class="sw sw-2" /> Care plans
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue collected per month, last six months">
        {ticks.map((t) => (
          <g>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} class="grid" />
            <text x={padL - 8} y={y(t) + 4} class="axis" text-anchor="end">
              {compactMoney(t)}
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
              data-tip={`${monthLabel(r.m)} ${r.m.slice(0, 4)} · Projects ${formatMoney(r.projects)} · Care plans ${formatMoney(r.maint)} · Total ${formatMoney(r.projects + r.maint)}`}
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
              <th class="num">Care plans</th>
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

/** Something that needs the team: what, where, how long it's waited, and the one thing to do about it. */
interface Attention {
  type: string;
  tone: Tone;
  what: string;
  /** Under the title, when the title isn't enough. */
  note?: string | null;
  project?: { id: string; name: string; org: string };
  who?: string;
  since?: string | null;
  href: string;
  cta: string;
  urgent?: boolean;
}

function AttentionTable({ items, today }: { items: Attention[]; today: string }) {
  return (
    <div class="sheet">
      <table class="table attention">
        <thead>
          <tr>
            <th>What</th>
            <th>Project</th>
            <th>Type</th>
            <th>Waiting</th>
            <th>
              <span class="sr">Open it</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr class={a.urgent ? "row-late" : `t-${a.tone}`}>
              <td class="col-main">
                <a href={a.href}>{a.what}</a>
                {a.note && <span class="row-detail">{a.note}</span>}
              </td>
              <td>{a.project ? <ProjectLink {...a.project} /> : <span class="muted">{a.who}</span>}</td>
              <td>
                <span class={`chip t-${a.tone}`}>{a.type}</span>
              </td>
              <td>{a.since ? <Age since={a.since} today={today} /> : <span class="muted">Now</span>}</td>
              <td class="col-act">
                <a class="act act-go" href={a.href} tabindex={-1} aria-hidden="true">
                  {a.cta}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Named = { project_id: string; project_name: string; client_name: string; client_company: string | null };
const named = (r: Named) => ({ id: r.project_id, name: r.project_name, org: r.client_company || r.client_name });
const JOINED = "p.id AS project_id, p.name AS project_name, c.name AS client_name, c.company AS client_company";

async function needsAttention(db: D1Database, today: string, projects: PipelineProject[]): Promise<Attention[]> {
  const [requests, meetings, invoices, quotes, followUps, pastDue] = (
    await db.batch([
      db.prepare(
        `SELECT r.id, r.title, r.urgency, r.updated_at, ${JOINED} FROM requests r JOIN projects p ON p.id = r.project_id JOIN clients c ON c.id = p.client_id
         WHERE r.status IN ('open', 'in_progress')
           AND (SELECT m.author FROM request_messages m WHERE m.request_id = r.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client'
         ORDER BY r.urgency = 'urgent' DESC, r.updated_at LIMIT 20`,
      ),
      db.prepare(
        `SELECT n.id, n.title, n.created_at, ${JOINED} FROM notes n JOIN projects p ON p.id = n.project_id JOIN clients c ON c.id = p.client_id
         WHERE n.found_json IS NOT NULL AND n.applied_at IS NULL AND p.status != 'lost' ORDER BY n.created_at LIMIT 20`,
      ),
      db
        .prepare(
          `SELECT i.number, i.amount_cents, i.due_date, ${JOINED} FROM invoices i JOIN projects p ON p.id = i.project_id JOIN clients c ON c.id = p.client_id
           WHERE i.status = 'open' AND i.due_date < ? ORDER BY i.due_date LIMIT 20`,
        )
        .bind(today),
      db.prepare(
        `SELECT q.number, q.total_cents, q.sent_at, q.viewed_at, ${JOINED} FROM quotes q JOIN projects p ON p.id = q.project_id JOIN clients c ON c.id = p.client_id
         WHERE q.status = 'sent' ORDER BY q.sent_at LIMIT 20`,
      ),
      db.prepare("SELECT id, name, company, next_follow_up FROM prospects WHERE next_follow_up <= ? AND status NOT IN ('won', 'not_now') ORDER BY next_follow_up LIMIT 20").bind(today),
      db.prepare(`SELECT m.name, ${JOINED} FROM maintenance_plans m JOIN projects p ON p.id = m.project_id JOIN clients c ON c.id = p.client_id WHERE m.status = 'past_due'`),
    ])
  ).map((r) => (r.results ?? []) as any[]);
  const out: Attention[] = [];
  const tab = (id: string, name: string) => `/admin/projects/${id}?tab=${name}`;

  for (const r of invoices!)
    out.push({ type: "Overdue", tone: "red", what: `${r.number} for ${formatMoney(r.amount_cents)}`, note: `Due ${shortDate(r.due_date)}`, project: named(r), since: r.due_date, href: tab(r.project_id, "billing"), cta: "Follow up", urgent: true });
  for (const r of pastDue!) out.push({ type: "Failed payment", tone: "red", what: r.name, note: "The care plan's payment didn't go through", project: named(r), href: tab(r.project_id, "maintenance"), cta: "Open", urgent: true });
  for (const m of await teamUnread(db))
    out.push({ type: "Message", tone: "violet", what: m.unread === 1 ? `Message from ${m.author_name}` : `${m.unread} messages from ${m.author_name}`, note: m.body, project: named(m), since: m.created_at, href: tab(m.project_id, "messages"), cta: "Reply" });
  for (const r of requests!)
    out.push({ type: r.urgency === "urgent" ? "Urgent request" : "Request", tone: r.urgency === "urgent" ? "red" : "violet", what: r.title, project: named(r), since: r.updated_at, href: `/admin/requests/${r.id}`, cta: "Reply", urgent: r.urgency === "urgent" });
  for (const p of projects.filter((x) => x.status === "inquiry"))
    out.push({ type: "New inquiry", tone: "plum", what: p.client_name, note: p.summary && clampText(p.summary, 160), project: { id: p.id, name: p.name, org: p.client_company || p.client_name }, since: p.created_at, href: `/admin/projects/${p.id}`, cta: "Open" });
  // Sign-ups not confirmed within an hour probably won't be: worth a direct email.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  for (const l of (await unconfirmedSignups(db)).filter((x) => x.created_at < hourAgo))
    out.push({ type: "Sign-up", tone: "plum", what: `${l.details?.name || l.email} hasn't confirmed their email`, who: l.details?.company || l.email, since: l.created_at, href: "/admin/clients#signups", cta: "Open" });
  for (const n of meetings!) out.push({ type: "Meeting", tone: "teal", what: n.title || "Meeting", note: "Read and ready to check", project: named(n), since: n.created_at, href: meetingUrl(n.project_id, n.id), cta: "Check it" });
  for (const u of await updatesDue(db)) {
    const p = projects.find((x) => x.id === u.id)!;
    out.push({ type: "Weekly update", tone: "blue", what: "Post an update", note: u.last ? `Last one ${shortDate(u.last)}` : "None posted yet", project: { id: u.id, name: u.name, org: p.client_company || p.client_name }, since: u.last ?? u.start, href: `${tab(u.id, "updates")}#add-update`, cta: "Write it" });
  }
  for (const r of quotes!)
    if (r.sent_at && Date.now() - Date.parse(r.sent_at) >= 3 * 86_400_000)
      out.push({ type: "Quote", tone: "blue", what: `${r.number} for ${formatMoney(r.total_cents)}`, note: r.viewed_at ? "Opened, not accepted yet" : "Not opened yet", project: named(r), since: r.sent_at, href: tab(r.project_id, "quote"), cta: "Follow up" });
  for (const r of followUps!) out.push({ type: "Prospect", tone: "grey", what: `Follow up with ${r.name}`, who: r.company ?? "", since: r.next_follow_up, href: `/admin/marketing?tab=prospects#p-${r.id}`, cta: "Open" });
  for (const p of projects.filter((x) => x.status === "complete" && !x.care).slice(0, 6))
    out.push({ type: "Care plan", tone: "navy", what: "Offer a care plan", note: "The work is finished", project: { id: p.id, name: p.name, org: p.client_company || p.client_name }, since: p.updated_at, href: tab(p.id, "maintenance"), cta: "Offer it" });
  return out;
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

  const [[outstanding, overdue, care, quotes, payments, activity], projects, tasks] = await Promise.all([
    db.batch([
      db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS v, COUNT(*) AS n FROM invoices WHERE status = 'open'"),
      db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS v, COUNT(*) AS n FROM invoices WHERE status = 'open' AND due_date < ?").bind(today),
      db.prepare("SELECT COALESCE(SUM(monthly_cents),0) AS v, COUNT(*) AS n FROM maintenance_plans WHERE status IN ('active','past_due')"),
      db.prepare("SELECT COALESCE(SUM(total_cents),0) AS v, COUNT(*) AS n FROM quotes WHERE status = 'sent'"),
      db.prepare("SELECT paid_at, amount_cents, plan_id FROM payments WHERE paid_at >= ?").bind(addDays(`${months[0]}-01`, -1)),
      db.prepare("SELECT * FROM activity ORDER BY id DESC LIMIT 10"),
    ]),
    pipeline(db, today),
    allTasks(db, { since: "9999" }),
  ]);
  const attention = await needsAttention(db, today, projects);

  const one = (r: D1Result | undefined) => (r?.results?.[0] ?? { v: 0, n: 0 }) as { v: number; n: number };
  const revenue: MonthRow[] = months.map((m) => ({ m, projects: 0, maint: 0 }));
  for (const x of (payments!.results ?? []) as { paid_at: string; amount_cents: number; plan_id: string | null }[]) {
    // In the business's own month: an evening payment on the 31st isn't next month's.
    const row = revenue.find((r) => r.m === dayOf(x.paid_at).slice(0, 7));
    if (row) row[x.plan_id ? "maint" : "projects"] += x.amount_cents;
  }
  const collected = revenue.at(-1)!.projects + revenue.at(-1)!.maint;
  const [o, od, mr, q] = [one(outstanding), one(overdue), one(care), one(quotes)];
  const active = projects.filter((p) => p.status === "active");
  const late = tasks.filter((t) => dueGroup(t.due_on, today) === "late").length;
  const calendar = ProjectCalendar({ projects: active, today });
  const showAll = c.req.query("all") === "1";

  return c.html(
    <AdminLayout
      c={c}
      title="Dashboard"
      sub={formatWeekday(today)}
      actions={
        <>
          <a class="btn btn-ghost" href="/admin/meetings/new">
            Add a meeting
          </a>
          <a class="btn" href="/admin/projects/new">
            <Icon name="plus" />
            New project
          </a>
        </>
      }
    >
      <Stats
        items={[
          { label: "Collected this month", value: formatMoney(collected), sub: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`)), href: "/admin/billing?tab=payments", icon: "invoice", tone: "green" },
          {
            label: "Waiting to be paid",
            value: formatMoney(o.v),
            sub: od.n ? <span class="is-late">{formatMoney(od.v)} overdue</span> : `${o.n} open invoice${o.n === 1 ? "" : "s"}`,
            href: "/admin/billing",
            icon: "billing",
            tone: od.n ? "red" : "blue",
          },
          { label: "Care plans each month", value: formatMoney(mr.v), sub: `${mr.n} active`, href: "/admin/billing?tab=maintenance", icon: "care", tone: "teal" },
          { label: "Quotes out", value: formatMoney(q.v), sub: `${q.n} waiting for a yes`, href: "/admin/projects?status=proposal", icon: "proposal", tone: "violet" },
        ]}
      />

      <Section title="Needs attention" count={attention.length} actions={attention.length > 8 && !showAll && <a href="/admin?all=1">Show all</a>}>
        {attention.length ? <AttentionTable items={showAll ? attention : attention.slice(0, 8)} today={today} /> : <Empty>Nothing needs you right now.</Empty>}
      </Section>

      <Section
        id="next"
        title="Tasks and next steps"
        count={tasks.length}
        note={late ? <span class="is-late">{late} late</span> : undefined}
        actions={
          <>
            <a href="/admin/tasks">All tasks</a>
            <button type="button" class="btn btn-ghost btn-small" popovertarget="add-task">
              <Icon name="plus" />
              Add a task
            </button>
          </>
        }
      >
        {tasks.length ? <TaskTable tasks={tasks.slice(0, 8)} today={today} from="/admin#next" project /> : <Empty>No open tasks. Paste a meeting and its next steps land here.</Empty>}
      </Section>
      <AddTaskPanel
        from="/admin#next"
        side="team"
        projects={projects.filter((p) => p.status !== "lost").map((p) => ({ id: p.id, name: p.name, client: p.client_company || p.client_name }))}
        notify={emailConfigured(c.env) ? <Notify /> : null}
      />

      <Section title="Active projects" count={active.length} note={calendar && <CalendarKey />} actions={<a href="/admin/projects">All projects</a>}>
        {calendar ?? <Empty>{active.length ? "Add a start date to a project's plan to see it here." : "No projects under way yet."}</Empty>}
      </Section>

      <div class="grid-2">
        <Section title="Revenue">
          {revenue.some((r) => r.projects + r.maint > 0) ? (
            <div class="card">
              <RevenueChart rows={revenue} />
            </div>
          ) : (
            <Empty>Payments from the last six months show up here.</Empty>
          )}
        </Section>
        <Section title="Recent activity">
          <ActivityList items={(activity!.results ?? []) as Activity[]} link />
        </Section>
      </div>
    </AdminLayout>,
  );
});
