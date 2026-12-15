import "server-only";
import type Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStripe } from "./stripe";

const { payments, phases, maintenancePlans, projects, clients } = schema;

/** Reuse one Stripe customer per client. */
export async function stripeCustomerFor(clientId: number) {
  const db = await getDb();
  const [c] = await db.select().from(clients).where(eq(clients.id, clientId));
  if (c.stripeCustomerId) return c.stripeCustomerId;
  const customer = await getStripe().customers.create({
    name: c.company ?? c.name,
    email: c.email ?? undefined,
    metadata: { clientId: String(c.id) },
  });
  await db.update(clients).set({ stripeCustomerId: customer.id }).where(eq(clients.id, c.id));
  return customer.id;
}

/** Idempotent: safe to call from the webhook and from the success redirect. */
export async function fulfillCheckout(session: Stripe.Checkout.Session) {
  const db = await getDb();
  const kind = session.metadata?.kind;
  if (kind === "phase") {
    if (session.payment_status !== "paid") return; // e.g. bank transfer still processing
    const phaseId = Number(session.metadata?.phaseId);
    const [existing] = await db.select().from(payments).where(eq(payments.stripeSessionId, session.id));
    if (existing?.status === "paid") return;
    if (existing) {
      await db.update(payments).set({ status: "paid", paidAt: new Date(), amountCents: session.amount_total ?? existing.amountCents }).where(eq(payments.id, existing.id));
    } else {
      await db.insert(payments).values({
        projectId: Number(session.metadata?.projectId),
        phaseId,
        kind: "phase",
        amountCents: session.amount_total ?? 0,
        status: "paid",
        stripeSessionId: session.id,
        paidAt: new Date(),
      });
    }
    await db.update(phases).set({ paymentStatus: "paid" }).where(eq(phases.id, phaseId));
  }
  if (kind === "maintenance") {
    const id = Number(session.metadata?.maintenanceId);
    const sub = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    const [m] = await db.select().from(maintenancePlans).where(eq(maintenancePlans.id, id));
    if (!m || (m.status === "active" && m.stripeSubscriptionId)) return;
    await db
      .update(maintenancePlans)
      .set({ status: "active", stripeSubscriptionId: sub ?? null, startedAt: m.startedAt ?? new Date(), canceledAt: null })
      .where(eq(maintenancePlans.id, id));
    await db.update(projects).set({ status: "maintenance" }).where(eq(projects.id, m.projectId));
  }
}

function subscriptionIdOf(invoice: Stripe.Invoice) {
  const s = invoice.parent?.subscription_details?.subscription;
  return typeof s === "string" ? s : s?.id;
}

export async function recordInvoicePaid(invoice: Stripe.Invoice) {
  const subId = subscriptionIdOf(invoice);
  if (!subId) return;
  const db = await getDb();
  let [m] = await db.select().from(maintenancePlans).where(eq(maintenancePlans.stripeSubscriptionId, subId));
  if (!m) {
    // The first invoice can arrive before checkout.session.completed links the subscription.
    const metaId = Number(invoice.parent?.subscription_details?.metadata?.maintenanceId);
    if (!metaId) return;
    [m] = await db.select().from(maintenancePlans).where(eq(maintenancePlans.id, metaId));
    if (!m) return;
    await db
      .update(maintenancePlans)
      .set({ stripeSubscriptionId: subId, startedAt: m.startedAt ?? new Date() })
      .where(eq(maintenancePlans.id, m.id));
    await db.update(projects).set({ status: "maintenance" }).where(eq(projects.id, m.projectId));
  }
  const [dupe] = await db.select().from(payments).where(and(eq(payments.stripeInvoiceId, invoice.id!), eq(payments.status, "paid")));
  if (!dupe) {
    await db.insert(payments).values({
      projectId: m.projectId,
      maintenanceId: m.id,
      kind: "maintenance",
      amountCents: invoice.amount_paid,
      status: "paid",
      stripeInvoiceId: invoice.id,
      paidAt: new Date(),
      note: `${m.tier} plan`,
    });
  }
  if (m.status !== "active") await db.update(maintenancePlans).set({ status: "active" }).where(eq(maintenancePlans.id, m.id));
}

export async function setSubscriptionStatus(subId: string, status: "past_due" | "canceled" | "active") {
  const db = await getDb();
  await db
    .update(maintenancePlans)
    .set({ status, canceledAt: status === "canceled" ? new Date() : null })
    .where(eq(maintenancePlans.stripeSubscriptionId, subId));
}

export async function handleInvoiceFailed(invoice: Stripe.Invoice) {
  const subId = subscriptionIdOf(invoice);
  if (subId) await setSubscriptionStatus(subId, "past_due");
}
