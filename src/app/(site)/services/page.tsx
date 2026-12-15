import type { Metadata } from "next";
import Link from "next/link";
import { services, process_ } from "@/lib/site";

export const metadata: Metadata = {
  title: "Services",
  description: "Custom apps, operations platforms, CRM and Microsoft 365 implementation, dashboards, AI automation and websites.",
};

export default function ServicesPage() {
  return (
    <div className="container-x py-20">
      <p className="eyebrow">Services</p>
      <h1 className="h-display mt-2 max-w-3xl">One partner for the whole build.</h1>
      <p className="mt-5 max-w-2xl text-lg text-ink-2">
        I handle discovery, requirements, design, development, testing, training and support myself, so nothing gets lost between handoffs.
      </p>
      <div className="mt-16 space-y-5">
        {services.map((s) => (
          <section key={s.slug} id={s.slug} className="card scroll-mt-24 p-7 sm:grid sm:grid-cols-[1.3fr_1fr] sm:gap-10">
            <div>
              <h2 className="text-2xl font-semibold">{s.title}</h2>
              <p className="mt-3 text-ink-2">{s.blurb}</p>
            </div>
            <ul className="mt-5 space-y-2 text-sm sm:mt-0">
              {s.examples.map((e) => (
                <li key={e} className="flex gap-2"><span className="text-accent">→</span>{e}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="mt-24">
        <h2 className="h-section">How projects are priced</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <div className="card p-6">
            <h3 className="font-semibold">Fixed price per phase</h3>
            <p className="mt-2 text-sm text-ink-2">After discovery you get a written plan broken into phases. Each phase has its own deliverables, dates and price.</p>
          </div>
          <div className="card p-6">
            <h3 className="font-semibold">Pay as each phase starts</h3>
            <p className="mt-2 text-sm text-ink-2">Pay online by card or bank transfer. You never pay for a phase before seeing the one before it.</p>
          </div>
          <div className="card p-6">
            <h3 className="font-semibold">Monthly care after launch</h3>
            <p className="mt-2 text-sm text-ink-2">An optional <Link href="/maintenance" className="underline">maintenance plan</Link> keeps things secure, updated and improving.</p>
          </div>
        </div>
        <ol className="mt-10 space-y-3">
          {process_.map((p, i) => (
            <li key={p.step} className="flex gap-4 text-sm">
              <span className="font-mono text-accent">0{i + 1}</span>
              <span><b>{p.step}.</b> <span className="text-ink-2">{p.text}</span></span>
            </li>
          ))}
        </ol>
        <Link href="/start" className="btn-accent mt-10">Start a project</Link>
      </section>
    </div>
  );
}
