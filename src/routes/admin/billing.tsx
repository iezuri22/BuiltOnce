import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { stripeConfigured } from "../../lib/stripe";
import { PAYMENT_METHODS, type Invoice, type MaintenancePlan, type Payment } from "../../lib/types";
import { addDays, dayOf, formatDate, formatMoney, todayIso } from "../../lib/util";
import { AdminLayout, Badge, Empty, Section, Stats, Tabs, toneOf } from "../../views/admin-layout";
import { Due } from "../../views/tasks";

export const billingRoutes = new Hono<AppEnv>();

billingRoutes.get("/", async (c) => {
  const tab = c.req.query("tab") || "invoices";
  const db = c.env.DB;
  const today = todayIso();
  let body: any;

  if (tab === "maintenance") {
    const { results } = await db
      .prepare(
        `SELECT m.*, p.name AS project_name, c.name AS client_name,
           (SELECT COALESCE(SUM(l.hours),0) FROM maintenance_logs l WHERE l.plan_id = m.id AND substr(l.work_date,1,7) = ?) AS hours_this_month
         FROM maintenance_plans m JOIN projects p ON p.id = m.project_id JOIN clients c ON c.id = p.client_id
         ORDER BY CASE m.status WHEN 'past_due' THEN 0 WHEN 'active' THEN 1 WHEN 'pending' THEN 2 WHEN 'paused' THEN 3 ELSE 4 END, m.created_at DESC`,
      )
      .bind(today.slice(0, 7))
      .all<MaintenancePlan & { project_name: string; client_name: string; hours_this_month: number }>();
    const plans = results ?? [];
    body = (
      <section class="card">
        <h2>Care plans</h2>
        {plans.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Hours this month</th>
                <th>Billing</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((m) => (
                <tr class={m.status === "past_due" ? "row-late" : m.status === "active" ? "t-teal" : "row-none"}>
                  <td>
                    <a href={`/admin/projects/${m.project_id}?tab=maintenance`}>{m.project_name}</a>
                    <div class="muted small">{m.client_name}</div>
                  </td>
                  <td>
                    {m.name} · {formatMoney(m.monthly_cents)}/mo
                  </td>
                  <td>
                    <Badge status={m.status} label={m.status === "active" ? "Active" : undefined} />
                  </td>
                  <td>
                    <span class={m.hours_this_month > m.hours_included ? "warn-text" : ""}>
                      {m.hours_this_month} / {m.hours_included}h
                    </span>
                  </td>
                  <td class="small muted">{m.stripe_subscription_id ? `Stripe · renews ${formatDate(m.current_period_end)}` : "Manual"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No care plans yet. Offer one from any project's Care plan tab.</Empty>
        )}
      </section>
    );
  } else if (tab === "payments") {
    const { results } = await db
      .prepare(
        `SELECT pay.*, p.name AS project_name, i.number AS invoice_number, m.name AS plan_name
         FROM payments pay LEFT JOIN projects p ON p.id = pay.project_id LEFT JOIN invoices i ON i.id = pay.invoice_id LEFT JOIN maintenance_plans m ON m.id = pay.plan_id
         ORDER BY pay.paid_at DESC LIMIT 200`,
      )
      .all<Payment & { project_name: string | null; invoice_number: string | null; plan_name: string | null }>();
    const rows = results ?? [];
    body = (
      <section class="card">
        <h2>Payments</h2>
        {rows.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Project</th>
                <th>For</th>
                <th>Method</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr class="t-green">
                  <td>{formatDate(r.paid_at)}</td>
                  <td>{r.project_id ? <a href={`/admin/projects/${r.project_id}?tab=billing`}>{r.project_name}</a> : "—"}</td>
                  <td class="small">{r.invoice_number ?? (r.plan_name ? `${r.plan_name} care plan` : "—")}</td>
                  <td class="small">{(PAYMENT_METHODS as Record<string, string>)[r.method] ?? r.method}</td>
                  <td class="num">{formatMoney(r.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No payments recorded yet.</Empty>
        )}
      </section>
    );
  } else {
    const { results } = await db
      .prepare(
        `SELECT i.*, p.name AS project_name, c.name AS client_name FROM invoices i JOIN projects p ON p.id = i.project_id JOIN clients c ON c.id = p.client_id
         WHERE i.status IN ('open','draft') ORDER BY CASE i.status WHEN 'open' THEN 0 ELSE 1 END, i.due_date, i.number`,
      )
      .all<Invoice & { project_name: string; client_name: string }>();
    const rows = results ?? [];
    const open = rows.filter((r) => r.status === "open");
    const scheduled = rows.filter((r) => r.status === "draft");
    body = (
      <>
        <Section title="Waiting to be paid" count={open.length} tone={open.length ? "blue" : undefined}>
          {open.length ? <InvoiceTable rows={open} today={today} /> : <Empty>Nothing outstanding.</Empty>}
        </Section>
        <Section title="Scheduled" count={scheduled.length} note="Each opens when its phase starts">
          {scheduled.length ? <InvoiceTable rows={scheduled} today={today} /> : <Empty>No scheduled invoices.</Empty>}
        </Section>
      </>
    );
  }

  const [invoices, plans, payments] = (
    await db.batch([
      db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN i.status = 'open' THEN i.amount_cents END), 0) AS open, COALESCE(SUM(CASE WHEN i.status = 'open' AND i.due_date < ? THEN i.amount_cents END), 0) AS overdue,
             COALESCE(SUM(CASE WHEN i.status = 'draft' THEN i.amount_cents END), 0) AS later FROM invoices i`,
        )
        .bind(today),
      db.prepare("SELECT COALESCE(SUM(monthly_cents), 0) AS monthly, COUNT(*) AS n FROM maintenance_plans WHERE status IN ('active', 'past_due')"),
      db.prepare("SELECT paid_at, amount_cents FROM payments WHERE paid_at >= ?").bind(addDays(`${today.slice(0, 4)}-01-01`, -1)),
    ])
  ).map((r) => (r.results ?? []) as any[]);
  const { open, overdue, later } = invoices![0] as { open: number; overdue: number; later: number };
  const { monthly, n } = plans![0] as { monthly: number; n: number };
  const year = today.slice(0, 4);
  const collected = (payments as { paid_at: string; amount_cents: number }[]).filter((x) => dayOf(x.paid_at).startsWith(year)).reduce((sum, x) => sum + x.amount_cents, 0);

  return c.html(
    <AdminLayout c={c} title="Billing">
      <Stats
        items={[
          { label: `Collected in ${year}`, value: formatMoney(collected), href: "/admin/billing?tab=payments", icon: "invoice", tone: "green" },
          { label: "Waiting to be paid", value: formatMoney(open), sub: overdue ? <span class="is-late">{formatMoney(overdue)} overdue</span> : "None overdue", href: "/admin/billing", icon: "billing", tone: overdue ? "red" : "blue" },
          { label: "Scheduled", value: formatMoney(later), sub: "Billed as phases start", href: "/admin/billing", icon: "calendar", tone: "violet" },
          { label: "Care plans each month", value: formatMoney(monthly), sub: monthly ? `${n} active, ${formatMoney(monthly * 12)} a year` : "None active", href: "/admin/billing?tab=maintenance", icon: "care", tone: "teal" },
        ]}
      />
      {!stripeConfigured(c.env) && (
        <p class="flash flash-info">
          Card payments are off. Clients see your payment instructions (Settings) and you mark invoices paid by hand. Add Stripe keys to take cards and run
          monthly care plan billing automatically.
        </p>
      )}
      <Tabs
        base="/admin/billing"
        current={tab}
        tabs={[
          ["invoices", "Invoices"],
          ["maintenance", "Care plans"],
          ["payments", "Payments"],
        ]}
      />
      {body}
    </AdminLayout>,
  );
});

function InvoiceTable({ rows, today }: { rows: (Invoice & { project_name: string; client_name: string })[]; today: string }) {
  return (
    <div class="sheet">
      <table class="table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Project</th>
            <th>Due</th>
            <th class="num">Amount</th>
            <th>
              <span class="sr">Open it</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const late = r.status === "open" && r.due_date && r.due_date < today;
            const url = `/admin/projects/${r.project_id}?tab=billing`;
            return (
              <tr class={late ? "row-late" : r.status === "open" ? "t-blue" : "row-none"}>
                <td class="col-main">
                  <a href={url}>{r.number}</a>
                  <small>{r.description.replace(/^.*? — /, "")}</small>
                </td>
                <td>
                  <a class={`proj t-${toneOf(r.project_name)}`} href={url}>
                    {r.project_name}
                  </a>
                  <small>{r.client_name}</small>
                </td>
                <td>{r.status === "draft" ? <Badge status="draft" label="Scheduled" /> : <Due on={r.due_date} today={today} />}</td>
                <td class="num">{formatMoney(r.amount_cents)}</td>
                <td class="col-act">
                  <a class={late ? "act act-go" : "act act-quiet"} href={url} tabindex={-1} aria-hidden="true">
                    Open
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
