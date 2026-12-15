import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Empty } from "@/components/admin/ui";
import { money, fmtDate } from "@/lib/format";
import { site } from "@/lib/site";
import { createProject } from "../../actions";

export default async function ProjectsPage() {
  const db = await getDb();
  const [projects, clients, phases] = await Promise.all([
    db.select().from(schema.projects).orderBy(desc(schema.projects.createdAt)),
    db.select().from(schema.clients),
    db.select().from(schema.phases),
  ]);
  return (
    <>
      <PageHeader title="Projects" sub="Discovery → proposal → active → maintenance" />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="card overflow-x-auto">
          {projects.length === 0 ? <div className="p-6"><Empty>No projects yet.</Empty></div> : (
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-line bg-[#faf9f6] text-left text-xs uppercase tracking-wide text-ink-3">
                <tr><th className="px-5 py-3">Project</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Quote</th><th className="px-5 py-3">Value</th><th className="px-5 py-3">Timeline</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {projects.map((p) => {
                  const c = clients.find((x) => x.id === p.clientId);
                  const ph = phases.filter((x) => x.projectId === p.id);
                  const total = ph.reduce((s, x) => s + x.priceCents, 0);
                  const end = ph.map((x) => x.endDate).filter(Boolean).sort().at(-1);
                  return (
                    <tr key={p.id} className="hover:bg-[#faf9f6]">
                      <td className="px-5 py-3">
                        <Link href={`/admin/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                        <p className="text-xs text-ink-3">{c?.company ?? c?.name}</p>
                      </td>
                      <td className="px-5 py-3"><Badge>{p.status}</Badge></td>
                      <td className="px-5 py-3"><Badge>{p.quoteStatus}</Badge></td>
                      <td className="px-5 py-3">{total ? money(total) : "—"}</td>
                      <td className="px-5 py-3 text-ink-3">{p.startDate ? `${fmtDate(p.startDate)} → ${fmtDate(end)}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <form action={createProject} className="card h-fit space-y-3 p-5">
          <h2 className="font-semibold">New project</h2>
          {clients.length === 0 ? (
            <p className="text-sm text-ink-3">Create a <Link className="underline" href="/admin/clients">client</Link> first, or convert a lead.</p>
          ) : (
            <>
              <select name="clientId" required className="input">
                {clients.map((c) => <option key={c.id} value={c.id}>{c.company ?? c.name}</option>)}
              </select>
              <input name="name" required placeholder="Project name" className="input" />
              <div>
                <label className="label">Hourly rate ($)</label>
                <input name="hourlyRate" type="number" defaultValue={site.defaultHourlyRate} className="input" />
              </div>
              <button className="btn-primary btn-sm w-full">Create project</button>
            </>
          )}
        </form>
      </div>
    </>
  );
}
