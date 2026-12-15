"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStripe, stripeEnabled } from "@/lib/stripe";
import { stripeCustomerFor } from "@/lib/billing";
import { notifyOwner } from "@/lib/notify";
import { site } from "@/lib/site";

const { projects, phases, payments, maintenancePlans } = schema;

async function projectByToken(token: string) {
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.shareToken, token));
  return p;
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : site.url;
}

export type AcceptState = { ok: boolean; error?: string };

export async function acceptProposal(token: string, _: AcceptState, form: FormData): Promise<AcceptState> {
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Type your full name to accept." };
  if (form.get("agree") !== "on") return { ok: false, error: "Please confirm you agree to the terms." };
  const p = await projectByToken(token);
  if (!p || p.quoteStatus !== "sent") return { ok: false, error: "This proposal can't be accepted right now." };
  const db = await getDb();
  await db
    .update(projects)
    .set({ quoteStatus: "accepted", acceptedAt: new Date(), acceptedBy: name, status: "active" })
    .where(eq(projects.id, p.id));
  await notifyOwner(`Proposal accepted: ${p.name}`, `${name} accepted "${p.name}".\n\n${site.url}/admin/projects/${p.id}`);
  revalidatePath(`/p/${token}`);
  return { ok: true };
}

export async function payPhase(token: string, phaseId: number) {
  if (!stripeEnabled()) throw new Error("Online payment isn't set up yet.");
  const p = await projectByToken(token);
  if (!p || p.quoteStatus !== "accepted") throw new Error("Accept the proposal before paying.");
  const db = await getDb();
  const [ph] = await db.select().from(phases).where(and(eq(phases.id, phaseId), eq(phases.projectId, p.id)));
  if (!ph || ph.paymentStatus === "paid" || ph.priceCents <= 0) redirect(`/p/${token}`);
  const base = await origin();
  const session = await getStripe().checkout.sessions.create({
    mode: "payment",
    customer: await stripeCustomerFor(p.clientId),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: ph.priceCents,
          product_data: { name: `${p.name}: ${ph.name}`, description: ph.description?.slice(0, 500) || undefined },
        },
      },
    ],
    payment_intent_data: { description: `${p.name}: ${ph.name}`, metadata: { projectId: String(p.id), phaseId: String(ph.id) } },
    metadata: { kind: "phase", projectId: String(p.id), phaseId: String(ph.id) },
    success_url: `${base}/p/${token}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/p/${token}#payments`,
  });
  await db.insert(payments).values({ projectId: p.id, phaseId: ph.id, kind: "phase", amountCents: ph.priceCents, status: "pending", stripeSessionId: session.id });
  await db.update(phases).set({ paymentStatus: "pending" }).where(and(eq(phases.id, ph.id), eq(phases.paymentStatus, "unpaid")));
  redirect(session.url!);
}

export async function subscribeMaintenance(token: string, maintenanceId: number) {
  if (!stripeEnabled()) throw new Error("Online payment isn't set up yet.");
  const p = await projectByToken(token);
  if (!p) throw new Error("Not found");
  const db = await getDb();
  const [m] = await db.select().from(maintenancePlans).where(and(eq(maintenancePlans.id, maintenanceId), eq(maintenancePlans.projectId, p.id)));
  if (!m || m.status !== "proposed") redirect(`/p/${token}`);
  const base = await origin();
  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer: await stripeCustomerFor(p.clientId),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: m.monthlyCents,
          recurring: { interval: "month" },
          product_data: { name: `${m.tier} maintenance: ${p.name}` },
        },
      },
    ],
    subscription_data: { metadata: { maintenanceId: String(m.id), projectId: String(p.id) } },
    metadata: { kind: "maintenance", maintenanceId: String(m.id), projectId: String(p.id) },
    success_url: `${base}/p/${token}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/p/${token}#maintenance`,
  });
  redirect(session.url!);
}

/** Lets a subscribed client update their card or cancel through Stripe's portal. */
export async function openBillingPortal(token: string) {
  const p = await projectByToken(token);
  if (!p || !stripeEnabled()) redirect(`/p/${token}`);
  const db = await getDb();
  const [c] = await db.select().from(schema.clients).where(eq(schema.clients.id, p.clientId));
  if (!c?.stripeCustomerId) redirect(`/p/${token}`);
  const portal = await getStripe().billingPortal.sessions.create({ customer: c.stripeCustomerId, return_url: `${await origin()}/p/${token}` });
  redirect(portal.url);
}
