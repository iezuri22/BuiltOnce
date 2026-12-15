import { Hono } from "hono";
import { raw } from "hono/html";
import type { Context } from "hono";
import type { AppEnv } from "../env";
import { notifyOwner } from "../lib/email";
import { clientBilling } from "../lib/portal";
import { scheduleTimeline } from "../lib/planning";
import {
  acceptQuote,
  activateMaintenance,
  declineQuote,
  logActivity,
  markInvoicePaid,
  recordMaintenancePayment,
  setMaintenanceStatus,
} from "../lib/services";
import type { Settings } from "../lib/settings";
import {
  StripeError,
  createBillingPortal,
  createInvoiceCheckout,
  createMaintenanceCheckout,
  retrieveCheckoutSession,
  stripeConfigured,
  verifyWebhookSignature,
  type StripeEvent,
} from "../lib/stripe";
import type { Invoice, MaintenanceLog, MaintenancePlan, ProjectWithClient, Quote, QuoteSnapshot } from "../lib/types";
import { formatDate, formatMoney, lines, nowIso, todayIso } from "../lib/util";
import { Head, Logo } from "../views/site";

export const portalRoutes = new Hono<AppEnv>();

function PortalLayout({ c, title, children }: { c: Context<AppEnv>; title: string; children: any }) {
  const s = c.get("settings");
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head
          meta={{
            title,
            description: `${title} from ${s.business_name}`,
            path: new URL(c.req.url).pathname,
            siteUrl: c.env.SITE_URL,
            settings: s,
            noindex: true,
          }}
        />
        <body class="portal">
          <header class="portal-header">
            <div class="wrap header-inner">
              <Logo />
              {c.get("clientUser") ? (
                <a class="btn btn-small btn-ghost" href="/portal">
                  Your portal
                </a>
              ) : (
                <span class="muted small">
                  Questions? <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
                </span>
              )}
            </div>
          </header>
          <main class="wrap portal-main">{children}</main>
          <footer class="portal-footer wrap muted small">
            {s.business_name} · {s.owner_name} · {new Date().getUTCFullYear()}
          </footer>
        </body>
      </html>
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const label: Record<string, string> = {
    draft: "Scheduled",
    open: "Due",
    paid: "Paid",
    void: "Canceled",
    sent: "Awaiting your approval",
    accepted: "Accepted",
    declined: "Declined",
    pending: "Not started",
    active: "Active",
    past_due: "Payment issue",
    paused: "Paused",
    canceled: "Canceled",
  };
  return <span class={`badge badge-${status}`}>{label[status] ?? status}</span>;
}

function Alert({ kind, children }: { kind: "ok" | "error" | "info"; children: any }) {
  return (
    <p class={`alert alert-${kind}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}

function PaymentInstructions({ settings }: { settings: Settings }) {
  return <p class="muted small">{settings.payment_instructions}</p>;
}

/* ---------------- Billing: one page per client, no sign-in ---------------- */

// For clients who'd rather not use the portal: everything they can pay or start, behind one unguessable link.
portalRoutes.get("/b/:token", async (c) => {
  const token = c.req.param("token");
  const db = c.env.DB;
  const client =
    token && token.length <= 64
      ? await db.prepare("SELECT id, name, company FROM clients WHERE billing_token = ?").bind(token).first<{ id: string; name: string; company: string | null }>()
      : null;
  if (!client) return c.notFound();
  const s = c.get("settings");
  const [b, portalUsers] = await Promise.all([
    clientBilling(db, client.id),
    db.prepare("SELECT COUNT(*) AS n FROM client_users WHERE client_id = ?").bind(client.id).first<{ n: number }>(),
  ]);
  const open = b.invoices.filter((i) => i.status === "open");
  const paid = b.invoices.filter((i) => i.status === "paid");
  const due = open.reduce((sum, i) => sum + i.amount_cents, 0);
  const today = todayIso();
  const org = client.company || client.name;
  const nothing = !b.invoices.length && !b.proposals.length && !b.plans.length;
  // Invoice descriptions often start with the project's name; the project is shown underneath instead.
  const short = (i: { description: string; project_name: string }) =>
    i.description.startsWith(`${i.project_name} — `) ? i.description.slice(i.project_name.length + 3) : i.description;
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");
  return c.html(
    <PortalLayout c={c} title={`Billing · ${org}`}>
      <section class="doc bill-doc">
        <div class="doc-head">
          <div>
            <p class="eyebrow">Billing</p>
            <h1>{org}</h1>
            <p class="muted">Invoices, proposals and care plans from {s.business_name}. Bookmark this page: it stays up to date.</p>
          </div>
          <div class="bill-total">
            <span>{due ? "Due now" : "Balance"}</span>
            <strong>{formatMoney(due)}</strong>
          </div>
        </div>

        {nothing && <p class="muted">Nothing here yet. When we send an invoice, a proposal or a care plan, it shows up on this page.</p>}

        {b.proposals.length > 0 && (
          <div class="doc-section">
            <h2>Proposals</h2>
            <ul class="bill-list">
              {b.proposals.map((q) => (
                <li>
                  <span class="bill-main">
                    <strong>Proposal {q.number}</strong>
                    <span class="muted small">
                      {q.project_name}
                      {q.valid_until ? ` · valid until ${formatDate(q.valid_until)}` : ""}
                    </span>
                  </span>
                  <span class="bill-amount">{formatMoney(q.total_cents)}</span>
                  <a class="btn btn-small" href={`/p/${q.token}`}>
                    Review
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {open.length > 0 && (
          <div class="doc-section">
            <h2>Due</h2>
            <ul class="bill-list">
              {open.map((i) => {
                const late = i.due_date && i.due_date < today;
                return (
                  <li>
                    <span class="bill-main">
                      <strong>
                        {i.number} · {short(i)}
                      </strong>
                      <span class="muted small">
                        {late ? <span class="bill-late">Overdue since {formatDate(i.due_date)}</span> : i.due_date ? `Due ${formatDate(i.due_date)}` : "Due now"} ·{" "}
                        {i.project_name}
                      </span>
                    </span>
                    <span class="bill-amount">{formatMoney(i.amount_cents)}</span>
                    <a class="btn btn-small" href={`/i/${i.token}`}>
                      Pay
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {b.plans.length > 0 && (
          <div class="doc-section">
            <h2>Care plans</h2>
            <ul class="bill-list">
              {b.plans.map((m) => (
                <li>
                  <span class="bill-main">
                    <strong>
                      {m.name} · {m.hours_included}h a month
                    </strong>
                    <span class="muted small">
                      {m.project_name}
                      {m.status === "active" && m.current_period_end ? ` · renews ${formatDate(m.current_period_end)}` : ""}
                    </span>
                  </span>
                  <span class="bill-amount">
                    {formatMoney(m.monthly_cents)}
                    <span class="muted small">/mo</span>
                  </span>
                  {m.status === "pending" ? (
                    <a class="btn btn-small" href={`/m/${m.token}`}>
                      Start
                    </a>
                  ) : m.status === "past_due" ? (
                    <a class="btn btn-small" href={`/m/${m.token}`}>
                      Fix payment
                    </a>
                  ) : (
                    <a class="btn btn-small btn-ghost" href={`/m/${m.token}`}>
                      {m.status === "active" ? "Manage" : "View"}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {paid.length > 0 && (
          <div class="doc-section">
            <h2>Paid</h2>
            <ul class="bill-list bill-list-quiet">
              {paid.map((i) => (
                <li>
                  <span class="bill-main">
                    <a href={`/i/${i.token}`}>
                      {i.number} · {short(i)}
                    </a>
                    <span class="muted small">
                      Paid {formatDate(i.paid_at)} · {i.project_name}
                    </span>
                  </span>
                  <span class="bill-amount">{formatMoney(i.amount_cents)}</span>
                  <StatusBadge status="paid" />
                </li>
              ))}
            </ul>
          </div>
        )}

        <div class="doc-section bill-foot">
          {open.length > 0 && <PaymentInstructions settings={s} />}
          <p class="muted small">
            {(portalUsers?.n ?? 0) > 0 ? (
              <>
                Your team also has a <a href="/portal/login">client portal</a> with timelines and requests.
              </>
            ) : (
              <>
                Want a client portal with your timeline and requests too? Just ask at <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>.
              </>
            )}
          </p>
        </div>
      </section>
    </PortalLayout>,
  );
});

/* ---------------- Proposal ---------------- */

async function loadQuote(c: Context<AppEnv>) {
  return c.env.DB.prepare("SELECT * FROM quotes WHERE token = ?").bind(c.req.param("token")).first<Quote>();
}

portalRoutes.get("/p/:token", async (c) => {
  const quote = await loadQuote(c);
  if (!quote || quote.status === "draft") return c.notFound();
  if (quote.status === "sent" && !quote.viewed_at) {
    await c.env.DB.prepare("UPDATE quotes SET viewed_at = ? WHERE id = ?").bind(nowIso(), quote.id).run();
    await logActivity(c.env.DB, quote.project_id, "quote", `Quote ${quote.number} opened by the client`);
  }
  return c.html(await proposalPage(c, quote, false));
});

/** The proposal document. Also used by the admin "Preview" for drafts (preview = true hides the accept form). */
export async function proposalPage(c: Context<AppEnv>, quote: Quote, preview: boolean) {
  const s = c.get("settings");
  const snap = JSON.parse(quote.snapshot_json) as QuoteSnapshot;
  const expired = quote.status === "sent" && quote.valid_until && quote.valid_until < todayIso();
  const timeline = scheduleTimeline(snap.phases, snap.start_date);
  const firstInvoice =
    quote.status === "accepted"
      ? await c.env.DB.prepare("SELECT * FROM invoices WHERE quote_id = ? AND status = 'open' ORDER BY number LIMIT 1").bind(quote.id).first<Invoice>()
      : null;
  const err = c.req.query("err");
  return (
    <PortalLayout c={c} title={`Proposal ${quote.number}`}>
      <section class="doc">
        <div class="doc-head">
          <div>
            <p class="eyebrow">
              Proposal {quote.number} · {formatDate(quote.sent_at ?? quote.created_at, "long")}
            </p>
            <h1>{snap.project_name}</h1>
            <p class="muted">
              Prepared for {snap.client_name}
              {snap.client_company ? `, ${snap.client_company}` : ""} by {s.owner_name}
            </p>
          </div>
          <StatusBadge status={expired ? "void" : quote.status} />
        </div>

        {preview && <Alert kind="info">Preview of draft {quote.number}. The client sees this page once you mark it sent.</Alert>}
        {err && <Alert kind="error">{err}</Alert>}
        {quote.status === "accepted" && (
          <Alert kind="ok">
            Accepted by {quote.accepted_name} on {formatDate(quote.accepted_at, "long")}. Thank you!{" "}
            {firstInvoice && (
              <a href={`/i/${firstInvoice.token}`}>
                Pay the first invoice ({formatMoney(firstInvoice.amount_cents)}) →
              </a>
            )}
          </Alert>
        )}
        {quote.status === "declined" && <Alert kind="info">This proposal was declined. If anything changes, just reply to our email.</Alert>}
        {quote.status === "void" && <Alert kind="info">This proposal has been replaced or withdrawn.</Alert>}
        {expired && <Alert kind="info">This proposal expired on {formatDate(quote.valid_until, "long")}. Email us and we'll refresh it.</Alert>}

        {quote.intro && (
          <div class="doc-section intro">
            {quote.intro.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => (
              <p>{p}</p>
            ))}
          </div>
        )}

        {(snap.summary || snap.goals.length > 0) && (
          <div class="doc-section">
            <h2>What we're building</h2>
            {snap.summary && <p>{snap.summary}</p>}
            {snap.goals.length > 0 && (
              <>
                <h3>Goals</h3>
                <ul class="checks">
                  {snap.goals.map((g) => (
                    <li>{g}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <div class="doc-section">
          <h2>Timeline</h2>
          <p class="muted">
            {formatDate(snap.start_date, "long")} → {formatDate(timeline.end, "long")} · about {Math.round((timeline.totalDays / 7) * 2) / 2} weeks
          </p>
          <div class="gantt" role="img" aria-label="Project timeline">
            {timeline.phases.map((t, i) => (
              <div class="gantt-row">
                <span class="gantt-label">
                  {i + 1}. {t.phase.name}
                </span>
                <span class="gantt-track">
                  <span class="gantt-bar" style={`left:${(t.offset * 100).toFixed(2)}%;width:${(t.width * 100).toFixed(2)}%`} />
                </span>
                <span class="gantt-dates muted">
                  {formatDate(t.start)} – {formatDate(t.end)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div class="doc-section">
          <h2>Phases & pricing</h2>
          <div class="phase-list">
            {snap.phases.map((p, i) => (
              <div class="phase-item">
                <div class="phase-item-head">
                  <h3>
                    <span class="phase-num">{i + 1}</span> {p.name}
                  </h3>
                  <span class="phase-price">{formatMoney(p.price_cents)}</span>
                </div>
                <p class="muted small">
                  {p.weeks} {p.weeks === 1 ? "week" : "weeks"} · {formatDate(timeline.phases[i]?.start)} – {formatDate(timeline.phases[i]?.end)}
                </p>
                {p.description && <p>{p.description}</p>}
                {p.deliverables.length > 0 && (
                  <ul class="deliverables">
                    {p.deliverables.map((d) => (
                      <li>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <div class="total-row">
            <span>Total</span>
            <strong>{formatMoney(quote.total_cents)}</strong>
          </div>
          <p class="muted small">
            You pay for each phase when it starts. Phase 1 ({formatMoney(snap.phases[0]?.price_cents ?? 0)}) is due on acceptance.
          </p>
        </div>

        {quote.terms && (
          <div class="doc-section">
            <h2>Terms</h2>
            <ul class="terms">
              {lines(quote.terms).map((t) => (
                <li>{t}</li>
              ))}
            </ul>
          </div>
        )}

        <div class="doc-section">
          <h2>After launch (optional)</h2>
          <p class="muted">Keep things secure, updated and improving with a monthly plan. You can decide later.</p>
          <div class="tier-mini">
            {s.maintenance_tiers.map((t) => (
              <div>
                <strong>{t.name}</strong> · {formatMoney(t.monthly_cents)}/mo
                <span class="muted small"> · {t.hours_included}h included</span>
              </div>
            ))}
          </div>
        </div>

        {preview && (
          <div class="doc-section accept-box">
            <h2>Accept this proposal</h2>
            <p class="muted">The client signs and accepts here.</p>
          </div>
        )}
        {!preview && quote.status === "sent" && !expired && (
          <div class="doc-section accept-box" id="accept">
            <h2>Accept this proposal</h2>
            <form method="post" action={`/p/${quote.token}/accept`} class="stack">
              <label>
                Type your full name to sign
                <input name="name" required autocomplete="name" />
              </label>
              <label class="check">
                <input type="checkbox" name="agree" value="yes" required /> I agree to the scope, timeline, pricing and terms above.
              </label>
              <button class="btn" type="submit">
                Accept and continue to payment
              </button>
            </form>
            <details class="decline">
              <summary>Not quite right?</summary>
              <form method="post" action={`/p/${quote.token}/decline`} class="stack">
                <label>
                  What would you change? <span class="opt">optional</span>
                  <textarea name="reason" rows={3} />
                </label>
                <button class="btn btn-ghost" type="submit">
                  Decline this version
                </button>
              </form>
            </details>
          </div>
        )}
      </section>
    </PortalLayout>
  );
}

portalRoutes.post("/p/:token/accept", async (c) => {
  const quote = await loadQuote(c);
  if (!quote) return c.notFound();
  const form = await c.req.parseBody();
  const name = String(form.name ?? "").trim().slice(0, 120);
  if (!name || form.agree !== "yes") {
    return c.redirect(`/p/${quote.token}?err=${encodeURIComponent("Please type your name and tick the box to accept.")}#accept`, 303);
  }
  if (quote.valid_until && quote.valid_until < todayIso()) return c.redirect(`/p/${quote.token}`, 303);
  try {
    const invoice = await acceptQuote(c.env.DB, c.get("settings"), quote, name);
    c.executionCtx.waitUntil(
      notifyOwner(c.env, `Proposal ${quote.number} accepted`, `${name} accepted ${quote.number} (${formatMoney(quote.total_cents)}).\n${c.env.SITE_URL}/admin/projects/${quote.project_id}`),
    );
    return c.redirect(`/i/${invoice.token}?welcome=1`, 303);
  } catch (err) {
    return c.redirect(`/p/${quote.token}?err=${encodeURIComponent(err instanceof Error ? err.message : "Something went wrong.")}`, 303);
  }
});

portalRoutes.post("/p/:token/decline", async (c) => {
  const quote = await loadQuote(c);
  if (!quote) return c.notFound();
  const form = await c.req.parseBody();
  const reason = String(form.reason ?? "").trim().slice(0, 2000);
  await declineQuote(c.env.DB, quote, reason);
  c.executionCtx.waitUntil(notifyOwner(c.env, `Proposal ${quote.number} declined`, reason || "No reason given."));
  return c.redirect(`/p/${quote.token}`, 303);
});

/* ---------------- Invoice ---------------- */

async function loadInvoice(c: Context<AppEnv>) {
  return c.env.DB.prepare("SELECT * FROM invoices WHERE token = ?").bind(c.req.param("token")).first<Invoice>();
}

function getProjectForPortal(db: D1Database, id: string) {
  return db
    .prepare(
      "SELECT p.*, c.name AS client_name, c.company AS client_company, c.email AS client_email FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = ?",
    )
    .bind(id)
    .first<ProjectWithClient>();
}

portalRoutes.get("/i/:token", async (c) => {
  const invoice = await loadInvoice(c);
  if (!invoice) return c.notFound();
  const s = c.get("settings");
  const project = await getProjectForPortal(c.env.DB, invoice.project_id);
  const { results: siblings } = await c.env.DB.prepare(
    "SELECT * FROM invoices WHERE project_id = ? AND status != 'void' ORDER BY number",
  )
    .bind(invoice.project_id)
    .all<Invoice>();
  const overdue = invoice.status === "open" && invoice.due_date && invoice.due_date < todayIso();
  const err = c.req.query("err");
  return c.html(
    <PortalLayout c={c} title={`Invoice ${invoice.number}`}>
      <section class="doc doc-narrow">
        {c.req.query("welcome") && <Alert kind="ok">Proposal accepted. Welcome aboard! Here's the first invoice to get started.</Alert>}
        {c.req.query("paid") && invoice.status === "paid" && <Alert kind="ok">Payment received. Thank you!</Alert>}
        {c.req.query("canceled") && <Alert kind="info">Payment was canceled. You can try again whenever you're ready.</Alert>}
        {err && <Alert kind="error">{err}</Alert>}
        <div class="doc-head">
          <div>
            <p class="eyebrow">Invoice {invoice.number}</p>
            <h1>{formatMoney(invoice.amount_cents)}</h1>
            <p class="muted">{invoice.description}</p>
          </div>
          <StatusBadge status={overdue ? "past_due" : invoice.status} />
        </div>
        <dl class="kv">
          <dt>Billed to</dt>
          <dd>
            {project?.client_name}
            {project?.client_company ? `, ${project.client_company}` : ""}
          </dd>
          <dt>From</dt>
          <dd>
            {s.business_name} ({s.owner_name})
          </dd>
          <dt>Issued</dt>
          <dd>{formatDate(invoice.created_at, "long")}</dd>
          {invoice.status === "open" && (
            <>
              <dt>Due</dt>
              <dd>{formatDate(invoice.due_date, "long")}</dd>
            </>
          )}
          {invoice.status === "paid" && (
            <>
              <dt>Paid</dt>
              <dd>{formatDate(invoice.paid_at, "long")}</dd>
            </>
          )}
        </dl>

        {invoice.status === "open" && (
          <div class="pay-box">
            {stripeConfigured(c.env) ? (
              <form method="post" action={`/i/${invoice.token}/pay`}>
                <button class="btn btn-block" type="submit">
                  Pay {formatMoney(invoice.amount_cents)} by card or bank
                </button>
              </form>
            ) : (
              <p>
                <strong>How to pay</strong>
              </p>
            )}
            <PaymentInstructions settings={s} />
          </div>
        )}
        {invoice.status === "draft" && <Alert kind="info">This invoice is scheduled for when its phase starts. Nothing is due yet.</Alert>}
        {invoice.status === "void" && <Alert kind="info">This invoice was canceled. Nothing is due.</Alert>}

        {(siblings?.length ?? 0) > 1 && (
          <div class="doc-section">
            <h2>Payment schedule</h2>
            <table class="table">
              <tbody>
                {siblings!.map((inv) => (
                  <tr class={inv.id === invoice.id ? "current" : ""}>
                    <td>{inv.description.replace(/^.*? — /, "")}</td>
                    <td class="num">{formatMoney(inv.amount_cents)}</td>
                    <td>{inv.status === "open" && inv.id !== invoice.id ? <a href={`/i/${inv.token}`}>Due — pay</a> : <StatusBadge status={inv.status} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PortalLayout>,
  );
});

portalRoutes.post("/i/:token/pay", async (c) => {
  const invoice = await loadInvoice(c);
  if (!invoice) return c.notFound();
  if (invoice.status !== "open" || !stripeConfigured(c.env)) return c.redirect(`/i/${invoice.token}`, 303);
  const project = await getProjectForPortal(c.env.DB, invoice.project_id);
  // Return to the host the client is on, so payment works before and after the domain moves.
  const base = new URL(c.req.url).origin;
  try {
    const session = await createInvoiceCheckout(c.env, {
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      description: invoice.description,
      amountCents: invoice.amount_cents,
      customerEmail: project?.client_email,
      successUrl: `${base}/i/${invoice.token}/paid?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${base}/i/${invoice.token}?canceled=1`,
    });
    await c.env.DB.prepare("UPDATE invoices SET stripe_session_id = ? WHERE id = ?").bind(session.id, invoice.id).run();
    if (!session.url) throw new StripeError("Stripe did not return a checkout link", 500);
    return c.redirect(session.url, 303);
  } catch (err) {
    console.error("checkout failed", err);
    return c.redirect(`/i/${invoice.token}?err=${encodeURIComponent("Online payment is unavailable right now. Please try again or use the instructions below.")}`, 303);
  }
});

portalRoutes.get("/i/:token/paid", async (c) => {
  const invoice = await loadInvoice(c);
  if (!invoice) return c.notFound();
  const sessionId = c.req.query("session_id");
  // The webhook is the source of truth; this just makes the page update instantly.
  if (sessionId && invoice.status === "open" && stripeConfigured(c.env)) {
    try {
      const session = await retrieveCheckoutSession(c.env, sessionId);
      if (session.payment_status === "paid" && session.metadata?.invoice_id === invoice.id) {
        await markInvoicePaid(c.env.DB, invoice, {
          method: "card",
          reference: session.payment_intent ?? session.id,
          amountCents: session.amount_total ?? invoice.amount_cents,
        });
      }
    } catch (err) {
      console.error("session lookup failed", err);
    }
  }
  return c.redirect(`/i/${invoice.token}?paid=1`, 303);
});

/* ---------------- Maintenance ---------------- */

async function loadPlan(c: Context<AppEnv>) {
  return c.env.DB.prepare("SELECT * FROM maintenance_plans WHERE token = ?").bind(c.req.param("token")).first<MaintenancePlan>();
}

portalRoutes.get("/m/:token", async (c) => {
  const plan = await loadPlan(c);
  if (!plan || plan.status === "draft") return c.notFound();
  const s = c.get("settings");
  const project = await getProjectForPortal(c.env.DB, plan.project_id);
  const { results: logs } = await c.env.DB.prepare("SELECT * FROM maintenance_logs WHERE plan_id = ? ORDER BY work_date DESC LIMIT 12")
    .bind(plan.id)
    .all<MaintenanceLog>();
  const month = todayIso().slice(0, 7);
  const usedThisMonth = (logs ?? []).filter((l) => l.work_date.startsWith(month)).reduce((sum, l) => sum + l.hours, 0);
  const err = c.req.query("err");
  return c.html(
    <PortalLayout c={c} title={`${plan.name} maintenance plan`}>
      <section class="doc doc-narrow">
        {c.req.query("welcome") && plan.status === "active" && <Alert kind="ok">You're all set. Your plan is active. Thank you!</Alert>}
        {err && <Alert kind="error">{err}</Alert>}
        <div class="doc-head">
          <div>
            <p class="eyebrow">Maintenance plan · {project?.name}</p>
            <h1>
              {plan.name} · {formatMoney(plan.monthly_cents)}
              <span class="muted">/mo</span>
            </h1>
            <p class="muted">Includes {plan.hours_included} hour{plan.hours_included === 1 ? "" : "s"} of work each month.</p>
          </div>
          <StatusBadge status={plan.status} />
        </div>
        <ul class="checks">
          {lines(plan.scope).map((x) => (
            <li>{x}</li>
          ))}
        </ul>

        {plan.status === "pending" && (
          <div class="pay-box">
            {stripeConfigured(c.env) ? (
              <form method="post" action={`/m/${plan.token}/subscribe`}>
                <button class="btn btn-block" type="submit">
                  Start plan · {formatMoney(plan.monthly_cents)}/month
                </button>
              </form>
            ) : (
              <p>
                <strong>To start this plan</strong>, reply to our email and we'll set up monthly billing.
              </p>
            )}
            <p class="muted small">Billed monthly. Cancel anytime; the plan runs to the end of the paid month.</p>
            <PaymentInstructions settings={s} />
          </div>
        )}

        {(plan.status === "active" || plan.status === "past_due" || plan.status === "paused") && (
          <div class="doc-section">
            <dl class="kv">
              <dt>Active since</dt>
              <dd>{formatDate(plan.started_at, "long")}</dd>
              {plan.current_period_end && (
                <>
                  <dt>Renews</dt>
                  <dd>{formatDate(plan.current_period_end, "long")}</dd>
                </>
              )}
              <dt>Hours this month</dt>
              <dd>
                {usedThisMonth} of {plan.hours_included}
              </dd>
            </dl>
            {plan.status === "past_due" && <Alert kind="error">The last payment didn't go through. Please update your card.</Alert>}
            {plan.stripe_customer_id && stripeConfigured(c.env) && (
              <form method="post" action={`/m/${plan.token}/manage`}>
                <button class="btn btn-ghost" type="submit">
                  Manage billing & card
                </button>
              </form>
            )}
          </div>
        )}
        {plan.status === "canceled" && <Alert kind="info">This plan was canceled on {formatDate(plan.canceled_at, "long")}.</Alert>}

        {(logs?.length ?? 0) > 0 && (
          <div class="doc-section">
            <h2>Recent work</h2>
            <table class="table">
              <tbody>
                {logs!.map((l) => (
                  <tr>
                    <td class="nowrap">{formatDate(l.work_date)}</td>
                    <td>{l.description}</td>
                    <td class="num">{l.hours}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PortalLayout>,
  );
});

portalRoutes.post("/m/:token/subscribe", async (c) => {
  const plan = await loadPlan(c);
  if (!plan) return c.notFound();
  if (plan.status !== "pending" || !stripeConfigured(c.env)) return c.redirect(`/m/${plan.token}`, 303);
  const project = await getProjectForPortal(c.env.DB, plan.project_id);
  // Return to the host the client is on, so payment works before and after the domain moves.
  const base = new URL(c.req.url).origin;
  try {
    const session = await createMaintenanceCheckout(c.env, {
      planId: plan.id,
      planName: `${plan.name} maintenance — ${project?.name ?? "project"}`,
      monthlyCents: plan.monthly_cents,
      customerEmail: project?.client_email,
      successUrl: `${base}/m/${plan.token}/active?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${base}/m/${plan.token}`,
    });
    if (!session.url) throw new StripeError("Stripe did not return a checkout link", 500);
    return c.redirect(session.url, 303);
  } catch (err) {
    console.error("subscription checkout failed", err);
    return c.redirect(`/m/${plan.token}?err=${encodeURIComponent("Online signup is unavailable right now. Please reply to our email instead.")}`, 303);
  }
});

portalRoutes.get("/m/:token/active", async (c) => {
  const plan = await loadPlan(c);
  if (!plan) return c.notFound();
  const sessionId = c.req.query("session_id");
  if (sessionId && plan.status === "pending" && stripeConfigured(c.env)) {
    try {
      const session = await retrieveCheckoutSession(c.env, sessionId);
      if (session.status === "complete" && session.metadata?.plan_id === plan.id) {
        await activateMaintenance(c.env.DB, plan, { customerId: session.customer, subscriptionId: session.subscription });
      }
    } catch (err) {
      console.error("session lookup failed", err);
    }
  }
  return c.redirect(`/m/${plan.token}?welcome=1`, 303);
});

portalRoutes.post("/m/:token/manage", async (c) => {
  const plan = await loadPlan(c);
  if (!plan) return c.notFound();
  if (!plan.stripe_customer_id || !stripeConfigured(c.env)) return c.redirect(`/m/${plan.token}`, 303);
  try {
    const portal = await createBillingPortal(c.env, plan.stripe_customer_id, `${new URL(c.req.url).origin}/m/${plan.token}`);
    return c.redirect(portal.url, 303);
  } catch (err) {
    console.error("billing portal failed", err);
    return c.redirect(`/m/${plan.token}?err=${encodeURIComponent("Billing management is unavailable right now. Please email us.")}`, 303);
  }
});

/* ---------------- Stripe webhook ---------------- */

function isoFromUnix(sec: unknown): string | null {
  return typeof sec === "number" ? new Date(sec * 1000).toISOString().replace(/\.\d{3}Z$/, "Z") : null;
}

const SUB_STATUS: Record<string, MaintenancePlan["status"]> = {
  active: "active",
  trialing: "active",
  past_due: "past_due",
  unpaid: "past_due",
  paused: "paused",
  canceled: "canceled",
  incomplete_expired: "canceled",
};

async function planForSubscription(db: D1Database, subscriptionId: string | null | undefined, planId: string | null | undefined) {
  if (subscriptionId) {
    const bySub = await db.prepare("SELECT * FROM maintenance_plans WHERE stripe_subscription_id = ?").bind(subscriptionId).first<MaintenancePlan>();
    if (bySub) return bySub;
  }
  if (planId) return db.prepare("SELECT * FROM maintenance_plans WHERE id = ?").bind(planId).first<MaintenancePlan>();
  return null;
}

portalRoutes.post("/api/stripe/webhook", async (c) => {
  const secret = c.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return c.json({ error: "webhook not configured" }, 503);
  const payload = await c.req.text();
  const ok = await verifyWebhookSignature(payload, c.req.header("stripe-signature"), secret);
  if (!ok) return c.json({ error: "invalid signature" }, 400);
  const event = JSON.parse(payload) as StripeEvent;
  const obj = event.data.object;
  const db = c.env.DB;

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      if (obj.metadata?.kind === "invoice" && obj.metadata?.invoice_id) {
        if (obj.payment_status !== "paid") break;
        const invoice = await db.prepare("SELECT * FROM invoices WHERE id = ?").bind(obj.metadata.invoice_id).first<Invoice>();
        if (invoice) {
          const changed = await markInvoicePaid(db, invoice, {
            method: "card",
            reference: obj.payment_intent ?? obj.id,
            amountCents: obj.amount_total ?? invoice.amount_cents,
          });
          if (changed) c.executionCtx.waitUntil(notifyOwner(c.env, `Paid: ${invoice.number}`, `${formatMoney(invoice.amount_cents)} — ${invoice.description}`));
        }
      } else if (obj.metadata?.kind === "maintenance" && obj.metadata?.plan_id) {
        const plan = await db.prepare("SELECT * FROM maintenance_plans WHERE id = ?").bind(obj.metadata.plan_id).first<MaintenancePlan>();
        if (plan) {
          await activateMaintenance(db, plan, { customerId: obj.customer, subscriptionId: obj.subscription });
          if (plan.status !== "active") c.executionCtx.waitUntil(notifyOwner(c.env, `New maintenance plan: ${plan.name}`, `${formatMoney(plan.monthly_cents)}/month`));
        }
      }
      break;
    }
    case "invoice.paid": {
      const subscriptionId = obj.subscription ?? obj.parent?.subscription_details?.subscription ?? null;
      const planId = obj.parent?.subscription_details?.metadata?.plan_id ?? obj.subscription_details?.metadata?.plan_id ?? null;
      if (!subscriptionId && !planId) break;
      const plan = await planForSubscription(db, subscriptionId, planId);
      if (!plan) break;
      const periodEnd = isoFromUnix(obj.lines?.data?.[0]?.period?.end ?? obj.period_end);
      if (plan.status !== "active") {
        await activateMaintenance(db, plan, { customerId: obj.customer, subscriptionId, periodEnd });
      } else if (periodEnd) {
        await db.prepare("UPDATE maintenance_plans SET current_period_end = ? WHERE id = ?").bind(periodEnd, plan.id).run();
      }
      if ((obj.amount_paid ?? 0) > 0) {
        await recordMaintenancePayment(db, plan, {
          amountCents: obj.amount_paid,
          method: "card",
          reference: obj.id,
          paidAt: isoFromUnix(obj.status_transitions?.paid_at) ?? nowIso(),
        });
      }
      break;
    }
    case "invoice.payment_failed": {
      const subscriptionId = obj.subscription ?? obj.parent?.subscription_details?.subscription ?? null;
      const plan = await planForSubscription(db, subscriptionId, obj.parent?.subscription_details?.metadata?.plan_id);
      if (plan && plan.status === "active") {
        await setMaintenanceStatus(db, plan, "past_due");
        c.executionCtx.waitUntil(notifyOwner(c.env, `Payment failed: ${plan.name} maintenance`, `Stripe will retry automatically.`));
      }
      break;
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const plan = await planForSubscription(db, obj.id, obj.metadata?.plan_id);
      if (!plan) break;
      const status = event.type === "customer.subscription.deleted" ? "canceled" : SUB_STATUS[obj.status] ?? plan.status;
      const periodEnd = isoFromUnix(obj.current_period_end ?? obj.items?.data?.[0]?.current_period_end);
      if (periodEnd) await db.prepare("UPDATE maintenance_plans SET current_period_end = ? WHERE id = ?").bind(periodEnd, plan.id).run();
      if (status === "active" && plan.status !== "active") {
        await activateMaintenance(db, plan, { customerId: obj.customer, subscriptionId: obj.id, periodEnd });
      } else if (status !== plan.status) {
        await setMaintenanceStatus(db, plan, status);
      }
      break;
    }
  }
  return c.json({ received: true });
});
