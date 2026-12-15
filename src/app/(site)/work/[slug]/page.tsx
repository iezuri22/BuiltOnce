import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { portfolio } from "@/lib/site";

export function generateStaticParams() {
  return portfolio.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = portfolio.find((p) => p.slug === slug);
  return item ? { title: item.title, description: item.oneLiner } : {};
}

export default async function CaseStudy({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = portfolio.find((p) => p.slug === slug);
  if (!item) notFound();
  const others = portfolio.filter((p) => p.slug !== slug && p.category === item.category).slice(0, 3);
  return (
    <article className="container-x py-16">
      <Link href="/work" className="text-sm text-ink-3 hover:text-ink">← All work</Link>
      <p className="eyebrow mt-8">{item.category}</p>
      <h1 className="h-display mt-2 max-w-3xl">{item.title}</h1>
      <p className="mt-5 max-w-2xl text-lg text-ink-2">{item.oneLiner}</p>
      {item.link && (
        <a href={item.link.href} className="btn-ghost mt-6" target="_blank" rel="noreferrer">{item.link.label} ↗</a>
      )}
      {item.image && (
        <div className="card mt-12 overflow-hidden shadow-lg">
          <Image src={item.image} alt={`${item.title} screenshot`} width={1800} height={1000} className="h-auto max-h-[640px] w-full object-cover object-top" />
        </div>
      )}
      <div className="mt-14 grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-10">
          <section>
            <h2 className="text-xl font-semibold">The challenge</h2>
            <p className="mt-3 leading-relaxed text-ink-2">{item.problem}</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">What I built</h2>
            <p className="mt-3 leading-relaxed text-ink-2">{item.solution}</p>
          </section>
        </div>
        <aside className="space-y-6">
          <div className="card p-6">
            <p className="label">Results</p>
            <ul className="space-y-2 text-sm">
              {item.outcomes.map((o) => (
                <li key={o} className="flex gap-2"><span className="text-accent">●</span>{o}</li>
              ))}
            </ul>
          </div>
          <div className="card p-6">
            <p className="label">Stack</p>
            <div className="flex flex-wrap gap-2">
              {item.stack.map((s) => <span key={s} className="pill">{s}</span>)}
            </div>
          </div>
          <div className="card bg-ink p-6 text-white">
            <p className="font-semibold">Need something like this?</p>
            <p className="mt-1 text-sm text-white/70">Tell me about your project and I&apos;ll reply with next steps.</p>
            <Link href="/start" className="btn mt-4 bg-white text-ink hover:bg-white/90">Start a project</Link>
          </div>
        </aside>
      </div>
      {others.length > 0 && (
        <section className="mt-20">
          <h2 className="text-xl font-semibold">More {item.category === "iOS app" ? "apps" : "work"}</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {others.map((o) => (
              <Link key={o.slug} href={`/work/${o.slug}`} className="card p-5 hover:border-ink-3">
                <p className="font-semibold">{o.title}</p>
                <p className="mt-1 text-sm text-ink-3">{o.oneLiner}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
