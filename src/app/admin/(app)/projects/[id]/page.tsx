import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Section, Empty } from "@/components/admin/ui";
import { ActionButton, CopyButton } from "@/components/admin/ActionButton";
import { Timeline } from "@/components/Timeline";
import { money, fmtDate } from "@/lib/format";
import { maintenanceTiers, site } from "@/lib/site";
import { aiEnabled, defaultTerms } from "@/lib/ai";
import { stripeEnabled } from "@/lib/stripe";
import * as A from "../../../actions";

const categories = ["functional", "integration", "data", "design", "content", "security", "training", "support"];

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const db = await getDb();
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
  if (!project) notFound();
  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, project.clientId));
  const [notes, reqs, phases, payments, plans] = await Promise.all([
    db.select().from(schema.notes).where(eq(schema.notes.projectId, id)).orderBy(desc(schema.notes.createdAt)),
    db.select().from(schema.requirements).where(eq(schema.requirements.projectId, id)).orderBy(asc(schema.requirements.id)),
    db.select().from(schema.phases).where(eq(schema.phases.projectId, id)).orderBy(asc(schema.phases.position), asc(schema.phases.id)),
    db.select().from(schema.payments).where(eq(schema.payments.projectId, id)).orderBy(desc(schema.payments.createdAt)),
    db.select().from(schema.maintenancePlans).where(eq(schema.maintenancePlans.projectId, id)).orderBy(desc(schema.maintenancePlans.createdAt)),
  ]);

  const total = phases.reduce((s, p) => s + p.priceCents, 0);
  const hours = phases.reduce((s, p) => s + p.deliverables.reduce((h, d) => h + d.hours, 0), 0);
  const paid = phases.filter((p) => p.paymentStatus === "paid").reduce((s, p) => s + p.priceCents, 0);
  const pendingNotes = notes.filter((n) => !n.extracted).length;
  const link = `${site.url}/p/${project.shareToken}`;
  const ai = aiEnabled();
  const order = { must: 0, should: 1, could: 2 } as Record<string, number>;
  const sortedReqs = [...reqs].sort((a, b) => Number(!a.inScope) - Number(!b.inScope) || order[a.priority] - order[b.priority]);

  const steps = [
    { href: "#notes", label: "Notes", done: notes.length > 0 },
    { href: "#requirements", label: "Requirements", done: reqs.length > 0 },
    { href: "#plan", label: "Plan & timeline", done: phases.length > 0 },
    { href: "#quote", label: "Quote", done: project.quoteStatus === "accepted" },
    { href: "#payments", label: "Payments", done: phases.length > 0 && paid === total },
    { href: "#maintenance", label: "Maintenance", done: plans.some((m) => m.status === "active") },
  ];

  return (
    <>
      <PageHeader
        title={project.name}
        sub={<><Link href={`/admin/clients/${project.clientId}`} className="hover:underline">{client?.company ?? client?.name}</Link> · created {fmtDate(project.createdAt)}</>}
      >
        <Badge>{project.status}</Badge>
        <Badge>{project.quoteStatus}</Badge>
        <a href={`/p/${project.shareToken}`} target="_blank" className="btn-ghost btn-sm">Client view ↗</a>
      </PageHeader>

      {!ai && (
        <p className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          AI is off. Extraction, planning and drafting use simple templates until <code>ANTHROPIC_API_KEY</code> is set. <Link href="/admin/settings" className="underline">Setup</Link>
        </p>
      )}

      <nav className="sticky top-0 z-10 -mx-1 mb-6 flex gap-1 overflow-x-auto bg-[#f4f3ef]/90 py-2 backdrop-blur">
        {steps.map((s, i) => (
          <a key={s.href} href={s.href} className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium">
            <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${s.done ? "bg-ok text-white" : "bg-[#ecebe5] text-ink-3"}`}>{s.done ? "✓" : i + 1}</span>
            {s.label}
          </a>
        ))}
      </nav>

      <div className="space-y-6">
        {/* Overview */}
        <details className="card p-6" open={!project.summary}>
          <summary className="cursor-pointer text-lg font-semibold">Overview</summary>
          <form action={A.updateProject} className="mt-5 grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={project.id} />
            <div className="sm:col-span-2"><label className="label">Name</label><input name="name" defaultValue={project.name} className="input" /></div>
            <div className="sm:col-span-2"><label className="label">Summary</label><textarea name="summary" rows={3} defaultValue={project.summary ?? ""} className="input" placeholder="Filled in automatically when you extract requirements." /></div>
            <div>
              <label className="label">Status</label>
              <select name="status" defaultValue={project.status} className="input">
                {["discovery", "proposal", "active", "maintenance", "closed"].map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Start date</label><input type="date" name="startDate" defaultValue={project.startDate ?? ""} className="input" /></div>
              <div><label className="label">Rate ($/hr)</label><input type="number" name="hourlyRate" defaultValue={project.hourlyRate} className="input" /></div>
            </div>
            <div className="sm:col-span-2"><button className="btn-primary btn-sm">Save overview</button></div>
          </form>
        </details>

        {/* Notes */}
        <Section
          id="notes"
          title="1. Meeting notes"
          sub="Paste notes, call transcripts or emails. Then turn them into requirements."
          actions={
            <ActionButton action={A.extractRequirementsAction.bind(null, id)} className="btn-accent btn-sm" pending="Reading notes…">
              ✦ Extract requirements{pendingNotes ? ` (${pendingNotes} new)` : ""}
            </ActionButton>
          }
        >
          <form action={A.addNote} className="grid gap-3 rounded-xl bg-[#faf9f6] p-4 sm:grid-cols-[1fr_180px]">
            <input type="hidden" name="projectId" value={id} />
            <input name="title" placeholder="Title, e.g. Discovery call with ops team" className="input" />
            <input type="date" name="meetingDate" className="input" />
            <textarea name="body" required rows={6} placeholder="Paste notes or a transcript here…" className="input sm:col-span-2" />
            <div className="sm:col-span-2"><button className="btn-primary btn-sm">Add notes</button></div>
          </form>
          <ul className="mt-4 space-y-2">
            {notes.map((n) => (
              <li key={n.id}>
                <details className="rounded-xl border border-line px-4 py-3">
                  <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                    <span className="font-medium">{n.title}</span>
                    <span className="flex items-center gap-2 text-xs text-ink-3">
                      {fmtDate(n.meetingDate ?? n.createdAt)}
                      {n.extracted ? <Badge tone="green">read</Badge> : <Badge tone="accent">new</Badge>}
                    </span>
                  </summary>
                  <p className="mt-3 whitespace-pre-wrap text-sm text-ink-2">{n.body}</p>
                  <form action={A.deleteNote.bind(null, n.id, id)} className="mt-3"><button className="text-xs text-red-600 hover:underline">Delete note</button></form>
                </details>
              </li>
            ))}
          </ul>
        </Section>

        {/* Requirements */}
        <Section id="requirements" title="2. Requirements" sub={`${reqs.filter((r) => r.inScope).length} in scope · ${reqs.filter((r) => !r.inScope).length} out of scope`}>
          {project.openQuestions.length > 0 && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="label !text-amber-800">Open questions for the client</p>
              <ul className="space-y-1.5 text-sm">
                {project.openQuestions.map((q) => (
                  <li key={q} className="flex items-start justify-between gap-3">
                    <span>• {q}</span>
                    <form action={A.clearOpenQuestion.bind(null, id, q)}><button className="shrink-0 text-xs text-amber-800 hover:underline">Resolved</button></form>
                  </li>
                ))}
              </ul>
              <div className="mt-3"><CopyButton text={project.openQuestions.map((q) => `- ${q}`).join("\n")} label="Copy questions" /></div>
            </div>
          )}
          {reqs.length === 0 ? <Empty>No requirements yet. Add notes above and extract them, or add one by hand.</Empty> : (
            <ul className="divide-y divide-line">
              {sortedReqs.map((r) => (
                <li key={r.id} className={`py-3 ${r.inScope ? "" : "opacity-50"}`}>
                  <details>
                    <summary className="flex cursor-pointer items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className={`text-sm font-medium ${r.inScope ? "" : "line-through"}`}>{r.title}</span>
                        {r.detail && <span className="block text-xs text-ink-3">{r.detail}</span>}
                      </span>
                      <span className="flex shrink-0 gap-1.5"><Badge tone="gray">{r.category}</Badge><Badge>{r.priority}</Badge></span>
                    </summary>
                    <form action={A.saveRequirement} className="mt-3 grid gap-2 rounded-xl bg-[#faf9f6] p-3 sm:grid-cols-4">
                      <input type="hidden" name="projectId" value={id} />
                      <input type="hidden" name="id" value={r.id} />
                      <input name="title" defaultValue={r.title} className="input sm:col-span-4" />
                      <textarea name="detail" defaultValue={r.detail ?? ""} rows={2} className="input sm:col-span-4" />
                      <select name="category" defaultValue={r.category} className="input">{categories.map((c) => <option key={c}>{c}</option>)}</select>
                      <select name="priority" defaultValue={r.priority} className="input">{["must", "should", "could"].map((c) => <option key={c}>{c}</option>)}</select>
                      <select name="inScope" defaultValue={r.inScope ? "on" : "off"} className="input"><option value="on">In scope</option><option value="off">Out of scope</option></select>
                      <button className="btn-primary btn-sm">Save</button>
                    </form>
                    <form action={A.deleteRequirement.bind(null, r.id, id)} className="mt-2"><button className="text-xs text-red-600 hover:underline">Delete</button></form>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <form action={A.saveRequirement} className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-[1fr_140px_110px_auto]">
            <input type="hidden" name="projectId" value={id} />
            <input name="title" required placeholder="Add a requirement" className="input" />
            <select name="category" className="input">{categories.map((c) => <option key={c}>{c}</option>)}</select>
            <select name="priority" className="input">{["must", "should", "could"].map((c) => <option key={c}>{c}</option>)}</select>
            <button className="btn-ghost btn-sm">Add</button>
          </form>
        </Section>

        {/* Plan */}
        <Section
          id="plan"
          title="3. Plan & timeline"
          sub={phases.length ? `${phases.length} phases · ${hours} hours · ${money(total)} at ${money(project.hourlyRate * 100)}/hr` : "Phases become the timeline, the quote lines and the payment schedule."}
          actions={
            <ActionButton
              action={A.generatePlanAction.bind(null, id)}
              className="btn-accent btn-sm"
              pending="Planning…"
              confirm={phases.length ? "Replace the current phases with a new plan?" : undefined}
            >
              ✦ {phases.length ? "Regenerate plan" : "Generate plan"}
            </ActionButton>
          }
        >
          {phases.length > 0 && <div className="mb-6"><Timeline phases={phases} /></div>}
          <ol className="space-y-3">
            {phases.map((ph, i) => {
              const h = ph.deliverables.reduce((s, d) => s + d.hours, 0);
              return (
                <li key={ph.id} className="rounded-xl border border-line">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <span className="min-w-0">
                        <span className="font-mono text-xs text-accent">Phase {i + 1}</span>
                        <span className="block font-medium">{ph.name}</span>
                        <span className="block text-xs text-ink-3">{fmtDate(ph.startDate)} – {fmtDate(ph.endDate)} · {ph.durationWeeks} wk · {h} h</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge>{ph.status}</Badge>
                        <Badge>{ph.paymentStatus}</Badge>
                        <span className="w-24 text-right font-semibold">{money(ph.priceCents)}</span>
                      </span>
                    </summary>
                    <div className="border-t border-line px-4 py-4">
                      {ph.description && <p className="mb-3 text-sm text-ink-2">{ph.description}</p>}
                      <form action={A.savePhase} className="grid gap-3 sm:grid-cols-4">
                        <input type="hidden" name="projectId" value={id} />
                        <input type="hidden" name="id" value={ph.id} />
                        <div className="sm:col-span-2"><label className="label">Name</label><input name="name" defaultValue={ph.name} className="input" /></div>
                        <div><label className="label">Weeks</label><input type="number" min={1} name="durationWeeks" defaultValue={ph.durationWeeks} className="input" /></div>
                        <div><label className="label">Status</label>
                          <select name="status" defaultValue={ph.status} className="input">{["planned", "in_progress", "done"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
                        </div>
                        <div className="sm:col-span-4"><label className="label">Description</label><textarea name="description" rows={2} defaultValue={ph.description ?? ""} className="input" /></div>
                        <div className="sm:col-span-3"><label className="label">Deliverables (one per line, “title | hours”)</label>
                          <textarea name="deliverables" rows={Math.max(3, ph.deliverables.length + 1)} defaultValue={ph.deliverables.map((d) => `${d.title} | ${d.hours}h`).join("\n")} className="input font-mono text-xs" />
                        </div>
                        <div><label className="label">Price ($)</label><input type="number" name="price" defaultValue={ph.priceCents / 100} className="input" />
                          <p className="mt-1 text-[11px] text-ink-3">Clear it to price from hours × rate.</p>
                        </div>
                        <div className="flex flex-wrap gap-2 sm:col-span-4">
                          <button className="btn-primary btn-sm">Save phase</button>
                        </div>
                      </form>
                      <div className="mt-3 flex flex-wrap gap-3 text-xs">
                        <form action={A.movePhase.bind(null, ph.id, id, -1)}><button className="text-ink-3 hover:text-ink">↑ Move up</button></form>
                        <form action={A.movePhase.bind(null, ph.id, id, 1)}><button className="text-ink-3 hover:text-ink">↓ Move down</button></form>
                        {ph.paymentStatus === "unpaid" && <form action={A.deletePhase.bind(null, ph.id, id)}><button className="text-red-600 hover:underline">Delete phase</button></form>}
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-ink-2">+ Add a phase by hand</summary>
            <form action={A.savePhase} className="mt-3 grid gap-3 rounded-xl bg-[#faf9f6] p-4 sm:grid-cols-4">
              <input type="hidden" name="projectId" value={id} />
              <input name="name" required placeholder="Phase name" className="input sm:col-span-2" />
              <input type="number" name="durationWeeks" min={1} defaultValue={2} className="input" />
              <input type="number" name="price" placeholder="Price $ (optional)" className="input" />
              <textarea name="deliverables" rows={3} placeholder={"Deliverable | 8h\nAnother deliverable | 12h"} className="input font-mono text-xs sm:col-span-4" />
              <button className="btn-primary btn-sm w-fit">Add phase</button>
            </form>
          </details>
          {(project.assumptions.length > 0 || project.risks.length > 0) && (
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div><p className="label">Assumptions</p><ul className="space-y-1 text-sm text-ink-2">{project.assumptions.map((a) => <li key={a}>• {a}</li>)}</ul></div>
              <div><p className="label">Risks</p><ul className="space-y-1 text-sm text-ink-2">{project.risks.map((a) => <li key={a}>• {a}</li>)}</ul></div>
            </div>
          )}
        </Section>

        {/* Quote */}
        <Section
          id="quote"
          title="4. Quote"
          sub={`${money(total)} across ${phases.length} phases · ${project.quoteStatus}${project.quoteSentAt ? ` · sent ${fmtDate(project.quoteSentAt)}` : ""}${project.acceptedAt ? ` · accepted ${fmtDate(project.acceptedAt)} by ${project.acceptedBy}` : ""}`}
          actions={<ActionButton action={A.draftProposalAction.bind(null, id)} className="btn-accent btn-sm" pending="Writing…">✦ Draft cover letter</ActionButton>}
        >
          <form action={A.saveQuote} className="space-y-3">
            <input type="hidden" name="projectId" value={id} />
            <div><label className="label">Cover letter</label><textarea name="intro" rows={7} defaultValue={project.quoteIntro ?? ""} className="input" placeholder="A short note to the client. Draft it with AI or write your own." /></div>
            <div><label className="label">Terms</label><textarea name="terms" rows={5} defaultValue={project.quoteTerms ?? defaultTerms()} className="input text-xs" /></div>
            <button className="btn-primary btn-sm">Save quote</button>
          </form>
          <div className="mt-6 rounded-xl bg-[#faf9f6] p-4">
            <p className="label">Client link</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-3 py-2 text-xs">{link}</code>
              <CopyButton text={link} label="Copy link" />
              <a className="btn-ghost btn-sm" href={`mailto:${client?.email ?? ""}?subject=${encodeURIComponent(`Proposal: ${project.name}`)}&body=${encodeURIComponent(`Hi ${client?.name?.split(" ")[0] ?? ""},\n\nHere's the proposal for ${project.name}, with the plan, timeline and price for each phase. You can accept it and pay online from the same page:\n\n${link}\n\nHappy to walk through it on a call.\n\n${site.owner}`)}`}>Email it</a>
              <form action={A.rotateShareLink.bind(null, id)}><button className="text-xs text-ink-3 hover:text-ink">New link</button></form>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {project.quoteStatus === "draft" && <form action={A.setQuoteStatus.bind(null, id, "sent")}><button className="btn-primary btn-sm" disabled={!phases.length}>Mark as sent</button></form>}
              {project.quoteStatus !== "accepted" && <form action={A.setQuoteStatus.bind(null, id, "accepted")}><button className="btn-ghost btn-sm">Record acceptance</button></form>}
              {project.quoteStatus === "sent" && <form action={A.setQuoteStatus.bind(null, id, "declined")}><button className="btn-ghost btn-sm">Declined</button></form>}
              {project.quoteStatus !== "draft" && <form action={A.setQuoteStatus.bind(null, id, "draft")}><button className="btn-ghost btn-sm">Back to draft</button></form>}
            </div>
            <p className="mt-3 text-xs text-ink-3">The client can only see the proposal once it&apos;s marked sent. They accept by typing their name, then pay each phase online.</p>
          </div>
        </Section>

        {/* Payments */}
        <Section id="payments" title="5. Payments" sub={`${money(paid)} of ${money(total)} collected${stripeEnabled() ? " · Stripe connected" : " · Stripe not connected, record payments by hand"}`}>
          {phases.length === 0 ? <Empty>Payments follow the phases in your plan.</Empty> : (
            <ul className="divide-y divide-line">
              {phases.map((ph, i) => (
                <li key={ph.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="text-sm"><span className="text-ink-3">Phase {i + 1} ·</span> {ph.name}</span>
                  <span className="flex items-center gap-3">
                    <span className="font-semibold">{money(ph.priceCents)}</span>
                    <Badge>{ph.paymentStatus}</Badge>
                    {ph.paymentStatus !== "paid" && (
                      <ActionButton action={A.recordManualPayment.bind(null, ph.id, id)} confirm={`Record ${money(ph.priceCents)} paid by check, Zelle or bank transfer?`}>Mark paid</ActionButton>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {payments.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="label">History</p>
              <ul className="space-y-1 text-sm text-ink-2">
                {payments.map((p) => (
                  <li key={p.id} className="flex justify-between">
                    <span>{fmtDate(p.paidAt ?? p.createdAt)} · {p.kind} · {p.method}{p.note ? ` · ${p.note}` : ""}</span>
                    <span className="flex gap-2">{money(p.amountCents, { cents: true })} <Badge>{p.status}</Badge></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        {/* Maintenance */}
        <Section id="maintenance" title="6. Maintenance" sub="Offer a monthly plan. The client subscribes from their proposal page and is billed automatically.">
          {plans.length > 0 && (
            <ul className="mb-5 divide-y divide-line">
              {plans.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span>
                    <span className="font-medium">{m.tier}</span> · {money(m.monthlyCents)}/mo
                    <span className="block text-xs text-ink-3">{m.startedAt ? `Since ${fmtDate(m.startedAt)}` : `Proposed ${fmtDate(m.createdAt)}`}{m.stripeSubscriptionId ? " · Stripe subscription" : ""}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge>{m.status}</Badge>
                    {m.status === "proposed" && <ActionButton action={A.setMaintenanceStatus.bind(null, m.id, id, "active")} confirm="Mark this plan active without Stripe (you'll bill it yourself)?">Activate by hand</ActionButton>}
                    {m.status === "proposed" && <ActionButton action={A.deleteMaintenance.bind(null, m.id, id)}>Remove</ActionButton>}
                    {(m.status === "active" || m.status === "past_due") && <ActionButton action={A.setMaintenanceStatus.bind(null, m.id, id, "canceled")} confirm="Cancel this plan? A Stripe subscription is canceled immediately.">Cancel</ActionButton>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form action={A.proposeMaintenance} className="grid gap-3 rounded-xl bg-[#faf9f6] p-4 sm:grid-cols-[1fr_160px_auto]">
            <input type="hidden" name="projectId" value={id} />
            <select name="tier" className="input" defaultValue="growth">
              {maintenanceTiers.map((t) => <option key={t.id} value={t.id}>{t.name}: {money(t.monthlyCents)}/mo · {t.for}</option>)}
            </select>
            <input type="number" name="monthly" placeholder="Custom $/mo" className="input" />
            <button className="btn-primary btn-sm">{plans.some((m) => m.status === "proposed") ? "Update offer" : "Offer plan"}</button>
          </form>
        </Section>
      </div>
    </>
  );
}
