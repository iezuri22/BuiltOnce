import { nextMonday, priceFor } from "./planning";
import { parseStoredRequirements } from "./requirements";
import type { Settings } from "./settings";
import type {
  Client,
  Invoice,
  MaintenancePlan,
  Phase,
  PhaseStatus,
  Project,
  ProjectWithClient,
  Quote,
  QuoteSnapshot,
} from "./types";
import { addDays, nowIso, randomId, randomToken, todayIso } from "./util";

/* ---------------- Reads ---------------- */

export function getProject(db: D1Database, id: string) {
  return db
    .prepare(
      `SELECT p.*, c.name AS client_name, c.company AS client_company, c.email AS client_email
       FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = ?`,
    )
    .bind(id)
    .first<ProjectWithClient>();
}

export function getClient(db: D1Database, id: string) {
  return db.prepare("SELECT * FROM clients WHERE id = ?").bind(id).first<Client>();
}

export async function getPhases(db: D1Database, projectId: string): Promise<Phase[]> {
  const { results } = await db
    .prepare("SELECT * FROM phases WHERE project_id = ? ORDER BY position")
    .bind(projectId)
    .all<Phase>();
  return results ?? [];
}

/* ---------------- Activity ---------------- */

export async function logActivity(db: D1Database, projectId: string | null, kind: string, message: string) {
  await db.prepare("INSERT INTO activity (project_id, kind, message) VALUES (?, ?, ?)").bind(projectId, kind, message).run();
}

/* ---------------- Numbering ---------------- */

export async function nextNumber(db: D1Database, table: "invoices" | "quotes", prefix: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const like = `${prefix}-${year}-%`;
  const row = await db
    .prepare(`SELECT MAX(CAST(substr(number, ${prefix.length + 7}) AS INTEGER)) AS n FROM ${table} WHERE number LIKE ?`)
    .bind(like)
    .first<{ n: number | null }>();
  const n = (row?.n ?? 0) + 1;
  return `${prefix}-${year}-${String(n).padStart(3, "0")}`;
}

/* ---------------- Clients & projects ---------------- */

export async function findOrCreateClient(
  db: D1Database,
  input: { name: string; email?: string | null; company?: string | null; phone?: string | null; website?: string | null; source?: string | null },
): Promise<Client> {
  const email = input.email?.trim().toLowerCase() || null;
  if (email) {
    const existing = await db.prepare("SELECT * FROM clients WHERE lower(email) = ?").bind(email).first<Client>();
    if (existing) {
      await db
        .prepare(
          `UPDATE clients SET company = COALESCE(company, ?), phone = COALESCE(phone, ?), website = COALESCE(website, ?), updated_at = ? WHERE id = ?`,
        )
        .bind(input.company || null, input.phone || null, input.website || null, nowIso(), existing.id)
        .run();
      return existing;
    }
  }
  const id = randomId();
  await db
    .prepare("INSERT INTO clients (id, name, company, email, phone, website, source) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, input.name.trim(), input.company || null, email, input.phone || null, input.website || null, input.source || null)
    .run();
  return (await getClient(db, id))!;
}

export async function createProject(
  db: D1Database,
  input: {
    clientId: string;
    name: string;
    type: string;
    status?: string;
    summary?: string | null;
    budget?: string | null;
    desiredTimeline?: string | null;
  },
): Promise<string> {
  const id = randomId();
  await db
    .prepare(
      "INSERT INTO projects (id, client_id, name, type, status, summary, budget, desired_timeline) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, input.clientId, input.name, input.type, input.status ?? "inquiry", input.summary ?? null, input.budget ?? null, input.desiredTimeline ?? null)
    .run();
  return id;
}

export async function touchProject(db: D1Database, id: string) {
  await db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").bind(nowIso(), id).run();
}

/* ---------------- Phases ---------------- */

export interface PhaseInput {
  id?: string;
  name: string;
  description: string;
  deliverables: string;
  weeks: number;
  hours: number;
  price_cents: number;
  status?: PhaseStatus;
}

/** Replace a project's phases, keeping ids (and statuses) of phases that still exist. */
export async function savePhases(db: D1Database, projectId: string, inputs: PhaseInput[]) {
  const existing = await getPhases(db, projectId);
  const keep = new Map(existing.map((p) => [p.id, p]));
  const stmts: D1PreparedStatement[] = [];
  const keptIds = new Set<string>();
  inputs.forEach((p, i) => {
    const prior = p.id ? keep.get(p.id) : undefined;
    if (prior) {
      keptIds.add(prior.id);
      stmts.push(
        db
          .prepare(
            "UPDATE phases SET position = ?, name = ?, description = ?, deliverables = ?, weeks = ?, hours = ?, price_cents = ?, status = ? WHERE id = ?",
          )
          .bind(i, p.name, p.description, p.deliverables, p.weeks, p.hours, p.price_cents, p.status ?? prior.status, prior.id),
      );
    } else {
      stmts.push(
        db
          .prepare(
            "INSERT INTO phases (id, project_id, position, name, description, deliverables, weeks, hours, price_cents, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(randomId(), projectId, i, p.name, p.description, p.deliverables, p.weeks, p.hours, p.price_cents, p.status ?? "planned"),
      );
    }
  });
  for (const old of existing) {
    if (!keptIds.has(old.id)) stmts.push(db.prepare("DELETE FROM phases WHERE id = ?").bind(old.id));
  }
  stmts.push(db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").bind(nowIso(), projectId));
  await db.batch(stmts);
}

export function phaseInputsFromDrafts(
  drafts: { name: string; description: string; deliverables: string[]; weeks: number; hours: number }[],
  rateCents: number,
): PhaseInput[] {
  return drafts.map((d) => ({
    name: d.name.trim(),
    description: d.description.trim(),
    deliverables: d.deliverables.map((x) => x.trim()).filter(Boolean).join("\n"),
    weeks: Math.max(0.5, Math.round(d.weeks * 2) / 2),
    hours: Math.max(0, Math.round(d.hours)),
    price_cents: priceFor(Math.max(0, d.hours), rateCents),
  }));
}

export async function setPhaseStatus(db: D1Database, settings: Settings, phase: Phase, status: PhaseStatus) {
  await db.prepare("UPDATE phases SET status = ? WHERE id = ?").bind(status, phase.id).run();
  if (status === "in_progress") {
    // Phase-start billing: open this phase's scheduled invoice.
    const inv = await db
      .prepare("SELECT * FROM invoices WHERE phase_id = ? AND status = 'draft' ORDER BY created_at LIMIT 1")
      .bind(phase.id)
      .first<Invoice>();
    if (inv) await openInvoice(db, settings, inv);
  }
  const phases = await getPhases(db, phase.project_id);
  if (phases.length && phases.every((p) => p.status === "done")) {
    await db
      .prepare(
        `UPDATE projects SET status = CASE WHEN EXISTS (SELECT 1 FROM maintenance_plans WHERE project_id = projects.id AND status IN ('active', 'past_due'))
         THEN 'maintenance' ELSE 'complete' END, updated_at = ? WHERE id = ? AND status IN ('active', 'proposal', 'discovery')`,
      )
      .bind(nowIso(), phase.project_id)
      .run();
  }
  await logActivity(db, phase.project_id, "phase", `Phase “${phase.name}” marked ${status.replace("_", " ")}`);
}

/* ---------------- Quotes ---------------- */

export async function createQuote(
  db: D1Database,
  settings: Settings,
  project: ProjectWithClient,
  intro: string,
): Promise<Quote> {
  const phases = await getPhases(db, project.id);
  if (!phases.length) throw new Error("Add at least one phase before creating a quote.");
  const req = parseStoredRequirements(project.requirements_json);
  const snapshot: QuoteSnapshot = {
    project_name: project.name,
    project_type: project.type,
    client_name: project.client_name,
    client_company: project.client_company,
    client_email: project.client_email,
    // The brief's summary is the cleaned-up version; the project summary is often the raw first line of the intake.
    summary: req?.summary || project.summary || "",
    goals: req?.goals ?? [],
    phases: phases.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description ?? "",
      deliverables: (p.deliverables ?? "").split("\n").map((d) => d.trim()).filter(Boolean),
      weeks: p.weeks,
      hours: p.hours,
      price_cents: p.price_cents,
    })),
    start_date: project.start_date || nextMonday(addDays(todayIso(), 7)),
    rate_cents: project.hourly_rate_cents ?? settings.hourly_rate_cents,
  };
  const total = phases.reduce((s, p) => s + p.price_cents, 0);
  const id = randomId();
  const number = await nextNumber(db, "quotes", "Q");
  await db
    .prepare(
      "INSERT INTO quotes (id, project_id, number, status, token, intro, terms, total_cents, valid_until, snapshot_json) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, project.id, number, randomToken(), intro, settings.quote_terms, total, addDays(todayIso(), settings.quote_valid_days), JSON.stringify(snapshot))
    .run();
  await logActivity(db, project.id, "quote", `Quote ${number} drafted`);
  return (await db.prepare("SELECT * FROM quotes WHERE id = ?").bind(id).first<Quote>())!;
}

export async function markQuoteSent(db: D1Database, quote: Quote) {
  await db.batch([
    db.prepare("UPDATE quotes SET status = 'sent', sent_at = COALESCE(sent_at, ?) WHERE id = ? AND status IN ('draft', 'sent')").bind(nowIso(), quote.id),
    db
      .prepare("UPDATE projects SET status = 'proposal', updated_at = ? WHERE id = ? AND status IN ('inquiry', 'discovery')")
      .bind(nowIso(), quote.project_id),
  ]);
  await logActivity(db, quote.project_id, "quote", `Quote ${quote.number} sent`);
}

/**
 * Client accepts: lock the quote, create one invoice per phase (first one due now,
 * the rest scheduled for when their phase starts), and move the project to active.
 */
export async function acceptQuote(db: D1Database, settings: Settings, quote: Quote, signedName: string): Promise<Invoice> {
  if (quote.status !== "sent" && quote.status !== "draft") throw new Error("This proposal can no longer be accepted.");
  const snapshot = JSON.parse(quote.snapshot_json) as QuoteSnapshot;
  const now = nowIso();
  const today = todayIso();
  const stmts: D1PreparedStatement[] = [
    db.prepare("UPDATE quotes SET status = 'accepted', accepted_at = ?, accepted_name = ? WHERE id = ?").bind(now, signedName, quote.id),
    db.prepare("UPDATE quotes SET status = 'void' WHERE project_id = ? AND id != ? AND status IN ('draft', 'sent')").bind(quote.project_id, quote.id),
    db
      .prepare("UPDATE projects SET status = 'active', start_date = COALESCE(start_date, ?), updated_at = ? WHERE id = ?")
      .bind(snapshot.start_date, now, quote.project_id),
  ];
  const year = new Date().getUTCFullYear();
  const base = await nextNumber(db, "invoices", "INV");
  let seq = Number(base.split("-").pop());
  const invoiceIds: string[] = [];
  snapshot.phases.forEach((phase, i) => {
    const id = randomId();
    invoiceIds.push(id);
    const first = i === 0;
    stmts.push(
      db
        .prepare(
          "INSERT INTO invoices (id, project_id, quote_id, phase_id, number, description, amount_cents, status, due_date, token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          id,
          quote.project_id,
          quote.id,
          phase.id,
          `INV-${year}-${String(seq++).padStart(3, "0")}`,
          `${snapshot.project_name} — Phase ${i + 1}: ${phase.name}`,
          phase.price_cents,
          first ? "open" : "draft",
          first ? today : null,
          randomToken(),
        ),
    );
  });
  if (snapshot.phases[0]) {
    stmts.push(db.prepare("UPDATE phases SET status = 'in_progress' WHERE id = ? AND status = 'planned'").bind(snapshot.phases[0].id));
  }
  await db.batch(stmts);
  await logActivity(db, quote.project_id, "quote", `Quote ${quote.number} accepted by ${signedName}`);
  return (await db.prepare("SELECT * FROM invoices WHERE id = ?").bind(invoiceIds[0]).first<Invoice>())!;
}

export async function declineQuote(db: D1Database, quote: Quote, reason: string) {
  await db
    .prepare("UPDATE quotes SET status = 'declined', declined_at = ?, decline_reason = ? WHERE id = ? AND status IN ('draft', 'sent')")
    .bind(nowIso(), reason || null, quote.id)
    .run();
  await logActivity(db, quote.project_id, "quote", `Quote ${quote.number} declined${reason ? `: ${reason}` : ""}`);
}

/* ---------------- Invoices & payments ---------------- */

export async function createInvoice(
  db: D1Database,
  settings: Settings,
  input: { projectId: string; description: string; amountCents: number; open: boolean },
): Promise<Invoice> {
  const id = randomId();
  const number = await nextNumber(db, "invoices", "INV");
  await db
    .prepare(
      "INSERT INTO invoices (id, project_id, number, description, amount_cents, status, due_date, token) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      id,
      input.projectId,
      number,
      input.description,
      input.amountCents,
      input.open ? "open" : "draft",
      input.open ? addDays(todayIso(), settings.payment_terms_days) : null,
      randomToken(),
    )
    .run();
  await logActivity(db, input.projectId, "invoice", `Invoice ${number} created`);
  return (await db.prepare("SELECT * FROM invoices WHERE id = ?").bind(id).first<Invoice>())!;
}

export async function openInvoice(db: D1Database, settings: Settings, invoice: Invoice) {
  if (invoice.status !== "draft") return;
  await db
    .prepare("UPDATE invoices SET status = 'open', due_date = ? WHERE id = ? AND status = 'draft'")
    .bind(addDays(todayIso(), settings.payment_terms_days), invoice.id)
    .run();
  await logActivity(db, invoice.project_id, "invoice", `Invoice ${invoice.number} opened`);
}

/** Idempotent: a second call (e.g. a webhook retry) does nothing. */
export async function markInvoicePaid(
  db: D1Database,
  invoice: Invoice,
  input: { method: string; reference?: string | null; amountCents?: number; paidAt?: string },
): Promise<boolean> {
  const paidAt = input.paidAt ?? nowIso();
  const res = await db
    .prepare("UPDATE invoices SET status = 'paid', paid_at = ?, paid_method = ? WHERE id = ? AND status IN ('open', 'draft')")
    .bind(paidAt, input.method, invoice.id)
    .run();
  if (!res.meta.changes) return false;
  await db
    .prepare(
      "INSERT OR IGNORE INTO payments (id, project_id, invoice_id, amount_cents, method, reference, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(randomId(), invoice.project_id, invoice.id, input.amountCents ?? invoice.amount_cents, input.method, input.reference ?? null, paidAt)
    .run();
  await logActivity(db, invoice.project_id, "payment", `Invoice ${invoice.number} paid (${input.method})`);
  return true;
}

export async function voidInvoice(db: D1Database, invoice: Invoice) {
  await db.prepare("UPDATE invoices SET status = 'void' WHERE id = ? AND status != 'paid'").bind(invoice.id).run();
  await logActivity(db, invoice.project_id, "invoice", `Invoice ${invoice.number} voided`);
}

/* ---------------- Maintenance ---------------- */

export async function createMaintenancePlan(
  db: D1Database,
  input: { projectId: string; tier: string; name: string; monthlyCents: number; hoursIncluded: number; scope: string },
): Promise<MaintenancePlan> {
  const id = randomId();
  await db
    .prepare(
      "INSERT INTO maintenance_plans (id, project_id, tier, name, monthly_cents, hours_included, scope, status, token) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)",
    )
    .bind(id, input.projectId, input.tier, input.name, input.monthlyCents, input.hoursIncluded, input.scope, randomToken())
    .run();
  await logActivity(db, input.projectId, "maintenance", `Maintenance plan “${input.name}” offered`);
  return (await db.prepare("SELECT * FROM maintenance_plans WHERE id = ?").bind(id).first<MaintenancePlan>())!;
}

export async function activateMaintenance(
  db: D1Database,
  plan: MaintenancePlan,
  input: { customerId?: string | null; subscriptionId?: string | null; periodEnd?: string | null },
) {
  const now = nowIso();
  await db.batch([
    db
      .prepare(
        `UPDATE maintenance_plans SET status = 'active', started_at = COALESCE(started_at, ?), canceled_at = NULL,
         stripe_customer_id = COALESCE(?, stripe_customer_id), stripe_subscription_id = COALESCE(?, stripe_subscription_id),
         current_period_end = COALESCE(?, current_period_end) WHERE id = ?`,
      )
      .bind(now, input.customerId ?? null, input.subscriptionId ?? null, input.periodEnd ?? null, plan.id),
    // A plan that starts mid-build doesn't end the build: the project moves to maintenance when its phases are done.
    db
      .prepare("UPDATE projects SET status = 'maintenance', updated_at = ? WHERE id = ? AND status NOT IN ('lost', 'active', 'proposal')")
      .bind(now, plan.project_id),
  ]);
  if (plan.status !== "active") await logActivity(db, plan.project_id, "maintenance", `Maintenance plan “${plan.name}” is active`);
}

export async function setMaintenanceStatus(db: D1Database, plan: MaintenancePlan, status: MaintenancePlan["status"]) {
  await db
    .prepare("UPDATE maintenance_plans SET status = ?, canceled_at = CASE WHEN ? = 'canceled' THEN ? ELSE canceled_at END WHERE id = ?")
    .bind(status, status, nowIso(), plan.id)
    .run();
  if (status === "canceled") {
    await db
      .prepare("UPDATE projects SET status = 'complete', updated_at = ? WHERE id = ? AND status = 'maintenance' AND NOT EXISTS (SELECT 1 FROM maintenance_plans WHERE project_id = ? AND status IN ('active', 'past_due') AND id != ?)")
      .bind(nowIso(), plan.project_id, plan.project_id, plan.id)
      .run();
  }
  if (status !== plan.status) await logActivity(db, plan.project_id, "maintenance", `Maintenance plan “${plan.name}” ${status.replace("_", " ")}`);
}

export async function recordMaintenancePayment(
  db: D1Database,
  plan: MaintenancePlan,
  input: { amountCents: number; method: string; reference?: string | null; paidAt?: string },
): Promise<boolean> {
  const res = await db
    .prepare(
      "INSERT OR IGNORE INTO payments (id, project_id, plan_id, amount_cents, method, reference, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(randomId(), plan.project_id, plan.id, input.amountCents, input.method, input.reference ?? null, input.paidAt ?? nowIso())
    .run();
  if (res.meta.changes) await logActivity(db, plan.project_id, "payment", `Maintenance payment received for “${plan.name}”`);
  return Boolean(res.meta.changes);
}

/* ---------------- Misc ---------------- */

export function effectiveRate(project: Pick<Project, "hourly_rate_cents">, settings: Settings): number {
  return project.hourly_rate_cents ?? settings.hourly_rate_cents;
}
