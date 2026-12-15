import type { Metadata } from "next";
import Link from "next/link";
import { maintenanceTiers } from "@/lib/site";
import { money } from "@/lib/format";

export const metadata: Metadata = {
  title: "Maintenance plans",
  description: "Monthly maintenance for websites, apps and platforms: updates, monitoring, backups and hours for changes every month.",
};

const faqs = [
  ["Do I need a plan if you didn't build my software?", "No, but I can take over existing apps and sites too. I start with a short audit so we both know what we're working with."],
  ["What happens to unused hours?", "They don't roll over. If you regularly need more, moving up a tier costs less than paying hourly."],
  ["Can I cancel?", "Yes, any time. Plans are month to month and billed automatically by card or bank transfer."],
  ["What isn't included?", "New features bigger than your monthly hours are quoted as their own phase, with a fixed price, before any work starts."],
];

export default function MaintenancePage() {
  return (
    <div className="container-x py-20">
      <p className="eyebrow">Maintenance</p>
      <h1 className="h-display mt-2 max-w-3xl">Launch is the beginning.</h1>
      <p className="mt-5 max-w-2xl text-lg text-ink-2">
        Pick a monthly plan and your software stays secure, up to date and improving, with someone who knows the code on call.
      </p>
      <div className="mt-14 grid gap-6 lg:grid-cols-3">
        {maintenanceTiers.map((t) => (
          <div key={t.id} className={`card flex flex-col p-7 ${t.highlight ? "border-2 border-accent shadow-lg" : ""}`}>
            {t.highlight && <span className="eyebrow mb-3">Most popular</span>}
            <h2 className="text-xl font-semibold">{t.name}</h2>
            <p className="text-sm text-ink-3">{t.for}</p>
            <p className="mt-5 text-4xl font-semibold tracking-tight">
              {money(t.monthlyCents)}<span className="text-base font-normal text-ink-3">/month</span>
            </p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm">
              {t.includes.map((i) => (
                <li key={i} className="flex gap-2"><span className="text-ok">✓</span>{i}</li>
              ))}
            </ul>
            <Link href={`/start?service=maintenance&plan=${t.id}`} className={t.highlight ? "btn-accent mt-8" : "btn-ghost mt-8"}>
              Choose {t.name}
            </Link>
          </div>
        ))}
      </div>
      <section className="mt-24 grid gap-8 md:grid-cols-2">
        {faqs.map(([q, a]) => (
          <div key={q}>
            <h3 className="font-semibold">{q}</h3>
            <p className="mt-2 text-sm text-ink-2">{a}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
