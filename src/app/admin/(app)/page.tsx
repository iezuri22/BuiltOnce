import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Section, Stat, Empty } from "@/components/admin/ui";
import { money, fmtDate, isoDate, addDays } from "@/lib/format";

export default async function Dashboard() {
  const db = await getDb();
  const [leads, projects, phases, payments, plans, clients] = await Promise.all([
    db.select().from(schema.leads).orderBy(desc(schema.leads.createdAt)),
    db.select().from(schema.projects),
    db.select().from(schema.phases),
    db.select().from(schema.payments),
    db.select().from(schema.maintenancePlans),
    db.select().from(schema.clients),
  ]);
  const clientName = (id: number) => {
    const c = clients.find((x) => x.id === id);
    return c?.company ?? c?.name ?? "";
  };
  const projectById = new Map(projects.map((p) => [p.id, p]));

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const paid = payments.filter((p) => p.status === "paid");
  const collectedMonth = paid.filter((p) => p.paidAt && p.paidAt >= monthStart).reduce((s, p) => s + p.amountCents, 0);
  const collectedYear = paid.filter((p) => p.paidAt && p.paidAt.getFullYear() === now.getFullYear()).reduce((s, p) => s + p.amountCents, 0);
  const mrr = plans.filter((m) => m.status === "active").reduce((s, m) => s + m.monthlyCents, 0);
  const pipeline = phases.filter((ph) => projectById.get(ph.projectId)?.quoteStatus === "sent").reduce((s, ph) => s + ph.priceCents, 0);
  const outstanding = phases
    .filter((ph) => projectById.get(ph.projectId)?.quoteStatus === "accepted" && ph.paymentStatus !== "paid")
    .reduce((s, ph) => s + ph.priceCents, 0);
  const newLeads = leads.filter((l) => l.status === "new");

  const today = isoDate(now);
  const soon = addDays(today, 21);
  const upcoming = phases
    .filter((ph) => ph.status !== "done" && ph.endDate && ph.endDate <= soon && ["active", "maintenance"].includes(projectById.get(ph.projectId)?.status ?? ""))
    .sort((a, b) => (a.endDate ?? "").localeCompare(b.endDate ?? ""));
  const activeProjects = projects.filter(
    (p) =>
      ["discovery", "proposal", "active"].includes(p.status) ||
      (p.status === "maintenance" && phases.some((ph) => ph.projectId === p.id && ph.status !== "done")),
  );
  const awaitingPayment = phases.filter(
    (ph) => projectById.get(ph.projectId)?.quoteStatus === "accepted" && ph.paymentStatus === "unpaid" && ph.status !== "planned",
  );

  return (
    <>
      <PageHeader title="Dashboard" sub={now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}>
        <Link href="/admin/projects?new=1" className="btn-primary btn-sm">New project</Link>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="New leads" value={newLeads.length} sub={`${leads.length} all time`} tone={newLeads.length ? "accent" : undefined} />
        <Stat label="Quotes out" value={money(pipeline)} sub="Sent, waiting on a yes" />
        <Stat label="Booked, unpaid" value={money(outstanding)} sub="Accepted phases not yet paid" />
        <Stat label="Collected" value={money(collectedMonth)} sub={`${money(collectedYear)} this year`} />
        <Stat label="Maintenance MRR" value={money(mrr)} sub={`${plans.filter((m) => m.status === "active").length} active plans · ${money(mrr * 12)}/yr`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title="New leads" actions={<Link href="/admin/leads" className="text-sm text-ink-3 hover:text-ink">All leads →</Link>}>
          {newLeads.length === 0 ? (
            <Empty>No new leads. Try a post from Marketing.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {newLeads.slice(0, 6).map((l) => (
                <li key={l.id} className="py-3">
                  <Link href={`/admin/leads#lead-${l.id}`} className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{l.name}{l.company && <span className="text-ink-3"> · {l.company}</span>}</span>
                    <span className="shrink-0 text-xs text-ink-3">{fmtDate(l.createdAt)}</span>
                  </Link>
                  <p className="mt-0.5 line-clamp-1 text-sm text-ink-3">{l.service ?? ""} {l.budget ? `· ${l.budget}` : ""} — {l.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Due in the next 3 weeks" sub="Phase end dates on active projects">
          {upcoming.length === 0 ? (
            <Empty>Nothing due soon.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((ph) => {
                const p = projectById.get(ph.projectId)!;
                const late = (ph.endDate ?? "") < today;
                return (
                  <li key={ph.id} className="flex items-center justify-between gap-3 py-3">
                    <Link href={`/admin/projects/${p.id}#plan`} className="min-w-0">
                      <p className="truncate font-medium">{ph.name}</p>
                      <p className="truncate text-sm text-ink-3">{p.name} · {clientName(p.clientId)}</p>
                    </Link>
                    <span className={`shrink-0 text-sm ${late ? "font-semibold text-red-600" : "text-ink-2"}`}>{late ? "Late · " : ""}{fmtDate(ph.endDate)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Projects in flight" actions={<Link href="/admin/projects" className="text-sm text-ink-3 hover:text-ink">All projects →</Link>}>
          {activeProjects.length === 0 ? (
            <Empty>No projects yet. Convert a lead or create one.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {activeProjects.map((p) => {
                const ph = phases.filter((x) => x.projectId === p.id);
                const done = ph.filter((x) => x.status === "done").length;
                return (
                  <li key={p.id} className="py-3">
                    <Link href={`/admin/projects/${p.id}`} className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="text-sm text-ink-3">{clientName(p.clientId)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {ph.length > 0 && <span className="text-xs text-ink-3">{done}/{ph.length} phases</span>}
                        <Badge>{p.status}</Badge>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Ready to invoice" sub="Accepted phases that have started but aren't paid">
          {awaitingPayment.length === 0 ? (
            <Empty>Nothing waiting on payment.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {awaitingPayment.map((ph) => {
                const p = projectById.get(ph.projectId)!;
                return (
                  <li key={ph.id} className="flex items-center justify-between py-3">
                    <Link href={`/admin/projects/${p.id}#payments`}>
                      <p className="font-medium">{ph.name}</p>
                      <p className="text-sm text-ink-3">{p.name}</p>
                    </Link>
                    <span className="font-semibold">{money(ph.priceCents)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
