"use server";

import { after } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { triageLead } from "@/lib/ai";
import { notifyOwner } from "@/lib/notify";
import { site } from "@/lib/site";

const LeadInput = z.object({
  name: z.string().trim().min(2, "Please add your name.").max(120),
  email: z.email("Please use a valid email.").max(200),
  company: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  service: z.string().trim().max(80).optional(),
  budget: z.string().trim().max(80).optional(),
  timeline: z.string().trim().max(80).optional(),
  message: z.string().trim().min(20, "A couple of sentences helps me prepare. At least 20 characters.").max(5000),
});

export type LeadState = { ok: boolean; error?: string };

export async function submitLead(_: LeadState, form: FormData): Promise<LeadState> {
  // Honeypot: real people never fill this hidden field.
  if (form.get("website")) return { ok: true };
  const raw = Object.fromEntries(
    ["name", "email", "company", "phone", "service", "budget", "timeline", "message"].map((k) => [k, (form.get(k) as string) || undefined]),
  );
  const parsed = LeadInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };

  const db = await getDb();
  const [lead] = await db
    .insert(schema.leads)
    .values({ ...parsed.data, source: await leadSource(form) })
    .returning();

  after(async () => {
    try {
      const summary = await triageLead(lead);
      if (summary) {
        const db = await getDb();
        await db.update(schema.leads).set({ aiSummary: summary }).where(eq(schema.leads.id, lead.id));
      }
      await notifyOwner(
        `New inquiry: ${lead.name}${lead.company ? ` (${lead.company})` : ""}`,
        `${lead.name} <${lead.email}>\nService: ${lead.service ?? "-"}\nBudget: ${lead.budget ?? "-"}\nTimeline: ${lead.timeline ?? "-"}\n\n${lead.message}\n\n${summary ?? ""}\n\nOpen: ${site.url}/admin/leads`,
      );
    } catch (err) {
      console.error("lead follow-up failed", err);
    }
  });

  return { ok: true };
}

async function leadSource(form: FormData) {
  const fromForm = form.get("source");
  if (typeof fromForm === "string" && fromForm.startsWith("maintenance-")) return fromForm;
  const ref = (await cookies()).get("bo_ref")?.value;
  return ref && /^[\w-]{1,40}$/.test(ref) ? ref : "website";
}
