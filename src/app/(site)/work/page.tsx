import type { Metadata } from "next";
import { portfolio } from "@/lib/site";
import { WorkCard } from "@/components/WorkCard";

export const metadata: Metadata = {
  title: "Work",
  description: "Operations platforms, enterprise CRM rollouts, live dashboards, AI tools, iPhone apps and websites built by Ifeanyi Ezurike.",
};

const sections = [
  ["Platform", "Platforms"],
  ["Enterprise", "Enterprise"],
  ["Dashboards", "Dashboards"],
  ["AI", "AI tools"],
  ["iOS app", "iPhone apps"],
  ["Website", "Websites"],
] as const;

export default function WorkPage() {
  return (
    <div className="container-x py-20">
      <p className="eyebrow">Work</p>
      <h1 className="h-display mt-2 max-w-3xl">Things I&apos;ve designed, built and shipped.</h1>
      <p className="mt-5 max-w-2xl text-lg text-ink-2">
        From a platform a licensed home care agency runs on every day, to a CRM rollout for 2,000+ users, to apps on the App Store.
      </p>
      {sections.map(([cat, label]) => {
        const items = portfolio.filter((p) => p.category === cat);
        if (!items.length) return null;
        return (
          <section key={cat} className="mt-16">
            <h2 className="text-xl font-semibold">{label}</h2>
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((p) => (
                <WorkCard key={p.slug} item={p} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
