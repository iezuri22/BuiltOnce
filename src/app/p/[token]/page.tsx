import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Logo } from "@/components/Logo";
import { Timeline } from "@/components/Timeline";
import { money, fmtDate } from "@/lib/format";
import { site } from "@/lib/site";
import { isAdmin } from "@/lib/auth";
import { stripeEnabled, getStripe } from "@/lib/stripe";
import { fulfillCheckout } from "@/lib/billing";
import { AcceptForm } from "./AcceptForm";
import { payPhase, subscribeMaintenance, openBillingPortal } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposal", robots: { index: false, follow: false } };

export default async function ProposalPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ session_id?: string }> }) {
  const { token } = await params;
  const { session_id } = await searchParams;
  const db = await getDb();
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.shareToken, token));
  if (!project) notFound();
  const admin = await isAdmin();
  if (project.quoteStatus === "draft" && !admin) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div><Logo /><p className="mt-6 text-ink-2">This proposal isn&apos;t ready yet. {site.owner} will send it over soon.</p></div>
      </div>
    );
  }

  // Coming back from Stripe Checkout: confirm right away instead of waiting on the webhook.
  let justPaid = false;
  if (session_id && stripeEnabled()) {
    try {
      const s = await getStripe().checkout.sessions.retrieve(session_id);
      if (s.metadata?.projectId === String(project.id)) {
        await fulfillCheckout(s);
        justPaid = s.payment_status === "paid" || s.mode === "subscription";
      }
    } catch {}
  }

  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, project.clientId));
  const [phases, reqs, plans] = await Promise.all([
    db.select().from(schema.phases).where(eq(schema.phases.projectId, project.id)).orderBy(asc(schema.phases.position), asc(schema.phases.id)),
    db.select().from(schema.requirements).where(eq(schema.requirements.projectId, project.id)).orderBy(asc(schema.requirements.id)),
    db.select().from(schema.maintenancePlans).where(eq(schema.maintenancePlans.projectId, project.id)),
  ]);
  const total = phases.reduce((s, p) => s + p.priceCents, 0);
  const paid = phases.filter((p) => p.paymentStatus === "paid").reduce((s, p) => s + p.priceCents, 0);
  const accepted = project.quoteStatus === "accepted";
  const inScope = reqs.filter((r) => r.inScope);
  const outScope = reqs.filter((r) => !r.inScope);
  const nextUnpaid = phases.find((p) => p.paymentStatus !== "paid");
  const end = phases.map((p) => p.endDate).filter(Boolean).sort().at(-1);
  const canPay = stripeEnabled();
  const offered = plans.filter((m) => m.status !== "canceled");

  return (
    <div className="min-h-screen bg-paper">
      {project.quoteStatus === "draft" && admin && (
        <div className="bg-amber-100 py-2 text-center text-sm text-amber-900">Preview: the client can&apos;t see this until you mark the quote as sent.</div>
      )}
      <header className="border-b border-line bg-white">
        <div className="container-x flex h-16 items-center justify-between">
          <Logo />
          <a href={`mailto:${site.email}`} className="text-sm text-ink-3 hover:text-ink">{site.email}</a>
        </div>
      </header>
      <main className="container-x max-w-4xl py-12">
        {justPaid && <div className="mb-6 rounded-xl bg-green-50 p-4 text-green-800">Payment received. Thank you! A receipt is on its way to your email.</div>}
        {accepted && nextUnpaid && (
          <div className="mb-6 rounded-xl bg-green-50 p-4 text-sm text-green-800">
            Accepted by {project.acceptedBy} on {fmtDate(project.acceptedAt, "long")}. {canPay ? <>Next step: <a href="#payments" className="font-semibold underline">pay {nextUnpaid.name}</a> to get it started.</> : "Thank you! The next invoice is on its way."}
          </div>
        )}
        <p className="eyebrow">Proposal for {client?.company ?? client?.name}</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">{project.name}</h1>
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-sm text-ink-2">
          <span><b className="text-ink">{money(total)}</b> total</span>
          <span><b className="text-ink">{phases.length}</b> phases</span>
          {project.startDate && <span>{fmtDate(project.startDate, "long")} → {fmtDate(end, "long")}</span>}
          <span>Status: <b className="text-ink">{accepted ? `Accepted by ${project.acceptedBy}` : project.quoteStatus === "sent" ? "Awaiting your approval" : project.quoteStatus}</b></span>
        </div>

        {project.quoteIntro && <div className="card mt-10 whitespace-pre-wrap p-7 leading-relaxed text-ink-2">{project.quoteIntro}</div>}

        {project.summary && (
          <section className="mt-12">
            <h2 className="text-xl font-semibold">What we&apos;re building</h2>
            <p className="mt-3 leading-relaxed text-ink-2">{project.summary}</p>
          </section>
        )}

        {inScope.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-semibold">Scope</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {inScope.map((r) => (
                <li key={r.id} className="card p-4 text-sm">
                  <p className="font-medium">{r.title}</p>
                  {r.detail && r.detail !== r.title && <p className="mt-1 text-ink-3">{r.detail}</p>}
                </li>
              ))}
            </ul>
            {outScope.length > 0 && (
              <p className="mt-4 text-sm text-ink-3"><b>Not included:</b> {outScope.map((r) => r.title).join("; ")}.</p>
            )}
          </section>
        )}

        {phases.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-semibold">Timeline</h2>
            <div className="card mt-4 p-6"><Timeline phases={phases} /></div>
          </section>
        )}

        <section id="payments" className="mt-12 scroll-mt-6">
          <h2 className="text-xl font-semibold">Phases and pricing</h2>
          <p className="mt-1 text-sm text-ink-3">Each phase is a fixed price, paid when it starts.</p>
          <ol className="mt-4 space-y-3">
            {phases.map((ph, i) => (
              <li key={ph.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-accent">Phase {i + 1} · {fmtDate(ph.startDate)} – {fmtDate(ph.endDate)}</p>
                    <h3 className="mt-1 font-semibold">{ph.name}</h3>
                    {ph.description && <p className="mt-1 text-sm text-ink-2">{ph.description}</p>}
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-semibold">{money(ph.priceCents)}</p>
                    {ph.paymentStatus === "paid" ? (
                      <p className="text-xs font-semibold text-ok">Paid ✓</p>
                    ) : ph.paymentStatus === "pending" ? (
                      <p className="text-xs text-warn">Payment processing</p>
                    ) : null}
                  </div>
                </div>
                {ph.deliverables.length > 0 && (
                  <ul className="mt-3 grid gap-1 text-sm text-ink-2 sm:grid-cols-2">
                    {ph.deliverables.map((d) => <li key={d.title}>• {d.title}</li>)}
                  </ul>
                )}
                {accepted && ph.paymentStatus !== "paid" && canPay && (
                  <form action={payPhase.bind(null, token, ph.id)} className="mt-4">
                    <button className={ph.id === nextUnpaid?.id ? "btn-accent btn-sm" : "btn-ghost btn-sm"}>Pay {money(ph.priceCents)}</button>
                  </form>
                )}
              </li>
            ))}
          </ol>
          <div className="mt-4 flex justify-between rounded-2xl bg-ink px-6 py-4 text-white">
            <span>Total</span>
            <span className="font-semibold">{money(total)}{paid > 0 && <span className="ml-2 text-sm font-normal text-white/70">({money(paid)} paid)</span>}</span>
          </div>
          {accepted && !canPay && nextUnpaid && (
            <p className="mt-3 text-sm text-ink-3">An invoice for each phase will be sent to you by email.</p>
          )}
        </section>

        {offered.length > 0 && (
          <section id="maintenance" className="mt-12 scroll-mt-6">
            <h2 className="text-xl font-semibold">Monthly maintenance</h2>
            {offered.map((m) => (
              <div key={m.id} className="card mt-4 p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h3 className="font-semibold">{m.tier} plan</h3>
                  <p className="text-xl font-semibold">{money(m.monthlyCents)}<span className="text-sm font-normal text-ink-3">/month</span></p>
                </div>
                <ul className="mt-3 grid gap-1 text-sm text-ink-2 sm:grid-cols-2">
                  {m.includes.map((x) => <li key={x}>✓ {x}</li>)}
                </ul>
                {m.status === "proposed" && canPay && (
                  <form action={subscribeMaintenance.bind(null, token, m.id)} className="mt-4">
                    <button className="btn-primary btn-sm">Start {m.tier} plan</button>
                  </form>
                )}
                {(m.status === "active" || m.status === "past_due") && (
                  <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                    <span className={m.status === "active" ? "font-semibold text-ok" : "font-semibold text-red-600"}>
                      {m.status === "active" ? `Active since ${fmtDate(m.startedAt)}` : "Payment failed: please update your card"}
                    </span>
                    {m.stripeSubscriptionId && (
                      <form action={openBillingPortal.bind(null, token)}><button className="btn-ghost btn-sm">Manage billing</button></form>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {(project.assumptions.length > 0 || project.quoteTerms) && (
          <section className="mt-12 grid gap-8 sm:grid-cols-2">
            {project.assumptions.length > 0 && (
              <div>
                <h2 className="font-semibold">Assumptions</h2>
                <ul className="mt-2 space-y-1 text-sm text-ink-2">{project.assumptions.map((a) => <li key={a}>• {a}</li>)}</ul>
              </div>
            )}
            {project.quoteTerms && (
              <div>
                <h2 className="font-semibold">Terms</h2>
                <ul className="mt-2 space-y-1 text-sm text-ink-2">{project.quoteTerms.split("\n").filter(Boolean).map((t) => <li key={t}>• {t.replace(/^[-•]\s*/, "")}</li>)}</ul>
              </div>
            )}
          </section>
        )}

        {project.quoteStatus === "sent" && (
          <section className="card mt-12 border-2 border-accent p-7">
            <h2 className="text-xl font-semibold">Ready to start?</h2>
            <p className="mt-1 mb-5 text-sm text-ink-2">Accept below and you&apos;ll be able to pay the first phase right away.</p>
            <AcceptForm token={token} total={money(total)} />
          </section>
        )}
        <p className="mt-16 text-center text-xs text-ink-3">Questions? Email <a className="underline" href={`mailto:${site.email}`}>{site.email}</a>. {site.name} · {site.owner}</p>
      </main>
    </div>
  );
}
