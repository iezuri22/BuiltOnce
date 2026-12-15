import { cls } from "@/lib/format";

const tones: Record<string, string> = {
  gray: "bg-gray-100 text-gray-700",
  green: "bg-green-100 text-green-800",
  amber: "bg-amber-100 text-amber-800",
  blue: "bg-blue-100 text-blue-800",
  red: "bg-red-100 text-red-700",
  accent: "bg-accent-soft text-accent-dark",
  ink: "bg-ink text-white",
};

const statusTone: Record<string, keyof typeof tones> = {
  new: "accent", contacted: "blue", discovery: "blue", proposal: "amber", won: "green", lost: "gray",
  active: "green", maintenance: "ink", closed: "gray",
  draft: "gray", sent: "amber", accepted: "green", declined: "red",
  planned: "gray", in_progress: "blue", done: "green",
  unpaid: "gray", pending: "amber", paid: "green", failed: "red", refunded: "gray",
  proposed: "amber", past_due: "red", canceled: "gray", published: "green",
  must: "red", should: "amber", could: "gray",
};

export function Badge({ children, tone }: { children: React.ReactNode; tone?: keyof typeof tones }) {
  const key = typeof children === "string" ? children : "";
  const t = tone ?? statusTone[key] ?? "gray";
  return (
    <span className={cls("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize", tones[t])}>
      {typeof children === "string" ? children.replace("_", " ") : children}
    </span>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-3">{sub}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "accent" }) {
  return (
    <div className={cls("card p-5", tone === "accent" && "border-accent/40 bg-accent-soft/40")}>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

export function Section({ title, sub, actions, children, id }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-6 p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {sub && <p className="mt-0.5 text-sm text-ink-3">{sub}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-3">{children}</p>;
}
