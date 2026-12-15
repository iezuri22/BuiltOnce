import { fmtDate, isoDate } from "@/lib/format";

type P = { id: number; name: string; startDate: string | null; endDate: string | null; status: string; paymentStatus?: string };

const day = (s: string) => new Date(s + "T12:00:00Z").getTime();

/** A simple Gantt-style timeline, shared by the studio and the client proposal. */
export function Timeline({ phases }: { phases: P[] }) {
  const dated = phases.filter((p) => p.startDate && p.endDate);
  if (!dated.length) return null;
  const min = Math.min(...dated.map((p) => day(p.startDate!)));
  const max = Math.max(...dated.map((p) => day(p.endDate!)));
  const span = Math.max(1, max - min);
  const today = day(isoDate(new Date()));
  const todayPct = ((today - min) / span) * 100;
  // Month ticks
  const ticks: { label: string; pct: number }[] = [];
  const d = new Date(min);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  while (d.getTime() < max) {
    ticks.push({ label: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), pct: ((d.getTime() - min) / span) * 100 });
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return (
    <div className="relative">
      <div className="relative mb-2 ml-[34%] h-4 text-[11px] text-ink-3 sm:ml-[28%]">
        {ticks.map((t) => (
          <span key={t.label + t.pct} className="absolute -translate-x-1/2" style={{ left: `${t.pct}%` }}>{t.label}</span>
        ))}
      </div>
      <ul className="space-y-2">
        {dated.map((p) => {
          const left = ((day(p.startDate!) - min) / span) * 100;
          const width = Math.max(2, ((day(p.endDate!) - day(p.startDate!)) / span) * 100);
          const color = p.status === "done" ? "bg-ok" : p.status === "in_progress" ? "bg-accent" : "bg-ink-2/70";
          return (
            <li key={p.id} className="flex items-center gap-3">
              <div className="w-[34%] shrink-0 truncate text-sm sm:w-[28%]">
                <span className="font-medium">{p.name}</span>
                <span className="block text-[11px] text-ink-3">{fmtDate(p.startDate)} – {fmtDate(p.endDate)}</span>
              </div>
              <div className="relative h-7 flex-1 rounded-md bg-[#f1efe9]">
                <div className={`absolute top-1 bottom-1 rounded ${color}`} style={{ left: `${left}%`, width: `${width}%` }} />
                {todayPct >= 0 && todayPct <= 100 && <div className="absolute -top-1 -bottom-1 w-px bg-red-500" style={{ left: `${todayPct}%` }} />}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded bg-ink-2/70" />Planned</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded bg-accent" />In progress</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded bg-ok" />Done</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-px bg-red-500" />Today</span>
      </div>
    </div>
  );
}
