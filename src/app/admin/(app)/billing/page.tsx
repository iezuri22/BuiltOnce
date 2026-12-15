import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Section, Stat, Empty } from "@/components/admin/ui";
import { money, fmtDate } from "@/lib/format";
import { stripeEnabled } from "@/lib/stripe";

export default async function BillingPage() {
  const db = await getDb();
  const [payments, plans, projects, clients] = await Promise.all([
    db.select().from(schema.payments).orderBy(desc(schema.payments.createdAt)),
    db.select().from(schema.maintenancePlans).orderBy(desc(schema.maintenancePlans.createdAt)),
    db.select().from(schema.projects),
    db.select().from(schema.clients),
  ]);
  const project = (id: number | null) => projects.find((p) => p.id === id);
  const clientOf = (projectId: number | null) => {
    const p = project(projectId);
    const c = clients.find((x) => x.id === p?.clientId);
    return c?.company ?? c?.name ?? "";
  };
  const paid = payments.filter((p) => p.status === "paid");
  const year = new Date().getFullYear();
  const active = plans.filter((m) => m.status === "active");
  const mrr = active.reduce((s, m) => s + m.monthlyCents, 0);

  // Last 6 months of collections for a quick trend.
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const sum = paid.filter((p) => p.paidAt && `${p.paidAt.getFullYear()}-${p.paidAt.getMonth()}` === key).reduce((s, p) => s + p.amountCents, 0);
    return { label: d.toLocaleDateString("en-US", { month: "short" }), sum };
  });
  const peak = Math.max(1, ...months.map((m) => m.sum));

  return (
    <>
      <PageHeader title="Billing" sub={stripeEnabled() ? "Stripe is connected. Payments and subscriptions sync automatically." : "Stripe isn't connected yet. Payments are recorded by hand."} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Collected this year" value={money(paid.filter((p) => p.paidAt?.getFullYear() === year).reduce((s, p) => s + p.amountCents, 0))} />
        <Stat label="Project payments" value={money(paid.filter((p) => p.kind !== "maintenance").reduce((s, p) => s + p.amountCents, 0))} sub="All time" />
        <Stat label="Maintenance MRR" value={money(mrr)} sub={`${active.length} active · ${money(mrr * 12)} a year`} tone="accent" />
        <Stat label="Past due" value={plans.filter((m) => m.status === "past_due").length} sub="Maintenance plans with a failed payment" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Section title="Collections, last 6 months">
          <div className="flex h-40 items-end gap-3">
            {months.map((m) => (
              <div key={m.label} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[11px] text-ink-3">{m.sum ? money(m.sum) : ""}</span>
                <div className="w-full rounded-t-md bg-ink" style={{ height: `${(m.sum / peak) * 100}%`, minHeight: m.sum ? 4 : 1 }} />
                <span className="text-xs text-ink-3">{m.label}</span>
              </div>
            ))}
          </div>
        </Section>
        <Section title="Maintenance plans">
          {plans.length === 0 ? <Empty>No plans yet. Offer one from a project&apos;s Maintenance section.</Empty> : (
            <ul className="divide-y divide-line">
              {plans.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <Link href={`/admin/projects/${m.projectId}#maintenance`} className="min-w-0">
                    <span className="block truncate font-medium">{clientOf(m.projectId)} · {m.tier}</span>
                    <span className="block truncate text-xs text-ink-3">{project(m.projectId)?.name}{m.startedAt ? ` · since ${fmtDate(m.startedAt)}` : ""}</span>
                  </Link>
                  <span className="flex shrink-0 items-center gap-2">{money(m.monthlyCents)}/mo <Badge>{m.status}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <div className="mt-6">
        <Section title="All payments">
          {payments.length === 0 ? <Empty>No payments yet.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-ink-3">
                  <tr><th className="py-2">Date</th><th>Client</th><th>For</th><th>Method</th><th className="text-right">Amount</th><th className="text-right">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5">{fmtDate(p.paidAt ?? p.createdAt)}</td>
                      <td>{clientOf(p.projectId)}</td>
                      <td><Link className="hover:underline" href={`/admin/projects/${p.projectId}#payments`}>{project(p.projectId)?.name}</Link> <span className="text-ink-3">· {p.kind}</span></td>
                      <td className="capitalize">{p.method}</td>
                      <td className="text-right">{money(p.amountCents, { cents: true })}</td>
                      <td className="text-right"><Badge>{p.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
    </>
  );
}
