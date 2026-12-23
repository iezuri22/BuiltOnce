/** Small, dependency-free helpers shared across the app. */

const ALPHABET = "0123456789abcdefghijkmnopqrstuvwxyz";

export function randomId(length = 12): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

/** Unguessable token for client-facing links (proposal, invoice, maintenance). */
export function randomToken(): string {
  return randomId(28);
}

export function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Where the business is, from Settings. Moments are stored in UTC and shown in its time, so an evening's work isn't dated tomorrow. */
export const DEFAULT_TIME_ZONE = "America/Phoenix";
let zone = DEFAULT_TIME_ZONE;
let days = new Intl.DateTimeFormat("en-CA", { timeZone: zone });

export function setTimeZone(name: string): void {
  if (name === zone) return;
  try {
    days = new Intl.DateTimeFormat("en-CA", { timeZone: name });
    zone = name;
  } catch {
    // Not a time zone: keep the one we have.
  }
}

/** The day something happened where the business is, as YYYY-MM-DD. A plain date stays as it is. */
export function dayOf(iso: string): string {
  if (iso.length <= 10) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : days.format(d);
}

export function todayIso(): string {
  return dayOf(new Date().toISOString());
}

export function addDays(dateIso: string, days: number): string {
  const d = new Date(dateIso.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatMoney(cents: number | null | undefined, opts: { whole?: boolean } = {}): string {
  const value = (cents ?? 0) / 100;
  const whole = opts.whole ?? Number.isInteger(value);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(value);
}

/** "$18.5K": for tiles and axes, where the cents don't matter. */
export function compactMoney(cents: number): string {
  const d = cents / 100;
  if (d >= 1_000_000) return `$${(d / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (d >= 10_000) return `$${(d / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return formatMoney(cents);
}

/** Parse "$1,250.50" / "1250.5" / "1250" into cents. Returns null for blanks or garbage. */
export function parseMoneyToCents(input: unknown): number | null {
  if (input === null || input === undefined) return null;
  const cleaned = String(input).replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function formatDate(iso: string | null | undefined, style: "short" | "long" = "short"): string {
  if (!iso) return "—";
  const d = new Date(dayOf(iso) + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: style === "long" ? "long" : "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** "Tuesday, December 22" */
export function formatWeekday(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(new Date(dayOf(iso) + "T00:00:00Z"));
}

/** A moment with its time: "Dec 22, 5:14 PM". */
export function formatMoment(iso: string, opts: Intl.DateTimeFormatOptions = {}): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...opts }).format(d);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function clampText(input: string, max: number): string {
  const s = input.trim();
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

/** Split a textarea into trimmed non-empty lines, stripping bullet markers. */
export function lines(input: string | null | undefined): string[] {
  return String(input ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

export function isEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Plain text as safe HTML, with web addresses made into links. Line breaks are left to CSS (white-space: pre-wrap). */
export function linkify(text: string): string {
  return text
    .split(/(https?:\/\/[^\s<>"]+)/)
    .map((part, i) => {
      if (i % 2 === 0) return escapeHtml(part);
      const url = part.replace(/[.,;:!?)\]']+$/, "");
      return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(url)}</a>${escapeHtml(part.slice(url.length))}`;
    })
    .join("");
}

/**
 * Tiny, safe markdown renderer for content we write ourselves (case studies, articles).
 * Supports headings, paragraphs, bullet lists, bold, italics and links. Escapes everything else.
 * With `breaks`, each line stays on its own line, as meeting notes are written.
 */
export function renderMarkdown(md: string, opts: { breaks?: boolean } = {}): string {
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)|https?:\/\/(?:(?!&(?:quot|lt|gt|#39);)[^\s<>)*])+(?<![.,;:!?])/g, (url, text?: string, href?: string) =>
        text ? `<a href="${href}">${text}</a>` : `<a href="${url}" target="_blank" rel="noopener">${url}</a>`,
      );
  const out: string[] = [];
  let list: string[] | null = null;
  let tag = "ul";
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${opts.breaks ? para.map(inline).join("<br>") : inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${tag}>${list.map((li) => `<li>${inline(li)}</li>`).join("")}</${tag}>`);
    list = null;
  };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*(?:[-*•]|(\d{1,2})[.)])\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      flushList();
      const level = Math.min(heading[1].length + 1, 4);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (bullet) {
      flushPara();
      const kind = bullet[1] ? "ol" : "ul";
      if (kind !== tag) flushList();
      tag = kind;
      (list ??= []).push(bullet[2]);
    } else if (line.trim() === "") {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return out.join("\n");
}

/** "Dec 26", with the year only when it could be mistaken for another one. */
export function shortDate(iso: string | null | undefined): string {
  const full = formatDate(iso);
  const near = iso && (iso.slice(0, 4) === todayIso().slice(0, 4) || Math.abs(Date.parse(iso) - Date.now()) < 200 * 86_400_000);
  return near ? full.replace(/, \d{4}$/, "") : full;
}

/** Dates written for a computer, the way people say them: "moves to 2027-01-20" becomes "moves to Jan 20". */
export const sayDates = (text: string) => text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => (Number.isNaN(Date.parse(d)) ? d : shortDate(d)));
