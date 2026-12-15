import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { stripeConfigured } from "../../lib/stripe";
import { PAYMENT_METHODS, type Invoice, type MaintenancePlan, type Payment } from "../../lib/types";
import { formatDate, formatMoney, todayIso } from "../../lib/util";
import { AdminLayout, Badge, Empty, Tabs } from "../../views/admin-layout";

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
    const mrr = plans.filter((m) => m.status === "active" || m.status === "past_due").reduce((s, m) => s + m.monthly_cents, 0);
    body = (
      <section class="card">
        <div class="card-head">
          <h2>Maintenance plans</h2>
          <span>
            MRR <strong>{formatMoney(mrr)}</strong> · {formatMoney(mrr * 12)}/yr
          </span>
        </div>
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
                <tr>
                  <td>
                    <a href={`/admin/projects/${m.project_id}?tab=maintenance`}>{m.project_name}</a>
                    <div class="muted small">{m.client_name}</div>
                  </td>
                  <td>
                    {m.name} · {formatMoney(m.monthly_cents)}/mo
                  </td>
                  <td>
                    <Badge status={m.status} />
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
          <Empty>No maintenance plans yet. Offer one from any completed project's Maintenance tab.</Empty>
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
    const year = today.slice(0, 4);
    const ytd = rows.filter((r) => r.paid_at.startsWith(year)).reduce((s, r) => s + r.amount_cents, 0);
    body = (
      <section class="card">
        <div class="card-head">
          <h2>Payments</h2>
          <span>
            {year} to date <strong>{formatMoney(ytd)}</strong>
          </span>
        </div>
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
                <tr>
                  <td>{formatDate(r.paid_at)}</td>
                  <td>{r.project_id ? <a href={`/admin/projects/${r.project_id}?tab=billing`}>{r.project_name}</a> : "—"}</td>
                  <td class="small">{r.invoice_number ?? (r.plan_name ? `${r.plan_name} maintenance` : "—")}</td>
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
        <section class="card">
          <div class="card-head">
            <h2>Open invoices</h2>
            <span>
              Outstanding <strong>{formatMoney(open.reduce((s, r) => s + r.amount_cents, 0))}</strong>
            </span>
          </div>
          {open.length ? (
            <InvoiceTable rows={open} today={today} />
          ) : (
            <Empty>Nothing outstanding.</Empty>
          )}
        </section>
        <section class="card">
          <div class="card-head">
            <h2>Scheduled</h2>
            <span class="muted small">Opens when its phase starts · {formatMoney(scheduled.reduce((s, r) => s + r.amount_cents, 0))} upcoming</span>
          </div>
          {scheduled.length ? <InvoiceTable rows={scheduled} today={today} /> : <Empty>No scheduled invoices.</Empty>}
        </section>
      </>
    );
  }

  return c.html(
    <AdminLayout c={c} title="Billing">
      {!stripeConfigured(c.env) && (
        <p class="flash flash-info">
          Card payments are off. Clients see your payment instructions (Settings) and you mark invoices paid by hand. Add Stripe keys to take cards and run
          monthly maintenance billing automatically.
        </p>
      )}
      <Tabs
        base="/admin/billing"
        current={tab}
        tabs={[
          ["invoices", "Invoices"],
          ["maintenance", "Maintenance"],
          ["payments", "Payments"],
        ]}
      />
      {body}
    </AdminLayout>,
  );
});

function InvoiceTable({ rows, today }: { rows: (Invoice & { project_name: string; client_name: string })[]; today: string }) {
  return (
    <table class="table">
      <thead>
        <tr>
          <th>Invoice</th>
          <th>Project</th>
          <th class="num">Amount</th>
          <th>Due</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const overdue = r.status === "open" && r.due_date && r.due_date < today;
          return (
            <tr>
              <td>
                <a href={`/admin/projects/${r.project_id}?tab=billing`}>{r.number}</a>
                <div class="muted small">{r.description.replace(/^.*? — /, "")}</div>
              </td>
              <td>
                {r.project_name}
                <div class="muted small">{r.client_name}</div>
              </td>
              <td class="num">{formatMoney(r.amount_cents)}</td>
              <td>{r.status === "draft" ? <Badge status="draft" label="Scheduled" /> : overdue ? <Badge status="past_due" label={`Overdue · ${formatDate(r.due_date)}`} /> : formatDate(r.due_date)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
