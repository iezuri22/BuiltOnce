import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PageHeader, Empty } from "@/components/admin/ui";
import { money } from "@/lib/format";
import { createClient } from "../../actions";

export default async function ClientsPage() {
  const db = await getDb();
  const [clients, projects, payments, plans] = await Promise.all([
    db.select().from(schema.clients).orderBy(desc(schema.clients.createdAt)),
    db.select().from(schema.projects),
    db.select().from(schema.payments),
    db.select().from(schema.maintenancePlans),
  ]);
  return (
    <>
      <PageHeader title="Clients" />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="card overflow-hidden">
          {clients.length === 0 ? (
            <div className="p-6"><Empty>No clients yet.</Empty></div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-[#faf9f6] text-left text-xs uppercase tracking-wide text-ink-3">
                <tr><th className="px-5 py-3">Client</th><th className="px-5 py-3">Projects</th><th className="px-5 py-3">Paid to date</th><th className="px-5 py-3">Maintenance</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clients.map((c) => {
                  const ps = projects.filter((p) => p.clientId === c.id);
                  const ids = new Set(ps.map((p) => p.id));
                  const paid = payments.filter((p) => p.status === "paid" && p.projectId && ids.has(p.projectId)).reduce((s, p) => s + p.amountCents, 0);
                  const mrr = plans.filter((m) => ids.has(m.projectId) && m.status === "active").reduce((s, m) => s + m.monthlyCents, 0);
                  return (
                    <tr key={c.id} className="hover:bg-[#faf9f6]">
                      <td className="px-5 py-3">
                        <Link href={`/admin/clients/${c.id}`} className="font-medium hover:underline">{c.company ?? c.name}</Link>
                        <p className="text-xs text-ink-3">{c.company ? c.name : ""} {c.email}</p>
                      </td>
                      <td className="px-5 py-3">{ps.length}</td>
                      <td className="px-5 py-3">{money(paid)}</td>
                      <td className="px-5 py-3">{mrr ? `${money(mrr)}/mo` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <form action={createClient} className="card h-fit space-y-3 p-5">
          <h2 className="font-semibold">New client</h2>
          <input name="name" placeholder="Contact name" required className="input" />
          <input name="company" placeholder="Organization" className="input" />
          <input name="email" type="email" placeholder="Email" className="input" />
          <input name="phone" placeholder="Phone" className="input" />
          <button className="btn-primary btn-sm w-full">Create client</button>
        </form>
      </div>
    </>
  );
}
