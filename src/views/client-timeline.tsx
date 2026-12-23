import { HEALTH, type Health } from "../lib/progress";
import { type Happening, type Period, type Timeline, byPhase, byWeek, span } from "../lib/timeline";
import { shortDate, todayIso } from "../lib/util";
import { isImage } from "../lib/workspace";
import { many } from "./board";
import { type Line, type Stretch, TimelineList } from "./timeline-list";

/** The project's timeline in the client portal. */

export const HEALTHS: Record<Health, "green" | "blue" | "red"> = { on_track: "green", at_risk: "blue", delayed: "red" };

/** "4 days late", or for a date that moved, "12 days later". */
export function flagOf(x: Happening): Line["flag"] {
  if (!x.days) return undefined;
  const n = many(Math.abs(x.days), "day");
  return x.group !== "changed" ? ["red", `${n} late`] : x.days > 0 ? ["red", `${n} later`] : ["green", `${n} sooner`];
}

/** "Moved from Dec 4 to Dec 8", "Approved by Maria Chen". An answer says for itself that it was answered. */
export function changeNote(move: string, note: string): string {
  const now = /^Now (.+)$/.exec(move)?.[1];
  if (now) return `Moved${note.startsWith("Was ") ? ` from ${note.slice(4)}` : ""} to ${now}`;
  if (!note || !move) return note || move;
  if (/^(Answered|Decided)$/.test(move)) return note;
  return note.startsWith("By ") ? `${move} by ${note.slice(3)}` : `${move}. ${note}`;
}

/** "By Maria Chen", from "To-do, by Maria Chen". */
export const byWhom = (what: string) => /, (?:confirmed )?by (.+)$/.exec(what)?.[1]?.replace(/^/, "By ") ?? "";

function lineOf(x: Happening): Line {
  const photos = (x.files ?? []).filter(isImage).length;
  const note =
    x.group === "late"
      ? "Waiting on you"
      : x.group === "changed"
        ? changeNote(x.move, x.note)
        : /^(Ready|Mockup)/.test(x.what)
          ? x.what
          : byWhom(x.what) || (photos ? many(photos, "photo") : "");
  return { kind: x.group, title: x.title, note, on: x.on, flag: flagOf(x), href: x.href, minor: x.what === "Weekly update" || /^(Added|More detail)$/.test(x.move) };
}

const STATE: Record<string, [tone: "green" | "blue", label: string]> = { done: ["green", "Done"], in_progress: ["blue", "Under way"] };

/** The parts of a week or phase that are the same for the client and for us. */
export function stretch(x: Period, today: string): Omit<Stretch, "lines"> {
  const dates = x.from ? span(x.from, x.to) : `Up to ${shortDate(x.to)}`;
  const now = x.phase ? x.phase.status === "in_progress" : x.from <= today && today <= x.to;
  return {
    id: x.id,
    title: x.title,
    small: [dates === x.title ? "" : dates, x.phases.join(", ")].filter(Boolean),
    state: [
      ...(x.phase ? [STATE[x.phase.status] ?? (["grey", "Up next"] as ["grey", string])] : []),
      ...(x.days > 0 ? [["red", `${many(x.days, "day")} late`] as ["red", string]] : []),
      ...(x.update ? [[HEALTHS[x.update.health], HEALTH[x.update.health]] as ["green" | "blue" | "red", string]] : []),
    ],
    look: now ? "now" : x.phase && x.phase.status !== "done" ? "next" : "past",
  };
}

export function ClientTimeline({ t, by }: { t: Timeline; by: "week" | "phase" }) {
  const today = todayIso();
  const planned = Boolean(t.phases[0]?.start);
  const phase = by === "phase" && planned;
  const finished = t.happened.filter((x) => x.group === "done").length;
  // A week with nothing in it has nothing to say.
  const periods = phase ? byPhase(t) : byWeek(t, today).filter((x) => !x.quiet);
  if (!periods.length)
    return (
      <section class="app-card app-empty">
        <h2>Nothing here yet</h2>
        <p>Meetings, finished work and decisions will be listed here, week by week.</p>
      </section>
    );
  const steps = periods.map((x): Stretch => ({
    ...stretch(x, today),
    word: x.update?.summary ?? (x.phase ? x.phase.about || x.phase.includes.join(", ") : ""),
    href: x.update ? `${t.base}/updates#update-${x.update.id}` : undefined,
    lines: [
      ...x.late.map(lineOf),
      ...x.meetings.map((m): Line => ({ kind: "met", title: m.title, note: "Read the notes", on: m.on, href: `${t.base}/requirements?note=${m.id}#note-${m.id}` })),
      ...[...x.done, ...x.changed].map(lineOf),
    ],
  }));
  return (
    <>
      <div class="tl-top">
        <h2>Timeline</h2>
        <p>{[t.meetings.length > 0 && many(t.meetings.length, "meeting"), finished > 0 && `${finished} finished`, t.late.length > 0 && `${t.late.length} late`].filter(Boolean).join(", ")}</p>
        {planned && (
          <nav class="tl-by" aria-label="Show it by">
            {(["week", "phase"] as const).map((x) => (
              <a href={`${t.base}/timeline${x === "phase" ? "?by=phase" : ""}`} aria-current={(x === "phase") === phase ? "true" : undefined}>
                By {x}
              </a>
            ))}
          </nav>
        )}
      </div>
      <TimelineList steps={steps} />
    </>
  );
}
