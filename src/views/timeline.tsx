import type { Details } from "../lib/details";
import { OWNERS } from "../lib/meetings";
import type { After } from "../lib/meetings";
import { alike } from "../lib/compare";
import { type Happening, type Period, type PhaseInfo, type Timeline, type TimelineMeeting, byPhase, byWeek } from "../lib/timeline";
import { addDays, formatDate, formatMoney, shortDate, todayIso } from "../lib/util";
import { Badge, Panel, Section } from "./admin-layout";
import { type About, AboutPanel, daysLate, many, opens } from "./board";
import { byWhom, changeNote, flagOf, stretch } from "./client-timeline";
import { Icon } from "./portal-ui";
import { type Line, type Stretch, TimelineList } from "./timeline-list";

/** The schedule as arrows that open, and a project's meetings and finished work laid out by week or by phase. */

/* ---------------- The schedule ---------------- */

export type TrackPhase = After["phases"][number];

/** Each phase in turn. Pressing one opens it: a PhasePanel with the same id and place in the list. */
export function PhaseTrack({ phases, id }: { phases: TrackPhase[]; id: string }) {
  return (
    <ol class="stages stages-track">
      {phases.map((x, i) => (
        <li class={x.state === "done" ? "is-past" : x.state === "now" ? "s-active is-now" : "is-later"}>
          <button type="button" popovertarget={`${id}-${i}`}>
            <strong>{x.name}</strong>
            <small>
              {x.state === "done" ? "Done" : `${x.state === "now" ? "Now, ends" : "Ends"} ${shortDate(x.end)}`}
              {x.state !== "done" && x.was && (
                <>
                  {" "}
                  <span>(was {shortDate(x.was)})</span>
                </>
              )}
            </small>
            <Icon name="next" />
          </button>
        </li>
      ))}
    </ol>
  );
}

/** When it was due and when it was done, or how a date moved. */
function datesOf(x: Happening): About["dates"] {
  if (!x.due) return undefined;
  if (x.group === "changed") return x.days ? [["Was", shortDate(addDays(x.due, -x.days))], ["Now", shortDate(x.due), moved(x.days)]] : undefined;
  const late = x.days ? `${many(x.days, "day")} late` : "";
  return x.group === "late" ? [["Due", shortDate(x.due)], ["Still open", late]] : [["Due", shortDate(x.due)], ["Finished", shortDate(x.on), late || "on time"]];
}

/** What a phase covers, when, what moved it, and what has happened in it so far. */
export function PhasePanel({ id, x, start, info, period, why, timeline }: { id: string; x: TrackPhase; start: string; info: PhaseInfo | undefined; period: Period | undefined; why?: { note: string; quote: string }; timeline: Timeline }) {
  const bill = info?.invoice;
  return (
    <Panel id={id} title={x.name} sub={x.state === "done" ? "Done" : x.state === "now" ? "Under way" : "Up next"}>
      <div class="about">
        <dl class="about-dates">
          <div>
            <dt>Starts</dt>
            <dd>{shortDate(start)}</dd>
          </div>
          <div>
            <dt>{x.state === "done" ? "Finished by" : "Finishes"}</dt>
            <dd>
              {shortDate(x.end)} {x.was && x.state !== "done" && <small>was {shortDate(x.was)}</small>}
            </dd>
          </div>
        </dl>
        {why && (
          <section class="about-answer about-why">
            <h3>Why it moved</h3>
            <p>{why.note}</p>
            {why.quote && <blockquote>{why.quote}</blockquote>}
          </section>
        )}
        {info && (info.about || info.includes.length > 0) && (
          <section>
            <h3>What's in it</h3>
            {info.about && <p>{info.about}</p>}
            {info.includes.length > 0 && (
              <ul>
                {info.includes.map((line) => (
                  <li>{line}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        <Titles title="Finished" items={(period?.done ?? []).map((d) => [d.title, d.what])} />
        <Titles title="Decided and changed" items={(period?.changed ?? []).map((d) => [d.title, d.move])} />
        {(period?.meetings.length ?? 0) > 0 && (
          <section>
            <h3>Meetings</h3>
            <ul class="about-links">
              {period!.meetings.map((m) => (
                <li>
                  <a href={`${timeline.base}/meetings/${m.id}`}>{m.title}</a> <small>{shortDate(m.on)}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
        {bill && (
          <section>
            <h3>Invoice</h3>
            <p class="about-bill">
              <a href={`/i/${bill.token}`}>{bill.number}</a> {formatMoney(bill.amount_cents)} <Badge status={bill.status} label={bill.status === "draft" ? "Sent when it starts" : undefined} />
              {bill.status === "open" && bill.due_date && <small>Due {shortDate(bill.due_date)}</small>}
              {bill.status === "paid" && bill.paid_at && <small>{shortDate(bill.paid_at)}</small>}
            </p>
          </section>
        )}
        <footer>
          {!info?.about && !info?.includes.length && <p class="muted">Nothing is written about this phase yet. What it covers goes in the plan.</p>}
          <a class="btn btn-ghost" href={`${timeline.base}?tab=plan`}>
            Open the plan
          </a>
          <a class="btn btn-ghost" href={`${timeline.base}?tab=timeline&by=phase${info ? `#phase-${info.id}` : ""}`}>
            Open the timeline
          </a>
        </footer>
      </div>
    </Panel>
  );
}

/** The panels behind a PhaseTrack. */
export function PhasePanels({ id, phases, starts, timeline, why }: { id: string; phases: TrackPhase[]; starts: string; timeline: Timeline; why?: (x: TrackPhase, i: number) => { note: string; quote: string } | undefined }) {
  const periods = byPhase(timeline);
  return (
    <>
      {phases.map((x, i) => (
        <PhasePanel
          id={`${id}-${i}`}
          x={x}
          start={i ? addDays(phases[i - 1]!.end, 1) : starts}
          info={timeline.phases.find((y) => y.name === x.name)}
          period={periods.find((y) => y.phase?.name === x.name)}
          why={why?.(x, i)}
          timeline={timeline}
        />
      ))}
    </>
  );
}

const MOST = 12;

function Titles({ title, items }: { title: string; items: [string, string][] }) {
  if (!items.length) return null;
  return (
    <section>
      <h3>
        {title} <span class="count">{items.length}</span>
      </h3>
      <ul>
        {items.slice(0, MOST).map(([name, what]) => (
          <li>
            {name} {what && <small>{what}</small>}
          </li>
        ))}
      </ul>
      {items.length > MOST && <p class="muted">{items.length - MOST} more on the timeline</p>}
    </section>
  );
}

/* ---------------- The timeline ---------------- */

/** "12 days later", for a date that moved. */
const moved = (days: number) => `${many(Math.abs(days), "day")} ${days > 0 ? "later" : "sooner"}`;

export function TimelineTab({ t, details, by }: { t: Timeline; details: Details; by: "week" | "phase" }) {
  const today = todayIso();
  const planned = Boolean(t.phases[0]?.start);
  const phases = t.phases.map((x): TrackPhase => ({ name: x.name, state: x.status === "done" ? "done" : x.status === "in_progress" ? "now" : "next", end: x.end ?? "", was: null }));
  const abouts = new Map(
    [...t.happened, ...t.late].map((x, i): [Happening, About] => {
      // One finished between meetings, or still open, may have been agreed in one.
      const from = x.meeting ?? (x.due ? t.meetings.filter((m) => !m.waiting && m.steps.some((s) => alike(s.title, x.title))).at(-1) : undefined);
      const about: About = {
        id: `did-${i}`,
        title: x.title,
        kind: x.what,
        when: x.group === "late" ? "Late" : shortDate(x.on),
        answer: x.note,
        dates: datesOf(x),
        quote: x.quote,
        where: from ? { href: `${t.base}/meetings/${from.id}`, label: `${from.title}, ${shortDate(from.on)}` } : undefined,
        detail: details.of(x.look),
      };
      return [x, about];
    }),
  );
  const now = phases.find((x) => x.state !== "done");
  const late = planned && now && now.end < today ? daysLate(now.end, today) : 0;
  const ends = !planned ? "" : !now ? "All phases done" : late ? `${now.name} is ${many(late, "day")} late` : `Finishes ${shortDate(phases.at(-1)!.end)}`;
  const counts = t.meetings.length || t.happened.length ? `${many(t.meetings.length, "meeting")}, ${t.happened.filter((x) => x.group === "done").length} finished${t.late.length ? `, ${t.late.length} late` : ""}` : "";

  const lineOf = (x: Happening): Line => {
    const phase = x.what === "Schedule" && planned ? t.phases.findIndex((y) => x.title === `${y.name} phase` || x.title === y.name) : -1;
    const about = abouts.get(x)!;
    return {
      kind: x.group,
      title: x.title,
      note: x.group === "late" ? x.what === "Our next step" ? "Waiting on us" : "Waiting on the client" : x.group === "changed" ? changeNote(x.move, x.due && x.days ? `Was ${shortDate(addDays(x.due, -x.days))}` : x.note) : /^(Ready|Mockup)/.test(x.what) ? x.what : byWhom(x.what),
      on: x.on,
      flag: flagOf(x),
      // A finished phase opens the same panel as its name.
      opens: phase >= 0 ? `step-${phase}` : opens(about) ? about.id : undefined,
      minor: x.what === "Weekly update" || /^(Added|More detail|Updated)$/.test(x.move),
    };
  };
  const steps = (by === "phase" ? byPhase(t) : byWeek(t, today)).map((x): Stretch => ({
    ...stretch(x, today),
    opens: x.phase ? `step-${t.phases.findIndex((y) => y.id === x.phase!.id)}` : undefined,
    word: x.update?.summary,
    href: x.update ? `${t.base}?tab=updates#update-${x.update.id}` : undefined,
    lines: [
      ...x.late.map(lineOf),
      ...x.meetings.map((m): Line => ({ kind: "met", title: m.title, note: m.lead, on: m.on, flag: m.waiting ? ["blue", "To check"] : undefined, opens: `met-${m.id}` })),
      ...[...x.done, ...x.changed].map(lineOf),
    ],
    none: x.phase ? (x.from <= today ? "Nothing recorded" : "") : x.to >= today ? "Nothing yet" : "No meetings, and nothing finished",
  }));
  return (
    <Section
      title="Timeline"
      note={[counts, ends].filter(Boolean).join(". ") || undefined}
      actions={
        <nav class="filters" aria-label="Show it by">
          {(["week", "phase"] as const).map((x) => (
            <a href={`${t.base}?tab=timeline${x === "phase" ? "&by=phase" : ""}`} class={by === x ? "active" : ""} aria-current={by === x ? "true" : undefined}>
              By {x}
            </a>
          ))}
        </nav>
      }
    >
      {!counts && !planned ? (
        <div class="empty">
          <p>Meetings and finished work show here, week by week.</p>
          <a class="btn btn-small" href={`/admin/meetings/new?project=${t.base.split("/").at(-1)}`}>
            Add a meeting
          </a>
        </div>
      ) : by === "phase" && !planned ? (
        <div class="empty">
          <p>To see it by phase, the project needs a plan and a start date.</p>
          <a class="btn btn-small" href={`${t.base}?tab=plan`}>
            Open the plan
          </a>
        </div>
      ) : (
        <TimelineList steps={steps} />
      )}
      {planned && <PhasePanels id="step" phases={phases} starts={t.phases[0]!.start!} timeline={t} />}
      {t.meetings.map((m) => (
        <MeetingPanel m={m} t={t} />
      ))}
      {[...abouts.values()].map((x) => (
        <AboutPanel x={x} />
      ))}
    </Section>
  );
}

/** What a meeting came to, with the way to its own page. */
function MeetingPanel({ m, t }: { m: TimelineMeeting; t: Timeline }) {
  const mine = t.happened.filter((x) => x.meeting?.id === m.id);
  const url = `${t.base}/meetings/${m.id}`;
  return (
    <Panel id={`met-${m.id}`} title={m.title} sub={`${m.kind === "call" ? "Call" : "Meeting"} · ${formatDate(m.on)}`}>
      <div class="about">
        {m.lead && <p class="about-lead">{m.lead}</p>}
        <Titles title="Finished" items={mine.filter((x) => x.group === "done").map((x) => [x.title, x.what])} />
        <Titles title="Decided and changed" items={mine.filter((x) => x.group === "changed").map((x) => [x.title, x.move])} />
        <Titles title="Next steps" items={m.steps.map((x) => [x.title, [x.side === "team" ? OWNERS.team : OWNERS.client, x.due_on && `by ${shortDate(x.due_on)}`].filter(Boolean).join(", ")])} />
        <Titles title="Risks" items={m.risks.map((x) => [x, ""])} />
        {m.text && (
          <section>
            <h3>How it starts</h3>
            <p>{m.text.length >= 600 ? `${m.text.slice(0, 480).trimEnd()}…` : m.text}</p>
          </section>
        )}
        <footer>
          <p class="muted">
            {m.waiting
              ? "What it found counts once it's been checked and added."
              : m.shared
                ? "In the client's timeline too, with what its follow-up says."
                : m.text
                  ? "The client can't see this one."
                  : "Not in the client's timeline. Post its follow-up to add it."}
          </p>
          {m.text ? (
            <form method="post" action={`${url}/read`} data-busy="Reading it…">
              <button class="btn" type="submit">
                Find requirements and next steps
              </button>
            </form>
          ) : (
            <a class={m.waiting ? "btn" : "btn btn-ghost"} href={m.waiting || m.shared ? url : `${url}#followup`}>
              {m.waiting ? "Check what was found" : "Open the meeting"}
            </a>
          )}
        </footer>
      </div>
    </Panel>
  );
}
