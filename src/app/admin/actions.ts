"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { checkPassword, createSession, destroySession, requireAdmin } from "@/lib/auth";
import { extractRequirements, generatePlan, draftProposal, draftContent, defaultTerms, contentKinds, type ContentKind } from "@/lib/ai";
import { schedule, nextMonday } from "@/lib/format";
import { maintenanceTiers, site } from "@/lib/site";
import { getStripe, stripeEnabled } from "@/lib/stripe";

const { leads, clients, projects, notes, requirements, phases, payments, maintenancePlans, contentDrafts } = schema;

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const num = (f: FormData, k: string) => {
  const raw = str(f, k);
  if (raw === null) return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
};
const token = () => randomBytes(18).toString("base64url");

export type ActionResult = { ok: boolean; message?: string };

// ------------------------------------------------------------------ auth

export async function login(_: ActionResult, form: FormData): Promise<ActionResult> {
  const password = str(form, "password") ?? "";
  if (!checkPassword(password)) return { ok: false, message: "That password didn't work." };
  await createSession();
  redirect("/admin");
}

export async function logout() {
  await destroySession();
  redirect("/admin/login");
}

// ----------------------------------------------------------------- leads

export async function setLeadStatus(id: number, status: string) {
  await requireAdmin();
  const db = await getDb();
  await db.update(leads).set({ status }).where(eq(leads.id, id));
  revalidatePath("/admin", "layout");
}

export async function addLead(form: FormData) {
  await requireAdmin();
  const db = await getDb();
  await db.insert(leads).values({
    name: str(form, "name") ?? "Unknown",
    email: str(form, "email") ?? "",
    company: str(form, "company"),
    message: str(form, "message") ?? "(added manually)",
    source: str(form, "source") ?? "referral",
  });
  revalidatePath("/admin", "layout");
}

/** Lead → client + project in discovery, then open the project. */
export async function convertLead(id: number) {
  await requireAdmin();
  const db = await getDb();
  const [lead] = await db.select().from(leads).where(eq(leads.id, id));
  if (!lead) return;
  let clientId = lead.clientId;
  if (!clientId) {
    const [c] = await db
      .insert(clients)
      .values({ name: lead.name, company: lead.company, email: lead.email, phone: lead.phone, notes: lead.aiSummary })
      .returning();
    clientId = c.id;
  }
  const [p] = await db
    .insert(projects)
    .values({
      clientId,
      name: `${lead.company ?? lead.name} – ${lead.service ?? "New project"}`,
      summary: null,
      shareToken: token(),
      hourlyRate: site.defaultHourlyRate,
    })
    .returning();
  await db.insert(notes).values({ projectId: p.id, title: "Original inquiry", body: lead.message, extracted: false });
  await db.update(leads).set({ status: "discovery", clientId }).where(eq(leads.id, id));
  redirect(`/admin/projects/${p.id}`);
}

// --------------------------------------------------------------- clients

export async function createClient(form: FormData) {
  await requireAdmin();
  const db = await getDb();
  const [c] = await db
    .insert(clients)
    .values({ name: str(form, "name") ?? "New client", company: str(form, "company"), email: str(form, "email"), phone: str(form, "phone"), notes: str(form, "notes") })
    .returning();
  redirect(`/admin/clients/${c.id}`);
}

export async function updateClient(form: FormData) {
  await requireAdmin();
  const id = num(form, "id")!;
  const db = await getDb();
  await db
    .update(clients)
    .set({ name: str(form, "name") ?? "Client", company: str(form, "company"), email: str(form, "email"), phone: str(form, "phone"), notes: str(form, "notes") })
    .where(eq(clients.id, id));
  revalidatePath(`/admin/clients/${id}`);
}

// -------------------------------------------------------------- projects

export async function createProject(form: FormData) {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db
    .insert(projects)
    .values({
      clientId: num(form, "clientId")!,
      name: str(form, "name") ?? "New project",
      summary: str(form, "summary"),
      shareToken: token(),
      hourlyRate: num(form, "hourlyRate") ?? site.defaultHourlyRate,
    })
    .returning();
  redirect(`/admin/projects/${p.id}`);
}

export async function updateProject(form: FormData) {
  await requireAdmin();
  const id = num(form, "id")!;
  const db = await getDb();
  await db
    .update(projects)
    .set({
      name: str(form, "name") ?? "Project",
      status: str(form, "status") ?? "discovery",
      summary: str(form, "summary"),
      startDate: str(form, "startDate"),
      hourlyRate: num(form, "hourlyRate") ?? site.defaultHourlyRate,
    })
    .where(eq(projects.id, id));
  await reschedule(id);
  revalidatePath(`/admin/projects/${id}`);
}

async function reschedule(projectId: number) {
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  const list = await db.select().from(phases).where(eq(phases.projectId, projectId)).orderBy(asc(phases.position), asc(phases.id));
  const start = p.startDate ?? nextMonday();
  const dated = schedule(list, start);
  for (const ph of dated) {
    await db.update(phases).set({ startDate: ph.startDate, endDate: ph.endDate }).where(eq(phases.id, ph.id));
  }
}

// ------------------------------------------------- notes → requirements

export async function addNote(form: FormData) {
  await requireAdmin();
  const projectId = num(form, "projectId")!;
  const body = str(form, "body");
  if (!body) return;
  const db = await getDb();
  await db.insert(notes).values({ projectId, title: str(form, "title") ?? "Meeting notes", body, meetingDate: str(form, "meetingDate") });
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function deleteNote(id: number, projectId: number) {
  await requireAdmin();
  const db = await getDb();
  await db.delete(notes).where(eq(notes.id, id));
  revalidatePath(`/admin/projects/${projectId}`);
}

/** Read every note not yet processed and turn it into requirements. */
export async function extractRequirementsAction(projectId: number): Promise<ActionResult> {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  const [c] = await db.select().from(clients).where(eq(clients.id, p.clientId));
  const pending = await db.select().from(notes).where(and(eq(notes.projectId, projectId), eq(notes.extracted, false)));
  if (!pending.length) return { ok: false, message: "No new notes to read. Add meeting notes first." };
  const existing = await db.select().from(requirements).where(eq(requirements.projectId, projectId));
  try {
    const result = await extractRequirements({
      projectName: p.name,
      clientName: c?.company ?? c?.name ?? "Client",
      existing: existing.map((r) => r.title),
      notes: pending.map((n) => `## ${n.title}${n.meetingDate ? ` (${n.meetingDate})` : ""}\n${n.body}`).join("\n\n"),
    });
    if (result.requirements.length) {
      await db.insert(requirements).values(
        result.requirements.map((r) => ({ projectId, noteId: pending.length === 1 ? pending[0].id : null, title: r.title, detail: r.detail, category: r.category, priority: r.priority })),
      );
    }
    await db
      .update(projects)
      .set({
        summary: p.summary || result.summary,
        openQuestions: Array.from(new Set([...(p.openQuestions ?? []), ...result.openQuestions])),
      })
      .where(eq(projects.id, projectId));
    await db.update(notes).set({ extracted: true }).where(inArray(notes.id, pending.map((n) => n.id)));
    revalidatePath(`/admin/projects/${projectId}`);
    return { ok: true, message: `Added ${result.requirements.length} requirements and ${result.openQuestions.length} open questions.` };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

export async function saveRequirement(form: FormData) {
  await requireAdmin();
  const projectId = num(form, "projectId")!;
  const id = num(form, "id");
  const db = await getDb();
  const values = {
    title: str(form, "title") ?? "Requirement",
    detail: str(form, "detail"),
    category: str(form, "category") ?? "functional",
    priority: str(form, "priority") ?? "must",
    inScope: form.get("inScope") !== "off",
  };
  if (id) await db.update(requirements).set(values).where(eq(requirements.id, id));
  else await db.insert(requirements).values({ ...values, projectId });
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function toggleRequirementScope(id: number, projectId: number, inScope: boolean) {
  await requireAdmin();
  const db = await getDb();
  await db.update(requirements).set({ inScope }).where(eq(requirements.id, id));
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function deleteRequirement(id: number, projectId: number) {
  await requireAdmin();
  const db = await getDb();
  await db.delete(requirements).where(eq(requirements.id, id));
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function clearOpenQuestion(projectId: number, question: string) {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  await db.update(projects).set({ openQuestions: p.openQuestions.filter((q) => q !== question) }).where(eq(projects.id, projectId));
  revalidatePath(`/admin/projects/${projectId}`);
}

// ------------------------------------------------------ plan & timeline

export async function generatePlanAction(projectId: number): Promise<ActionResult> {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  const reqs = await db.select().from(requirements).where(and(eq(requirements.projectId, projectId), eq(requirements.inScope, true)));
  if (!reqs.length) return { ok: false, message: "Add or extract requirements first." };
  const existing = await db.select().from(phases).where(eq(phases.projectId, projectId));
  if (existing.some((ph) => ph.paymentStatus !== "unpaid")) {
    return { ok: false, message: "A phase has already been paid. Edit phases by hand instead of regenerating." };
  }
  try {
    const plan = await generatePlan({ projectName: p.name, summary: p.summary, requirements: reqs, hourlyRate: p.hourlyRate });
    await db.delete(phases).where(eq(phases.projectId, projectId));
    const start = p.startDate ?? nextMonday();
    const dated = schedule(plan.phases, start);
    await db.insert(phases).values(
      dated.map((ph, i) => ({
        projectId,
        position: i,
        name: ph.name,
        description: ph.description,
        deliverables: ph.deliverables,
        durationWeeks: ph.durationWeeks,
        startDate: ph.startDate,
        endDate: ph.endDate,
        priceCents: ph.deliverables.reduce((s, d) => s + d.hours, 0) * p.hourlyRate * 100,
      })),
    );
    await db
      .update(projects)
      .set({ startDate: start, assumptions: plan.assumptions, risks: plan.risks, status: p.status === "discovery" ? "proposal" : p.status })
      .where(eq(projects.id, projectId));
    revalidatePath(`/admin/projects/${projectId}`);
    return { ok: true, message: `Created ${plan.phases.length} phases.` };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

function parseDeliverables(text: string | null) {
  return (text ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(.*?)(?:\s*[|:–-]\s*(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?$/i);
      return { title: (m?.[1] ?? l).trim(), hours: m?.[2] ? Math.round(Number(m[2])) : 0 };
    });
}

export async function savePhase(form: FormData) {
  await requireAdmin();
  const projectId = num(form, "projectId")!;
  const id = num(form, "id");
  const db = await getDb();
  const deliverables = parseDeliverables(str(form, "deliverables"));
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  const hours = deliverables.reduce((s, d) => s + d.hours, 0);
  const typed = num(form, "price");
  const priceCents = Math.round((typed ?? hours * p.hourlyRate) * 100);
  const values = {
    name: str(form, "name") ?? "Phase",
    description: str(form, "description"),
    durationWeeks: Math.max(1, num(form, "durationWeeks") ?? 2),
    deliverables,
    priceCents,
    status: str(form, "status") ?? "planned",
  };
  if (id) {
    await db.update(phases).set(values).where(eq(phases.id, id));
  } else {
    const count = (await db.select().from(phases).where(eq(phases.projectId, projectId))).length;
    await db.insert(phases).values({ ...values, projectId, position: count });
  }
  await reschedule(projectId);
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function deletePhase(id: number, projectId: number) {
  await requireAdmin();
  const db = await getDb();
  await db.delete(phases).where(and(eq(phases.id, id), eq(phases.paymentStatus, "unpaid")));
  await reschedule(projectId);
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function movePhase(id: number, projectId: number, dir: -1 | 1) {
  await requireAdmin();
  const db = await getDb();
  const list = await db.select().from(phases).where(eq(phases.projectId, projectId)).orderBy(asc(phases.position), asc(phases.id));
  const i = list.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  for (const [pos, ph] of list.entries()) await db.update(phases).set({ position: pos }).where(eq(phases.id, ph.id));
  await reschedule(projectId);
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function setPhaseStatus(id: number, projectId: number, status: string) {
  await requireAdmin();
  const db = await getDb();
  await db.update(phases).set({ status }).where(eq(phases.id, id));
  revalidatePath(`/admin/projects/${projectId}`);
}

// ----------------------------------------------------------------- quote

export async function draftProposalAction(projectId: number): Promise<ActionResult> {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  const [c] = await db.select().from(clients).where(eq(clients.id, p.clientId));
  const list = await db.select().from(phases).where(eq(phases.projectId, projectId)).orderBy(asc(phases.position));
  if (!list.length) return { ok: false, message: "Create the plan first." };
  try {
    const r = await draftProposal({ clientName: c?.name ?? "there", projectName: p.name, summary: p.summary, phases: list });
    await db.update(projects).set({ quoteIntro: r.intro, quoteTerms: r.terms }).where(eq(projects.id, projectId));
    revalidatePath(`/admin/projects/${projectId}`);
    return { ok: true, message: "Draft ready. Review it before sending." };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

export async function saveQuote(form: FormData) {
  await requireAdmin();
  const id = num(form, "projectId")!;
  const db = await getDb();
  await db.update(projects).set({ quoteIntro: str(form, "intro"), quoteTerms: str(form, "terms") ?? defaultTerms() }).where(eq(projects.id, id));
  revalidatePath(`/admin/projects/${id}`);
}

export async function setQuoteStatus(projectId: number, status: "draft" | "sent" | "accepted" | "declined") {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  await db
    .update(projects)
    .set({
      quoteStatus: status,
      quoteTerms: p.quoteTerms ?? defaultTerms(),
      quoteSentAt: status === "sent" ? new Date() : p.quoteSentAt,
      acceptedAt: status === "accepted" ? p.acceptedAt ?? new Date() : status === "draft" ? null : p.acceptedAt,
      acceptedBy: status === "accepted" ? p.acceptedBy ?? "Recorded by Built Once" : status === "draft" ? null : p.acceptedBy,
      status: status === "sent" ? "proposal" : status === "accepted" ? "active" : p.status,
    })
    .where(eq(projects.id, projectId));
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function rotateShareLink(projectId: number) {
  await requireAdmin();
  const db = await getDb();
  await db.update(projects).set({ shareToken: token() }).where(eq(projects.id, projectId));
  revalidatePath(`/admin/projects/${projectId}`);
}

// -------------------------------------------------------------- payments

export async function recordManualPayment(phaseId: number, projectId: number) {
  await requireAdmin();
  const db = await getDb();
  const [ph] = await db.select().from(phases).where(eq(phases.id, phaseId));
  if (!ph || ph.paymentStatus === "paid") return;
  await db.insert(payments).values({ projectId, phaseId, kind: "phase", method: "manual", amountCents: ph.priceCents, status: "paid", paidAt: new Date(), note: "Marked paid by hand" });
  await db.update(phases).set({ paymentStatus: "paid" }).where(eq(phases.id, phaseId));
  revalidatePath("/admin", "layout");
}

// ----------------------------------------------------------- maintenance

export async function proposeMaintenance(form: FormData) {
  await requireAdmin();
  const projectId = num(form, "projectId")!;
  const tier = maintenanceTiers.find((t) => t.id === str(form, "tier")) ?? maintenanceTiers[1];
  const custom = num(form, "monthly");
  const db = await getDb();
  const existing = await db.select().from(maintenancePlans).where(eq(maintenancePlans.projectId, projectId));
  const open = existing.find((m) => m.status === "proposed");
  const values = { tier: tier.name, monthlyCents: Math.round((custom ?? tier.monthlyCents / 100) * 100), includes: tier.includes };
  if (open) await db.update(maintenancePlans).set(values).where(eq(maintenancePlans.id, open.id));
  else await db.insert(maintenancePlans).values({ ...values, projectId });
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function setMaintenanceStatus(id: number, projectId: number, status: "active" | "canceled" | "proposed") {
  await requireAdmin();
  const db = await getDb();
  const [m] = await db.select().from(maintenancePlans).where(eq(maintenancePlans.id, id));
  if (!m) return;
  if (status === "canceled" && m.stripeSubscriptionId && stripeEnabled()) {
    await getStripe().subscriptions.cancel(m.stripeSubscriptionId);
  }
  await db
    .update(maintenancePlans)
    .set({ status, startedAt: status === "active" ? m.startedAt ?? new Date() : m.startedAt, canceledAt: status === "canceled" ? new Date() : null })
    .where(eq(maintenancePlans.id, id));
  if (status === "active") await db.update(projects).set({ status: "maintenance" }).where(eq(projects.id, projectId));
  revalidatePath("/admin", "layout");
}

export async function deleteMaintenance(id: number, projectId: number) {
  await requireAdmin();
  const db = await getDb();
  await db.delete(maintenancePlans).where(and(eq(maintenancePlans.id, id), eq(maintenancePlans.status, "proposed")));
  revalidatePath(`/admin/projects/${projectId}`);
}

// ------------------------------------------------------------- marketing

export async function generateContentAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const kind = (str(form, "kind") ?? "linkedin") as ContentKind;
  if (!(kind in contentKinds)) return { ok: false, message: "Pick a content type." };
  const topic = str(form, "topic");
  if (!topic) return { ok: false, message: "Add a topic or angle." };
  try {
    const r = await draftContent(kind, topic, str(form, "audience") ?? "");
    const db = await getDb();
    await db.insert(contentDrafts).values({ kind, topic, title: r.title, body: r.body });
    revalidatePath("/admin/marketing");
    return { ok: true, message: "Draft saved below." };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

export async function saveDraft(form: FormData) {
  await requireAdmin();
  const id = num(form, "id")!;
  const db = await getDb();
  await db.update(contentDrafts).set({ title: str(form, "title") ?? "Untitled", body: str(form, "body") ?? "", status: str(form, "status") ?? "draft" }).where(eq(contentDrafts.id, id));
  revalidatePath("/admin/marketing");
}

export async function deleteDraft(id: number) {
  await requireAdmin();
  const db = await getDb();
  await db.delete(contentDrafts).where(eq(contentDrafts.id, id));
  revalidatePath("/admin/marketing");
}
