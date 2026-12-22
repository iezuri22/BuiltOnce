import { type ClientBilling, projectName } from "../lib/portal";
import { formatMoney } from "../lib/util";
import { Pill, shortDate } from "./portal-ui";

/** Invoice descriptions often start with the project's name, which is shown beside them already. */
export function invoiceTitle(i: { description: string; project_name: string }): string {
  return i.description.startsWith(`${i.project_name} — `) ? i.description.slice(i.project_name.length + 3) : i.description;
}

const total = (rows: { amount_cents: number }[]) => rows.reduce((sum, i) => sum + i.amount_cents, 0);

/** What a client owes, has paid and will pay later. */
export function billingTotals(b: ClientBilling) {
  const open = b.invoices.filter((i) => i.status === "open");
  const next = open.map((i) => i.due_date).filter((d): d is string => Boolean(d)).sort()[0] ?? null;
  return {
    due: total(open),
    next,
    paid: total(b.invoices.filter((i) => i.status === "paid")),
    later: total(b.invoices.filter((i) => i.status === "draft")),
  };
}

/** Everything a client can pay, approve or look back on. The portal's Billing page and the page opened from a billing link share it. */
export function BillingLists({ b, org, today }: { b: ClientBilling; org: string; today: string }) {
  const by = (status: string) => b.invoices.filter((i) => i.status === status);
  const open = by("open");
  const later = by("draft");
  const paid = by("paid");
  const name = (p: { project_name: string }) => projectName(p.project_name, org);
  return (
    <>
      {open.length > 0 && (
        <section class="doc-section">
          <h2>Due</h2>
          <ul class="bill-list">
            {open.map((i) => (
              <li>
                <span class="bill-main">
                  <strong>{invoiceTitle(i)}</strong>
                  <span>
                    {name(i)} · {i.number}
                  </span>
                </span>
                <span class="bill-when">
                  {i.due_date && i.due_date < today ? <span class="bill-late">Overdue since {shortDate(i.due_date)}</span> : i.due_date ? `Due ${shortDate(i.due_date)}` : "Due now"}
                </span>
                <span class="bill-amount">{formatMoney(i.amount_cents)}</span>
                <a class="btn btn-small" href={`/i/${i.token}`}>
                  Pay
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {b.proposals.length > 0 && (
        <section class="doc-section">
          <h2>Proposals to approve</h2>
          <ul class="bill-list">
            {b.proposals.map((q) => (
              <li>
                <span class="bill-main">
                  <strong>{name(q)}</strong>
                  <span>Proposal {q.number}</span>
                </span>
                <span class="bill-when">{q.valid_until ? `Valid until ${shortDate(q.valid_until)}` : ""}</span>
                <span class="bill-amount">{formatMoney(q.total_cents)}</span>
                <a class="btn btn-small" href={`/p/${q.token}`}>
                  Review
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {b.plans.length > 0 && (
        <section class="doc-section">
          <h2>Care plans</h2>
          <ul class="bill-list">
            {b.plans.map((m) => (
              <li>
                <span class="bill-main">
                  <strong>{m.name}</strong>
                  <span>
                    {name(m)} · {m.hours_included}h a month
                  </span>
                </span>
                <span class="bill-when">{m.status === "active" && m.current_period_end ? `Renews ${shortDate(m.current_period_end)}` : ""}</span>
                <span class="bill-amount">
                  {formatMoney(m.monthly_cents)}
                  <small>/mo</small>
                </span>
                {m.status === "pending" || m.status === "past_due" ? (
                  <a class="btn btn-small" href={`/m/${m.token}`}>
                    {m.status === "pending" ? "Start" : "Update card"}
                  </a>
                ) : (
                  <a class="btn btn-small btn-ghost" href={`/m/${m.token}`}>
                    {m.status === "active" ? "Manage" : "View"}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {later.length > 0 && (
        <section class="doc-section">
          <h2>Coming up</h2>
          <ul class="bill-list bill-list-quiet">
            {later.map((i) => (
              <li>
                <span class="bill-main">
                  <a href={`/i/${i.token}`}>{invoiceTitle(i)}</a>
                  <span>
                    {name(i)} · {i.number}
                  </span>
                </span>
                <span class="bill-when">When the phase starts</span>
                <span class="bill-amount">{formatMoney(i.amount_cents)}</span>
                <Pill tone="quiet">Scheduled</Pill>
              </li>
            ))}
          </ul>
        </section>
      )}

      {paid.length > 0 && (
        <section class="doc-section">
          <h2>Paid</h2>
          <ul class="bill-list bill-list-quiet">
            {paid.map((i) => (
              <li>
                <span class="bill-main">
                  <a href={`/i/${i.token}`}>{invoiceTitle(i)}</a>
                  <span>
                    {name(i)} · {i.number}
                  </span>
                </span>
                <span class="bill-when">{shortDate(i.paid_at)}</span>
                <span class="bill-amount">{formatMoney(i.amount_cents)}</span>
                <Pill tone="done">Paid</Pill>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
