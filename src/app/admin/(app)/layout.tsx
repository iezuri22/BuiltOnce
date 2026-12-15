import Link from "next/link";
import { eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { getDb, schema } from "@/db";
import { Logo } from "@/components/Logo";
import { AdminNav } from "@/components/admin/AdminNav";
import { logout } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Studio", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const db = await getDb();
  const newLeads = (await db.select({ id: schema.leads.id }).from(schema.leads).where(eq(schema.leads.status, "new"))).length;
  return (
    <div className="min-h-screen bg-[#f4f3ef] lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="border-b border-line bg-[#efede7] p-4 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="mb-6 flex items-center justify-between lg:block">
          <Logo href="/admin" />
          <p className="mt-1 hidden text-xs text-ink-3 lg:block">Studio</p>
        </div>
        <AdminNav newLeads={newLeads} />
        <div className="mt-6 hidden space-y-1 border-t border-line pt-4 text-xs text-ink-3 lg:block">
          <Link href="/" className="block hover:text-ink">View public site ↗</Link>
          <form action={logout}><button className="hover:text-ink">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0 p-5 sm:p-8">{children}</div>
    </div>
  );
}
