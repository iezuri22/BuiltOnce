import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Section, Empty } from "@/components/admin/ui";
import { money, fmtDate } from "@/lib/format";
import { site } from "@/lib/site";
import { createProject, updateClient } from "../../../actions";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const db = await getDb();
  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, id));
  if (!client) notFound();
  const projects = await db.select().from(schema.projects).where(eq(schema.projects.clientId, id)).orderBy(desc(schema.projects.createdAt));
  const ids = new Set(projects.map((p) => p.id));
  const payments = (await db.select().from(schema.payments).orderBy(desc(schema.payments.createdAt))).filter((p) => p.projectId && ids.has(p.projectId));
  return (
    <>
      <PageHeader title={client.company ?? client.name} sub={client.company ? client.name : client.email}>
        <Link href="/admin/clients" className="btn-ghost btn-sm">All clients</Link>
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Section title="Projects">
            {projects.length === 0 ? <Empty>No projects yet.</Empty> : (
              <ul className="divide-y divide-line">
                {projects.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-3">
                    <Link href={`/admin/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                    <span className="flex gap-2"><Badge>{p.quoteStatus}</Badge><Badge>{p.status}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
            <form action={createProject} className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5">
              <input type="hidden" name="clientId" value={client.id} />
              <input type="hidden" name="hourlyRate" value={site.defaultHourlyRate} />
              <input name="name" required placeholder="New project name" className="input flex-1" />
              <button className="btn-primary btn-sm">Create project</button>
            </form>
          </Section>
          <Section title="Payments">
            {payments.length === 0 ? <Empty>No payments yet.</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="flex justify-between py-2.5">
                    <span>{fmtDate(p.paidAt ?? p.createdAt)} · {p.kind} · {p.method}</span>
                    <span className="flex gap-2">{money(p.amountCents, { cents: true })} <Badge>{p.status}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        <form action={updateClient} className="card h-fit space-y-3 p-5">
          <h2 className="font-semibold">Details</h2>
          <input type="hidden" name="id" value={client.id} />
          <div><label className="label">Contact</label><input name="name" defaultValue={client.name} className="input" /></div>
          <div><label className="label">Organization</label><input name="company" defaultValue={client.company ?? ""} className="input" /></div>
          <div><label className="label">Email</label><input name="email" defaultValue={client.email ?? ""} className="input" /></div>
          <div><label className="label">Phone</label><input name="phone" defaultValue={client.phone ?? ""} className="input" /></div>
          <div><label className="label">Notes</label><textarea name="notes" rows={5} defaultValue={client.notes ?? ""} className="input" /></div>
          <button className="btn-primary btn-sm">Save</button>
        </form>
      </div>
    </>
  );
}
