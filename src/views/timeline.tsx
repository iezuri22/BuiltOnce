import type { Details } from "../lib/details";
import { OWNERS } from "../lib/meetings";
import type { After } from "../lib/meetings";
import { type Happening, type Period, type PhaseInfo, type Timeline, type TimelineMeeting, byPhase, byWeek, span } from "../lib/timeline";
import { addDays, formatDate, formatMoney, shortDate, todayIso } from "../lib/util";
import { Badge, Panel, Section, type Tone } from "./admin-layout";
import { type About, AboutPanel, Column, Entry, daysLate, many } from "./board";
import { Icon } from "./portal-ui";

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

const TONES: Record<string, Tone> = { Answered: "green", Added: "violet", "More detail": "violet", Updated: "violet", Changed: "violet", "Taken out": "red", "Risk closed": "green" };

export function TimelineTab({ t, details, by }: { t: Timeline; details: Details; by: "week" | "phase" }) {
  const today = todayIso();
  const planned = Boolean(t.phases[0]?.start);
  const phases = t.phases.map((x): TrackPhase => ({ name: x.name, state: x.status === "done" ? "done" : x.status === "in_progress" ? "now" : "next", end: x.end ?? "", was: null }));
  const abouts = new Map(
    t.happened.map((x, i): [Happening, About] => [
      x,
      {
        id: `did-${i}`,
        title: x.title,
        kind: x.what,
        when: shortDate(x.on),
        answer: x.note,
        quote: x.quote,
        where: x.meeting ? { href: `${t.base}/meetings/${x.meeting.id}`, label: `${x.meeting.title}, ${shortDate(x.meeting.on)}` } : undefined,
        detail: details.of(x.look),
      },
    ]),
  );
  const now = phases.find((x) => x.state !== "done");
  const late = planned && now && now.end < today ? daysLate(now.end, today) : 0;
  const nothing = !t.meetings.length && !t.happened.length;
  const periods = by === "phase" ? byPhase(t) : byWeek(t, today);
  /** A finished phase opens the same panel as its arrow. */
  const entry = (x: Happening) => {
    const phase = x.what === "Schedule" && planned ? t.phases.findIndex((y) => x.title === `${y.name} phase` || x.title === y.name) : -1;
    const small =
      x.group === "changed" ? (
        x.note && <span class="clip">{x.note}</span>
      ) : (
        <>
          <span>{x.what}</span>
          <span>{shortDate(x.on)}</span>
        </>
      );
    return <Entry x={phase < 0 ? abouts.get(x)! : { id: `step-${phase}`, title: x.title, kind: "", about: x.title, detail: null }} small={small} chip={x.group === "changed" ? [TONES[x.move] ?? "blue", x.move] : undefined} />;
  };
  return (
    <Section
      title="Timeline"
      note={nothing ? undefined : `${many(t.meetings.length, "meeting")}, ${t.happened.filter((x) => x.group === "done").length} finished`}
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
      {planned && (
        <div class="sheet stand timeline-plan">
          <div class="stand-plan">
            <h3>
              Schedule
              <span class={`chip t-${late ? "red" : "green"}`}>{!now ? "All phases done" : late ? `${now.name} is ${many(late, "day")} late` : `Finishes ${shortDate(phases.at(-1)!.end)}`}</span>
            </h3>
            <PhaseTrack phases={phases} id="step" />
          </div>
        </div>
      )}
      {nothing && !planned ? (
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
        periods.map((x) => <PeriodCard x={x} t={t} today={today} entry={entry} />)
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

function PeriodCard({ x, t, today, entry }: { x: Period; t: Timeline; today: string; entry: (x: Happening) => any }) {
  /** "3 finished, 8 changes, 2 next steps" */
  const came = (m: TimelineMeeting) => {
    const of = (group: Happening["group"]) => t.happened.filter((d) => d.meeting?.id === m.id && d.group === group).length;
    return m.waiting ? "" : [of("done") && `${of("done")} finished`, of("changed") && many(of("changed"), "change"), m.steps.length && many(m.steps.length, "next step")].filter(Boolean).join(", ");
  };
  const empty = !x.meetings.length && !x.done.length && !x.changed.length;
  const state = x.phase && (x.phase.status === "done" ? (["green", "Done"] as const) : x.phase.status === "in_progress" ? (["teal", "Under way"] as const) : (["grey", "Up next"] as const));
  const none = (words: string) => (x.meetings.some((m) => m.waiting) ? "Shows once the meeting is checked." : words);
  const dates = !x.from ? `Up to ${shortDate(x.to)}` : span(x.from, x.to);
  return (
    <section class={`sheet period${empty ? " is-quiet" : ""}`} id={x.id}>
      <header>
        <h3>{x.title}</h3>
        {dates !== x.title && <span>{dates}</span>}
        {state && <span class={`chip t-${state[0]}`}>{state[1]}</span>}
        {x.phases.length > 0 && !empty && <span class="chip t-navy">{x.phases.join(", ")}</span>}
        {empty && <span class="period-none">{x.phase ? x.from <= today && "Nothing recorded" : x.to >= today ? "Nothing yet" : "No meetings, and nothing finished"}</span>}
      </header>
      {!empty && (
        <div class="bands bands-3">
          <Column
            title="Meetings"
            icon="messages"
            tone="blue"
            empty="No meetings."
            items={x.meetings.map((m) => (
              <li class="opens">
                <button type="button" popovertarget={`met-${m.id}`}>
                  <span>
                    {m.title}
                    <small>
                      <span>{shortDate(m.on)}</span>
                      <span>{came(m)}</span>
                    </small>
                    {m.lead && <small class="clip">{m.lead}</small>}
                  </span>
                  {m.waiting && <span class="chip t-plum">To check</span>}
                  <Icon name="next" />
                </button>
              </li>
            ))}
          />
          <Column title="Finished" icon="check" tone="green" empty={none("Nothing finished.")} items={x.done.map(entry)} show={5} />
          <Column
            title="Decided and changed"
            icon="update"
            tone="violet"
            empty={none("No changes.")}
            items={x.changed.map(entry)}
            show={4}
          />
        </div>
      )}
    </section>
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
          {m.waiting && <p class="muted">What it found counts once it's been checked and added.</p>}
          {m.text ? (
            <form method="post" action={`${url}/read`} data-busy="Reading it…">
              <button class="btn" type="submit">
                Find requirements and next steps
              </button>
            </form>
          ) : (
            <a class={m.waiting ? "btn" : "btn btn-ghost"} href={url}>
              {m.waiting ? "Check what was found" : "Open the meeting"}
            </a>
          )}
        </footer>
      </div>
    </Panel>
  );
}
