import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Empty } from "@/components/admin/ui";
import { fmtDate } from "@/lib/format";
import { addLead, convertLead, setLeadStatus } from "../../actions";

const statuses = ["new", "contacted", "discovery", "proposal", "won", "lost"];

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const db = await getDb();
  const all = await db.select().from(schema.leads).orderBy(desc(schema.leads.createdAt));
  const leads = status ? all.filter((l) => l.status === status) : all.filter((l) => l.status !== "lost");
  return (
    <>
      <PageHeader title="Leads" sub="Inquiries from the website and referrals. Convert one to start discovery." />
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href="/admin/leads" className={`pill ${!status ? "border-ink" : ""}`}>Open ({all.filter((l) => l.status !== "lost").length})</Link>
        {statuses.map((s) => (
          <Link key={s} href={`/admin/leads?status=${s}`} className={`pill capitalize ${status === s ? "border-ink" : ""}`}>
            {s} ({all.filter((l) => l.status === s).length})
          </Link>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {leads.length === 0 && <Empty>No leads here yet.</Empty>}
          {leads.map((l) => (
            <article key={l.id} id={`lead-${l.id}`} className="card scroll-mt-6 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{l.name}{l.company && <span className="font-normal text-ink-3"> · {l.company}</span>}</h2>
                  <p className="text-sm text-ink-3">
                    <a href={`mailto:${l.email}`} className="hover:text-ink">{l.email}</a>
                    {l.phone && ` · ${l.phone}`} · {fmtDate(l.createdAt)} · via {l.source}
                  </p>
                </div>
                <Badge>{l.status}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {l.service && <span className="pill">{l.service}</span>}
                {l.budget && <span className="pill">{l.budget}</span>}
                {l.timeline && <span className="pill">{l.timeline}</span>}
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm">{l.message}</p>
              {l.aiSummary && (
                <div className="mt-4 rounded-xl bg-[#f6f5f1] p-4 text-sm">
                  <p className="label">AI triage</p>
                  <p className="whitespace-pre-wrap text-ink-2">{l.aiSummary}</p>
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <a href={`mailto:${l.email}?subject=${encodeURIComponent("Re: your project inquiry")}`} className="btn-ghost btn-sm">Reply</a>
                {l.clientId ? (
                  <Link href={`/admin/clients/${l.clientId}`} className="btn-ghost btn-sm">Open client</Link>
                ) : (
                  <form action={convertLead.bind(null, l.id)}>
                    <button className="btn-primary btn-sm">Convert to project</button>
                  </form>
                )}
                <span className="ml-auto flex flex-wrap gap-1">
                  {statuses.filter((s) => s !== l.status).map((s) => (
                    <form key={s} action={setLeadStatus.bind(null, l.id, s)}>
                      <button className="rounded-full px-2 py-1 text-xs capitalize text-ink-3 hover:bg-[#f0eee8] hover:text-ink">{s}</button>
                    </form>
                  ))}
                </span>
              </div>
            </article>
          ))}
        </div>
        <aside>
          <form action={addLead} className="card space-y-3 p-5">
            <h2 className="font-semibold">Add a lead by hand</h2>
            <p className="text-xs text-ink-3">Referrals, event contacts, Please Follow-Up scans.</p>
            <input name="name" placeholder="Name" required className="input" />
            <input name="email" placeholder="Email" className="input" />
            <input name="company" placeholder="Organization" className="input" />
            <select name="source" className="input" defaultValue="referral">
              <option value="referral">Referral</option>
              <option value="event">Event</option>
              <option value="linkedin">LinkedIn</option>
              <option value="outreach">Outreach</option>
              <option value="other">Other</option>
            </select>
            <textarea name="message" placeholder="What they need" rows={3} className="input" />
            <button className="btn-primary btn-sm w-full">Add lead</button>
          </form>
        </aside>
      </div>
    </>
  );
}
