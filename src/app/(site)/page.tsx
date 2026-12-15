import Link from "next/link";
import Image from "next/image";
import { site, services, portfolio, maintenanceTiers, process_ } from "@/lib/site";
import { WorkCard } from "@/components/WorkCard";
import { money } from "@/lib/format";

const stats = [
  { n: "168", l: "screens shipped on one production platform" },
  { n: "2,000+", l: "users trained on systems I implemented" },
  { n: "15", l: "departments moved onto one CRM" },
  { n: "4", l: "apps live on the App Store" },
];

export default function Home() {
  const featured = portfolio.filter((p) => p.featured);
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_80%_0%,#fde3d8_0%,transparent_60%)]" />
        <div className="container-x relative grid items-center gap-12 py-20 sm:py-28 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <span className="pill gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" /> Booking new projects
            </span>
            <h1 className="h-display mt-5">
              Software that runs your business.
              <br />
              <span className="text-accent">{site.tagline}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-2">
              I&apos;m {site.owner}. I turn how your organization actually works into apps, platforms, dashboards and
              integrations, with a clear plan, a fixed price for every phase, and monthly care after launch.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/start" className="btn-accent">Start a project</Link>
              <Link href="/work" className="btn-ghost">See the work</Link>
            </div>
          </div>
          <div className="card relative hidden overflow-hidden shadow-xl lg:block">
            <Image src="/work/img-vtd-dash.jpg" alt="VitalTouch operations platform dashboard" width={1800} height={664} className="w-full" priority />
            <div className="border-t border-line p-4 text-sm">
              <p className="font-semibold">VitalTouch operations platform</p>
              <p className="text-ink-3">Hiring, compliance, visits, documents, phones and billing in one place.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="border-y border-line bg-white">
        <div className="container-x grid grid-cols-2 gap-6 py-10 md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l}>
              <p className="text-3xl font-semibold tracking-tight">{s.n}</p>
              <p className="mt-1 text-sm text-ink-3">{s.l}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Services */}
      <section className="container-x py-24">
        <p className="eyebrow">What I do</p>
        <h2 className="h-section mt-2 max-w-2xl">All the tech work, from first conversation to years of support.</h2>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <Link key={s.slug} href={`/services#${s.slug}`} className="card p-6 transition hover:border-ink-3">
              <h3 className="text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-ink-2">{s.blurb}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Work */}
      <section className="bg-white py-24">
        <div className="container-x">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Selected work</p>
              <h2 className="h-section mt-2">Built, launched, and still running.</h2>
            </div>
            <Link href="/work" className="btn-ghost">All projects</Link>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {featured.map((p) => (
              <WorkCard key={p.slug} item={p} />
            ))}
          </div>
        </div>
      </section>

      {/* Process */}
      <section className="container-x py-24">
        <p className="eyebrow">How it works</p>
        <h2 className="h-section mt-2 max-w-2xl">You always know what&apos;s next and what it costs.</h2>
        <ol className="mt-12 grid gap-5 md:grid-cols-5">
          {process_.map((p, i) => (
            <li key={p.step} className="card p-5">
              <span className="font-mono text-xs text-accent">0{i + 1}</span>
              <h3 className="mt-2 font-semibold">{p.step}</h3>
              <p className="mt-2 text-sm text-ink-2">{p.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Maintenance teaser */}
      <section className="bg-ink py-24 text-white">
        <div className="container-x grid gap-12 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <p className="eyebrow">After launch</p>
            <h2 className="h-section mt-2">Monthly maintenance, so it keeps working.</h2>
            <p className="mt-4 text-white/70">
              Software isn&apos;t done at launch. A maintenance plan covers security updates, monitoring, backups and a set
              number of hours each month for changes, billed automatically.
            </p>
            <Link href="/maintenance" className="btn mt-8 bg-white text-ink hover:bg-white/90">Compare plans</Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {maintenanceTiers.map((t) => (
              <div key={t.id} className={`rounded-2xl border p-5 ${t.highlight ? "border-accent bg-white/5" : "border-white/15"}`}>
                <p className="text-sm text-white/60">{t.name}</p>
                <p className="mt-1 text-2xl font-semibold">{money(t.monthlyCents)}<span className="text-sm font-normal text-white/60">/mo</span></p>
                <p className="mt-2 text-sm text-white/70">{t.for}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="container-x py-24 text-center">
        <h2 className="h-section mx-auto max-w-2xl">Tell me what you need built.</h2>
        <p className="mx-auto mt-4 max-w-xl text-ink-2">
          Share a few details and I&apos;ll reply {site.responseTime} with next steps and times for a free discovery call.
        </p>
        <Link href="/start" className="btn-accent mt-8">Start a project</Link>
      </section>
    </>
  );
}
