export function money(cents: number, opts: { cents?: boolean } = {}) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: opts.cents ? 2 : 0,
    minimumFractionDigits: opts.cents ? 2 : 0,
  }).format(cents / 100);
}

export function fmtDate(d: string | Date | null | undefined, style: "short" | "long" = "short") {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d.length === 10 ? d + "T12:00:00" : d) : d;
  return date.toLocaleDateString("en-US", style === "long"
    ? { month: "long", day: "numeric", year: "numeric" }
    : { month: "short", day: "numeric", year: "numeric" });
}

export function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

/** Next Monday on or after the given date (plans start on Mondays). */
export function nextMonday(from = new Date()) {
  const d = new Date(Date.UTC(from.getFullYear(), from.getMonth(), from.getDate(), 12));
  const day = d.getUTCDay();
  const add = day === 1 ? 0 : (8 - day) % 7;
  d.setUTCDate(d.getUTCDate() + add);
  return isoDate(d);
}

/** Lay phases back to back from a start date. Each phase ends on a Friday. */
export function schedule<T extends { durationWeeks: number }>(phases: T[], start: string) {
  let cursor = start;
  return phases.map((p) => {
    const weeks = Math.max(1, p.durationWeeks);
    const startDate = cursor;
    const endDate = addDays(startDate, weeks * 7 - 3);
    cursor = addDays(startDate, weeks * 7);
    return { ...p, startDate, endDate };
  });
}

export function cls(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}
