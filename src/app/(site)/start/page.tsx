import type { Metadata } from "next";
import { StartForm } from "./StartForm";

export const metadata: Metadata = {
  title: "Start a project",
  description: "Tell me what you need built. I reply within one business day with next steps and times for a free discovery call.",
};

const next = [
  ["Free discovery call", "30 minutes to understand your goals and how the work happens today."],
  ["Written requirements", "I send back what I heard as clear requirements so you can correct anything."],
  ["Phased plan and quote", "A timeline with a fixed price per phase. Accept and pay online when you're ready."],
];

export default async function StartPage({ searchParams }: { searchParams: Promise<{ service?: string; plan?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="container-x grid gap-14 py-20 lg:grid-cols-[1fr_1.3fr]">
      <div>
        <p className="eyebrow">Start a project</p>
        <h1 className="h-display mt-2">Let&apos;s build it once, properly.</h1>
        <p className="mt-5 text-lg text-ink-2">A few details now saves us both time on the call.</p>
        <ol className="mt-10 space-y-6">
          {next.map(([t, d], i) => (
            <li key={t} className="flex gap-4">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span>
              <div>
                <p className="font-semibold">{t}</p>
                <p className="text-sm text-ink-2">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <StartForm defaultService={sp.service} plan={sp.plan} />
    </div>
  );
}
