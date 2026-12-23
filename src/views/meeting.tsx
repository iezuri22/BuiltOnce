import { type Change, KIND_NAMES, MOVES, type Shift, type Standing, about, words } from "../lib/compare";
import type { Details } from "../lib/details";
import { type Found, type FoundStep, OWNERS, afterMeeting, messageParts } from "../lib/meetings";
import { PRIORITIES } from "../lib/requirements";
import type { Timeline } from "../lib/timeline";
import type { Transcript } from "../lib/transcript";
import type { ProjectWithClient } from "../lib/types";
import { shortDate } from "../lib/util";
import { LinesField, Panel, Section, Tile, type Tone } from "./admin-layout";
import { type About, AboutPanel, Band, Column, Entry, Said, Source, daysLate, many } from "./board";
import { Attachments } from "./files";
import { Icon, type IconName } from "./portal-ui";
import { Owner } from "./tasks";
import { PhasePanels, PhaseTrack } from "./timeline";

/** A meeting's results: where the project stands, and a table each for what changed, what's new and who does what next. */

export const moveName = (x: Pick<Change, "kind" | "to">) => (MOVES[x.kind] as Record<string, string>)[x.to] ?? "";

/** What kind of news it is: finished, moving, under way, reworded or out. */
const MOVE_TONES: Record<string, Tone> = { done: "green", answered: "green", closed: "green", moved: "blue", building: "teal", ready: "teal", in_progress: "teal", changed: "violet", dropped: "red" };
const moveTone = (to: string): Tone => MOVE_TONES[to] ?? "grey";

/* ---------------- The transcript ---------------- */

/** Out of the way until it's wanted. Pressing a quote opens it at those words. */
export function TranscriptPanel({ transcript }: { transcript: Transcript }) {
  return (
    <Panel id="transcript" title={transcript.speakers.length ? "Transcript" : "Notes"} wide>
      <ol class="turns">
        {transcript.turns.map((t, i) => (
          <li id={`t${i}`} tabindex={-1}>
            {t.speaker && t.speaker !== transcript.turns[i - 1]?.speaker && <strong>{t.speaker}</strong>}
            <p>{t.text}</p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/* ---------------- Where the project stands ---------------- */

export function StandingBoard({ s, found, added, client, details, transcript, timeline }: { s: Standing; found: Found; added: boolean; client: string; details: Details; transcript: Transcript; timeline: Timeline }) {
  const now = afterMeeting(s, found, added);
  const done = now.done.map((x, i): About => {
    const detail = details.of(x.title);
    const settles = x.by && (x.by.kind === "question" || x.by.kind === "risk");
    return {
      id: `done-${i}`,
      title: x.title,
      kind: x.side ? (x.side === "team" ? "Our next step" : "Client's to-do") : x.how || detail?.kind || "",
      from: x.by?.kind === "question" && !added ? `c${found.changes.indexOf(x.by)}_note` : undefined,
      answer: x.by?.note,
      quote: x.by?.quote,
      // What was asked is the title already.
      detail: settles && !detail?.replies.length ? null : detail,
    };
  });
  const open = now.open.map((x, i): About => ({ id: `open-${i}`, title: x.title, kind: x.side === "team" ? "Our next step" : "Client's to-do", about: x.step?.detail, answer: x.by?.note, quote: x.step?.quote || x.by?.quote, when: x.due_on ? `Due ${shortDate(x.due_on)}${x.was ? `, was ${shortDate(x.was)}` : ""}` : undefined, detail: details.of(x.title) }));
  const risks = now.risks.map((x, i): About => ({ id: `risk-${i}`, title: x.title, kind: "Risk", detail: details.of(x.title) }));
  // The ones still open today, and what this meeting asks before it's added.
  const answered = new Set(found.changes.filter((x) => x.kind === "question").map((x) => x.id));
  const asking = [...details.questions.filter((q) => added || !answered.has(q)), ...(added ? [] : found.questions)];
  const [lead, ...rest] = found.comparison.split(/(?<=[a-z\d)”"][.!?])\s+(?=[A-Z“"])/).filter(Boolean);
  const finish = now.finish && shortDate(now.finish);
  const pace: [Tone, string] = now.late
    ? ["red", `${many(now.late, "day")} late`]
    : now.moved > 0
      ? ["red", `Finishes ${finish}, ${many(now.moved, "day")} later than planned`]
      : now.moved < 0
        ? ["green", `Finishes ${finish}, ${many(-now.moved, "day")} sooner than planned`]
        : ["green", `On schedule, finishes ${finish}`];
  /** Why a phase has a new end: what was said about it, or the phase before it that moved. */
  const why = (x: (typeof now.phases)[number], i: number) => {
    if (!x.was || x.state === "done") return;
    const said = found.changes.find((y) => y.kind === "phase" && y.title === x.name && y.to === "moved");
    const first = now.phases.slice(0, i).find((y) => y.was);
    return said ? { note: said.note, quote: said.quote } : first && { note: `${first.name} moved, and everything after it moves too.`, quote: "" };
  };
  const allDone = now.phases.length > 0 && now.phases.every((x) => x.state === "done");
  return (
    <Section id="stands" title={added ? "Where the project stood" : "Where the project stands"} note={added ? "After this meeting" : "Once this meeting is added"}>
      <div class="sheet stand">
        {lead && (
          <div class="stand-lead">
            <p>{lead}</p>
            {rest.length > 0 && (
              <ul>
                {rest.map((x) => (
                  <li>{x}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {now.phases.length > 0 && (
          <div class="stand-plan">
            <h3>
              Schedule
              <span class={`chip t-${allDone ? "green" : pace[0]}`}>{allDone ? "All phases done" : pace[1]}</span>
            </h3>
            <PhaseTrack phases={now.phases} id="phase" />
          </div>
        )}
        <div class="bands bands-3">
          <Column
            title="Done"
            note={s.since ? `since ${shortDate(s.since.on)}` : undefined}
            icon="check"
            tone="green"
            empty="Nothing yet."
            items={now.done.map((x, i) => (
              <Entry
                x={done[i]!}
                small={
                  x.by?.kind === "question" && x.by.note ? (
                    <span class="clip" data-from={done[i]!.from}>
                      {x.by.note}
                    </span>
                  ) : x.side ? (
                    x.side === "team" ? OWNERS.team : client
                  ) : (
                    done[i]!.kind
                  )
                }
              />
            ))}
          />
          <Column
            title="Still to do"
            icon="todo"
            tone="blue"
            empty="Nothing left on either list."
            items={[
              ...now.open.map((x, i) => {
                const late = x.due_on && x.due_on < s.on ? daysLate(x.due_on, s.on) : 0;
                return (
                  <Entry
                    x={open[i]!}
                    fresh={x.isNew}
                    small={
                      <>
                        <Owner side={x.side} client={client} />
                        {x.due_on && <span class={late ? "is-late" : ""}>{late ? `${many(late, "day")} late` : `Due ${shortDate(x.due_on)}`}</span>}
                        {x.was && <span>was {shortDate(x.was)}</span>}
                      </>
                    }
                  />
                );
              }),
              ...(now.questions
                ? [
                    <li class="opens">
                      <button type="button" popovertarget="asking">
                        <span>{many(now.questions, "question")} to answer</span>
                        <Icon name="next" />
                      </button>
                    </li>,
                  ]
                : []),
            ]}
          />
          <Column
            title="Risks"
            icon="flag"
            tone={now.risks.length ? "red" : "grey"}
            empty="None right now."
            items={now.risks.map((x, i) => (
              <Entry x={risks[i]!} fresh={x.isNew} />
            ))}
          />
        </div>
      </div>
      {now.phases.length > 0 && <PhasePanels id="phase" phases={now.phases} starts={s.schedule!.phases[0]!.start} timeline={timeline} why={why} />}
      {[...done, ...open, ...risks].map((x) => (
        <AboutPanel x={x} transcript={transcript} />
      ))}
      {now.questions > 0 && (
        <Panel id="asking" title="Questions to answer" sub={added ? "Open today" : "Once this meeting is added"}>
          <div class="about">
            {asking.length ? (
              <ol class="asking">
                {asking.map((q) => (
                  <li>
                    {q}
                    {details.of(q)?.replies.map((r) => (
                      <div class="about-reply">
                        <small>
                          {r.by}, {r.on}
                        </small>
                        <p>{r.body}</p>
                        <Attachments files={r.files} base="/admin/files" />
                      </div>
                    ))}
                  </li>
                ))}
              </ol>
            ) : (
              <p>They've all been answered since.</p>
            )}
          </div>
        </Panel>
      )}
    </Section>
  );
}


/* ---------------- Getting around ---------------- */

/** Every part of the page and how much is in it. Stays at the top while the page scrolls. */
export function JumpBar({ items }: { items: { id: string; label: string; count?: number; icon: IconName; tone: Tone }[] }) {
  return (
    <nav class="jump" aria-label="On this page">
      <div>
        {items.map((x, i) => (
          <a href={`#${x.id}`} aria-current={i ? undefined : "true"}>
            <Tile icon={x.icon} tone={x.tone} />
            {x.label}
            {x.count !== undefined && <span class="count">{x.count}</span>}
          </a>
        ))}
      </div>
    </nav>
  );
}

/* ---------------- What it said before, beside what it says now ---------------- */

const overlap = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return x.length > 11 && y.length > 11 && (x.includes(y) || y.includes(x));
};

/** Puts each earlier statement with the row it's about, by the words behind both. What's left has no row of its own. */
export function pairShifts(found: Found) {
  const rows = [...found.changes, ...found.features];
  const of = new Map<object, Shift>();
  // Without a date, it's only what the project itself said, and the row shows that already.
  const alone = found.shifts.filter((s) => {
    const near = rows.filter((x) => !of.has(x) && overlap(s.quote, x.quote)).sort((a, b) => about(b.title, s.before) - about(a.title, s.before))[0];
    if (near && s.on) of.set(near, s);
    return !near;
  });
  return { of, alone };
}

/** Something that was said differently and touches nothing on the project. */
export function Shifts({ shifts, transcript }: { shifts: Shift[]; transcript: Transcript }) {
  return (
    <div class="sheet bands t-violet">
      <ul class="shifts">
        {shifts.map((s) => (
          <li>
            <div>
              <small>{s.on ? `Said ${shortDate(s.on)}` : "Before"}</small>
              {s.before}
            </div>
            <i aria-hidden="true">→</i>
            <div>
              <small>
                Now <Source said={s.quote} transcript={transcript} />
              </small>
              <strong>{s.now}</strong>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const Tick = ({ name, on, label }: { name: string; on: boolean; label: string }) => (
  <label class="found-tick">
    <input type="checkbox" name={name} value="1" checked={on} aria-label={label} />
  </label>
);

const Edit = ({ id, label }: { id: string; label: string }) => (
  <button type="button" class="act act-quiet found-edit" popovertarget={`edit-${id}`} aria-label={`Edit ${label}`}>
    Edit
  </button>
);

/** Everything about one row that can be changed. Its fields go in with the rest of the form. */
function EditPanel({ id, title, sub, wide, said, transcript, children }: { id: string; title: string; sub: string; wide?: boolean; said?: string; transcript?: Transcript; children: any }) {
  return (
    <Panel id={`edit-${id}`} title={title} sub={sub} wide={wide}>
      <div class="stack">
        {children}
        {said && transcript && <Said said={said} transcript={transcript} />}
        <div>
          <button type="button" class="btn" popovertarget={`edit-${id}`} popovertargetaction="hide">
            Apply
          </button>
        </div>
      </div>
    </Panel>
  );
}

/** What the meeting does to the project, by the kind of news it is. */
const NEWS: [Tone, string, IconName][] = [
  ["green", "Done", "check"],
  ["blue", "New dates", "calendar"],
  ["teal", "Under way", "build"],
  ["violet", "Changed", "update"],
  ["red", "Take out", "close"],
];
const WORDING: Partial<Record<Change["kind"], string>> = { question: "The answer", limit: "New wording" };

/** What the meeting finishes, moves, answers or changes. Can be ticked and edited until it's added. */
export function Changes({ changes, before, transcript, bills, edit = true }: { changes: Change[]; before: Map<object, Shift>; transcript: Transcript; bills?: Set<string>; edit?: boolean }) {
  const rows = changes.map((x, i) => ({ x, id: `c${i}` }));
  const editable = (x: Change) => Object.keys(MOVES[x.kind]).length > 1 || "moved" in MOVES[x.kind] || Boolean(WORDING[x.kind]);
  return (
    <>
      <div class="sheet bands">
        {NEWS.map(([tone, title, icon]) => {
          const mine = rows.filter(({ x }) => moveTone(x.to) === tone);
          if (!edit && !mine.length) return null;
          return (
            <Band title={title} icon={icon} tone={tone} n={mine.length} group={tone}>
              <ul>
                {mine.map(({ x, id }) => {
                  const earlier = before.get(x);
                  return (
                    <li class={edit ? "found found-change" : "found found-change is-kept"} data-row={id}>
                      {edit && <Tick name={id} on={x.sure} label={`Update ${x.title}`} />}
                      <div class="found-main">
                        <strong>{x.title}</strong>
                        <small>
                          <span>{KIND_NAMES[x.kind]}</span>
                          <Source said={x.quote} transcript={transcript} />
                        </small>
                      </div>
                      <div class="found-move">
                        {x.was && (
                          <>
                            <span>{x.was.replace(/^by /, "Due ")}</span>
                            <i aria-hidden="true">→</i>
                          </>
                        )}
                        <span class={`chip t-${tone}`} data-from={`${id}_to`}>
                          {x.to === "moved" ? shortDate(x.due_on) || "Pick a date" : moveName(x)}
                        </span>
                      </div>
                      <div class="found-note">
                        <p data-from={WORDING[x.kind] && `${id}_note`}>{x.note || (x.quote && `“${x.quote}”`)}</p>
                        {earlier && (
                          <small>
                            {earlier.on ? `Said ${shortDate(earlier.on)}: ` : "Before: "}
                            {earlier.before}
                          </small>
                        )}
                        {edit && x.to === "in_progress" && bills?.has(x.id) && <small>Marking it started opens its invoice.</small>}
                        {edit && x.to === "dropped" && <small>Takes the requirement and its write-up out of the brief.</small>}
                      </div>
                      {edit && editable(x) && <Edit id={id} label={x.title} />}
                    </li>
                  );
                })}
              </ul>
            </Band>
          );
        })}
      </div>
      {edit &&
        rows
          .filter(({ x }) => editable(x))
          .map(({ x, id }) => {
            const moves = Object.entries(MOVES[x.kind]);
            const wording = WORDING[x.kind];
            return (
              <EditPanel id={id} title={x.title} sub={KIND_NAMES[x.kind]} said={x.quote} transcript={transcript}>
                {moves.length > 1 && (
                  <label>
                    What happened
                    <select name={`${id}_to`}>
                      {moves.map(([k, name]) => (
                        <option value={k} selected={k === x.to} data-group={moveTone(k)}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {"moved" in MOVES[x.kind] && (
                  <label class="only-moved">
                    New date
                    <input type="date" name={`${id}_due`} value={x.due_on ?? ""} />
                  </label>
                )}
                {x.kind === "requirement" && <p class="hint only-dropped">Takes the requirement and its write-up out of the brief.</p>}
                {bills?.has(x.id) && <p class="hint only-started">Marking it started opens its invoice.</p>}
                {wording ? (
                  <label>
                    {wording}
                    <textarea name={`${id}_note`} rows={3} maxlength={500}>
                      {x.note}
                    </textarea>
                  </label>
                ) : (
                  x.note && <p>{x.note}</p>
                )}
              </EditPanel>
            );
          })}
    </>
  );
}

/** It also came up in an earlier meeting. */
const Before = ({ url, at }: { url?: (note: string) => string; at: FoundStep["before"] }) =>
  at &&
  url && (
    <a class="found-before" href={url(at.note)}>
      {at.left ? "Left out on" : "Also came up"} {shortDate(at.on)}
    </a>
  );

const LEVELS = { must: "Must have", should: "Should have", could: "Nice to have" };

/** New requirements beside the ones it says more about. */
export function Features({ p, found, before, transcript, titles, noteUrl, edit = true }: { p: ProjectWithClient; found: Found; before: Map<object, Shift>; transcript: Transcript; titles: Map<string, string>; noteUrl?: (note: string) => string; edit?: boolean }) {
  const rows = found.features.map((f, i) => ({ f, id: `f${i}`, adds: titles.get(f.match) }));
  const groups: [Tone, string, IconName, typeof rows][] = edit
    ? [
        ["violet", "New", "plus", rows.filter((x) => !x.adds)],
        ["blue", "More detail", "proposal", rows.filter((x) => x.adds)],
      ]
    : [["violet", "In the brief", "check", rows]];
  return (
    <>
      <div class="sheet bands bands-2">
        {groups
          .filter(([, , , mine]) => mine.length)
          .map(([tone, title, icon, mine]) => (
            <Band title={title} icon={icon} tone={tone} n={mine.length}>
              <ul>
                {mine.map(({ f, id, adds }) => {
                  const earlier = before.get(f);
                  const title = adds ?? f.title;
                  return (
                    <li class={edit ? "found" : "found is-kept"} data-row={id}>
                      {edit && <Tick name={id} on={!f.before?.left} label={`Add ${title}`} />}
                      <div class="found-main">
                        {adds || !edit ? (
                          <a href={`/admin/projects/${p.id}/requirement/${f.match}`} target={edit ? "_blank" : undefined} rel="noopener">
                            {title}
                          </a>
                        ) : (
                          <strong data-from={`${id}_title`}>{title}</strong>
                        )}
                        <p data-from={`${id}_detail`}>{f.detail}</p>
                        <small>
                          <span data-from={`${id}_priority`}>{LEVELS[f.priority]}</span>
                          <Source said={f.quote} transcript={transcript} />
                          {!earlier && <Before url={noteUrl} at={f.before} />}
                        </small>
                        {earlier && (
                          <small>
                            {earlier.on ? `Said ${shortDate(earlier.on)}: ` : "Before: "}
                            {earlier.before}
                          </small>
                        )}
                      </div>
                      {edit && <Edit id={id} label={title} />}
                    </li>
                  );
                })}
              </ul>
            </Band>
          ))}
      </div>
      {edit &&
        rows.map(({ f, id, adds }) => (
          <EditPanel id={id} title={adds ?? f.title} sub={adds ? "Added to the write-up it has" : "New requirement"} wide said={f.quote} transcript={transcript}>
            {!adds && (
              <label>
                Requirement
                <input name={`${id}_title`} value={f.title} maxlength={80} />
              </label>
            )}
            <label>
              {adds ? "What's new" : "In one sentence"}
              <textarea name={`${id}_detail`} rows={2} maxlength={400}>
                {f.detail}
              </textarea>
            </label>
            <label>
              Priority
              <select name={`${id}_priority`}>
                {PRIORITIES.map((x) => (
                  <option value={x} selected={x === f.priority}>
                    {LEVELS[x]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Write-up <span class="opt">optional</span>
              <textarea name={`${id}_description`} rows={Math.min(18, f.description.split("\n").length + 3)} maxlength={8000}>
                {f.description}
              </textarea>
            </label>
            <LinesField name={`${id}_done`} label="Finished when" items={f.done} add="Add a check" />
          </EditPanel>
        ))}
    </>
  );
}

/** Who does what next: ours beside theirs. */
export function Steps({ steps, transcript, client, noteUrl, edit = true }: { steps: FoundStep[]; transcript: Transcript; client: string; noteUrl?: (note: string) => string; edit?: boolean }) {
  const rows = steps.map((s, i) => ({ s, id: `s${i}` }));
  const sides: [FoundStep["owner"], string, IconName, Tone, string][] = [
    ["team", OWNERS.team, "todo", "blue", "only we see these"],
    ["client", client, "account", "plum", "on their to-do list"],
  ];
  return (
    <>
      <div class="sheet bands bands-2">
        {sides.map(([side, name, icon, tone, note]) => {
          const mine = rows.filter(({ s }) => s.owner === side);
          if (!edit && !mine.length) return null;
          return (
            <Band title={name} icon={icon} tone={tone} n={mine.length} note={note} group={side}>
              <ul>
                {mine.map(({ s, id }) => (
                  <li class={edit ? "found" : "found is-kept"} data-row={id}>
                    {edit && <Tick name={id} on={!s.before?.left} label={`Add ${s.title}`} />}
                    <div class="found-main">
                      <strong data-from={`${id}_title`}>{s.title}</strong>
                      <p data-from={`${id}_detail`}>{s.detail}</p>
                      <small>
                        <Source said={s.quote} transcript={transcript} />
                        <Before url={noteUrl} at={s.before} />
                      </small>
                    </div>
                    <span class="found-due" data-from={`${id}_due`}>
                      {s.due_on ? shortDate(s.due_on) : "No date"}
                    </span>
                    {edit && <Edit id={id} label={s.title} />}
                  </li>
                ))}
              </ul>
            </Band>
          );
        })}
      </div>
      {edit &&
        rows.map(({ s, id }) => (
          <EditPanel id={id} title="Next step" sub={s.title} said={s.quote} transcript={transcript}>
            <label>
              Next step
              <input name={`${id}_title`} value={s.title} maxlength={150} />
            </label>
            <label>
              Details <span class="opt">optional</span>
              <textarea name={`${id}_detail`} rows={3} maxlength={2000}>
                {s.detail}
              </textarea>
            </label>
            <div class="row">
              <label>
                Whose it is
                <select name={`${id}_owner`}>
                  {sides.map(([side, name]) => (
                    <option value={side} selected={s.owner === side} data-group={side}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Due
                <input type="date" name={`${id}_due`} value={s.due_on ?? ""} />
              </label>
            </div>
          </EditPanel>
        ))}
    </>
  );
}

/** The rest of the brief. */
export const LISTS = [
  ["questions", "Open questions", "question", "blue"],
  ["risks", "Risks", "flag", "red"],
  ["goals", "Goals", "update", "teal"],
  ["users", "Who uses it", "team", "plum"],
  ["integrations", "Connects to", "link", "navy"],
  ["constraints", "Limits", "settings", "grey"],
] as const satisfies readonly (readonly [keyof Found, string, IconName, Tone])[];
export type ListKey = (typeof LISTS)[number][0];
export const ADD: Record<ListKey, string> = { questions: "Add a question", risks: "Add a risk", goals: "Add a goal", users: "Add someone", integrations: "Add a tool", constraints: "Add a limit" };

/** What it adds to the brief, a column for each list. */
export function Brief({ found, summary = false, edit = true }: { found: Pick<Found, ListKey | "summary">; summary?: boolean; edit?: boolean }) {
  const lists = LISTS.filter(([key]) => found[key].length);
  const open = (key: string, label: string) =>
    edit && (
      <button type="button" class="band-edit" popovertarget={`edit-${key}`} aria-label={`Edit ${label.toLowerCase()}`}>
        Edit
      </button>
    );
  return (
    <>
      {summary && (
        <div class="sheet bands">
          <Band title="Summary" icon="proposal" tone="navy" action={open("summary", "Summary")}>
            <p data-from="summary">{found.summary}</p>
          </Band>
        </div>
      )}
      {lists.length > 0 && (
        <div class={`sheet bands bands-${Math.min(3, lists.length)}`}>
          {lists.map(([key, label, icon, tone]) => (
            <Band title={label} icon={icon} tone={tone} n={found[key].length} action={open(key, label)}>
              <ul data-list={key}>
                {found[key].map((x) => (
                  <li>{x}</li>
                ))}
              </ul>
            </Band>
          ))}
        </div>
      )}
      {edit && summary && (
        <EditPanel id="summary" title="Summary" sub="What the project is, in a few lines">
          <label>
            Summary
            <textarea name="summary" rows={6} maxlength={2000}>
              {found.summary}
            </textarea>
          </label>
        </EditPanel>
      )}
      {edit &&
        lists.map(([key, label]) => (
          <EditPanel id={key} title={label} sub={key === "risks" || key === "constraints" ? "Only our team sees these" : "For the brief"}>
            <LinesField name={key} items={found[key]} add={ADD[key]} />
          </EditPanel>
        ))}
    </>
  );
}

/* ---------------- Telling the client ---------------- */

/** A message laid out: its headings, with what's under each. */
export function Message({ text }: { text: string }) {
  const parts = messageParts(text);
  if (!parts.length) return <p class="muted">Nothing here for the client yet.</p>;
  return (
    <>
      {parts.map((x) => (
        <section>
          {x.title && <h3>{x.title}</h3>}
          {x.words && <p>{x.words}</p>}
          {x.lines.length > 0 && (
            <ul>
              {x.lines.map((l) => (
                <li>{l}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}

/** What to tell the client, ready to copy or post. It follows what's ticked until someone rewrites it. */
export function FollowUp({ text, edit = true, note = "Written from what's ticked", children }: { text: string; edit?: boolean; note?: string; children?: any }) {
  return (
    <Section
      title="Follow-up for the client"
      id="followup"
      note={note}
      actions={
        <>
          {edit && (
            <button type="button" class="btn btn-ghost btn-small" popovertarget="edit-followup">
              Edit
            </button>
          )}
          <button type="button" class="btn btn-small" data-copy-target="#followup-text">
            Copy
          </button>
        </>
      }
    >
      <div class="sheet letter">
        <div class="letter-body" data-letter>
          <Message text={text} />
        </div>
        {children && <div class="sheet-foot">{children}</div>}
      </div>
      {edit ? (
        <EditPanel id="followup" title="Follow-up for the client" sub="Once it's edited, it stops following the ticks" wide>
          <label>
            Message
            <textarea name="followup" id="followup-text" rows={16} maxlength={8000} autocomplete="off">
              {text}
            </textarea>
          </label>
        </EditPanel>
      ) : (
        <textarea id="followup-text" hidden readonly>
          {text}
        </textarea>
      )}
    </Section>
  );
}
