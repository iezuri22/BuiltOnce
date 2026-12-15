import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Badge, PageHeader, Section, Stat, Empty } from "@/components/admin/ui";
import { CopyButton } from "@/components/admin/ActionButton";
import { contentKinds } from "@/lib/ai";
import { portfolio, site } from "@/lib/site";
import { fmtDate } from "@/lib/format";
import { saveDraft, deleteDraft } from "../../actions";
import { Generator } from "./Generator";

const ideas = [
  { kind: "case_study", topic: portfolio[0].title },
  { kind: "linkedin", topic: "Why every phase of a project should have its own price" },
  { kind: "linkedin", topic: "Turning meeting notes into tasks automatically (War Room)" },
  { kind: "outreach", topic: "Home care agencies still running on paper forms" },
  { kind: "outreach", topic: "Nonprofits replacing manual status decks with live dashboards" },
  { kind: "newsletter", topic: "What a monthly maintenance plan actually covers" },
  { kind: "service_page", topic: "CRM and Microsoft 365 implementation" },
];

export default async function MarketingPage() {
  const db = await getDb();
  const [drafts, leads] = await Promise.all([
    db.select().from(schema.contentDrafts).orderBy(desc(schema.contentDrafts.createdAt)),
    db.select().from(schema.leads),
  ]);
  const since = thirtyDaysAgo();
  const recent = leads.filter((l) => l.createdAt >= since);
  const won = leads.filter((l) => l.status === "won").length;
  const bySource = Object.entries(
    leads.reduce<Record<string, number>>((acc, l) => ((acc[l.source] = (acc[l.source] ?? 0) + 1), acc), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader title="Marketing" sub="Write posts, case studies and outreach from your real work, and see where leads come from." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Leads, last 30 days" value={recent.length} />
        <Stat label="Win rate" value={leads.length ? `${Math.round((won / leads.length) * 100)}%` : "—"} sub={`${won} won of ${leads.length}`} />
        <Stat label="Top source" value={bySource[0]?.[0] ?? "—"} sub={bySource.map(([s, n]) => `${s} ${n}`).join(" · ")} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Generator kinds={contentKinds} ideas={ideas} />
        <Section title="Share kit" sub="Links worth putting everywhere">
          <ul className="space-y-3 text-sm">
            {[
              ["Start a project", `${site.url}/start`],
              ["Maintenance plans", `${site.url}/maintenance`],
              ["Portfolio", `${site.url}/work`],
              ["Featured case study", `${site.url}/work/${portfolio[0].slug}`],
            ].map(([label, url]) => (
              <li key={url} className="flex items-center justify-between gap-2">
                <span className="min-w-0"><span className="font-medium">{label}</span><span className="block truncate text-xs text-ink-3">{url}</span></span>
                <CopyButton text={url} />
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs text-ink-3">Add <code>?ref=linkedin</code> (or any tag) to a link and leads from it are tagged with that source. Add event contacts by hand on the <Link href="/admin/leads" className="underline">Leads</Link> page.</p>
        </Section>
      </div>
      <h2 className="mt-10 mb-4 text-lg font-semibold">Drafts</h2>
      {drafts.length === 0 ? <Empty>No drafts yet. Write one above.</Empty> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {drafts.map((d) => (
            <form key={d.id} action={saveDraft} className="card flex flex-col gap-3 p-5">
              <input type="hidden" name="id" value={d.id} />
              <div className="flex items-center justify-between gap-2 text-xs text-ink-3">
                <span>{contentKinds[d.kind as keyof typeof contentKinds] ?? d.kind} · {fmtDate(d.createdAt)}</span>
                <Badge>{d.status}</Badge>
              </div>
              <input name="title" defaultValue={d.title} className="input font-semibold" />
              <textarea name="body" defaultValue={d.body} rows={10} className="input text-sm leading-relaxed" />
              <div className="flex flex-wrap items-center gap-2">
                <select name="status" defaultValue={d.status} className="input w-auto py-1.5 text-xs">
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
                <button className="btn-primary btn-sm">Save</button>
                <CopyButton text={`${d.title}\n\n${d.body}`} />
                <button formAction={deleteDraft.bind(null, d.id)} className="ml-auto text-xs text-red-600 hover:underline">Delete</button>
              </div>
            </form>
          ))}
        </div>
      )}
    </>
  );
}

function thirtyDaysAgo() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d;
}
