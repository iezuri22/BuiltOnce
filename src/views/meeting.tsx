import { type Change, KIND_NAMES, MOVES, type Shift, type Standing, about, words } from "../lib/compare";
import { type Found, type FoundStep, OWNERS } from "../lib/meetings";
import { PRIORITIES } from "../lib/requirements";
import { type Transcript, findQuote } from "../lib/transcript";
import type { ProjectWithClient } from "../lib/types";
import { shortDate } from "../lib/util";
import { Panel, Section, Tile, type Tone } from "./admin-layout";
import { Icon } from "./portal-ui";
import { Due, Owner } from "./tasks";

/** A meeting's results: where the project stands, and a table each for what changed, what's new and who does what next. */

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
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

/** The words it came from. When they're already in the row, only who said them. */
function Quote({ said, transcript, shown = "" }: { said: string; transcript: Transcript; shown?: string }) {
  const at = said ? findQuote(transcript.turns, said) : -1;
  if (at < 0) return null;
  const who = transcript.turns[at]!.speaker;
  const same = Boolean(shown) && words(said).endsWith(words(shown));
  return (
    <button type="button" class="quote" popovertarget="transcript" popovertargetaction="show" data-turn={at} title="Read it in the transcript">
      <span>
        <b>{same ? (who ? `${who} said this` : "In the notes") : who}</b> {!same && <q>{said}</q>}
      </span>
    </button>
  );
}

/* ---------------- Where the project stands ---------------- */

const SHOWN = 5;

function Listed({ items, empty }: { items: any[]; empty: string }) {
  if (!items.length) return <p class="muted">{empty}</p>;
  return (
    <>
      <ul>{items.slice(0, SHOWN)}</ul>
      {items.length > SHOWN && (
        <details class="item-edit">
          <summary>{items.length - SHOWN} more</summary>
          <ul>{items.slice(SHOWN)}</ul>
        </details>
      )}
    </>
  );
}

const Now = ({ x }: { x: Change }) => <span class={`chip t-${moveTone(x.to)}`}>{x.to === "moved" ? shortDate(x.due_on) : moveName(x)}</span>;

/** The project on the day it was read, with what this meeting settled marked on it. */
export function StandingBoard({ s, comparison, changes, past, client }: { s: Standing; comparison: string; changes: Change[]; past: boolean; client: string }) {
  const settled = (kinds: Change["kind"][], title: string) => changes.find((x) => kinds.includes(x.kind) && x.title === title);
  const plan = s.schedule;
  const [lead, ...rest] = comparison.split(/(?<=[a-z\d)”"][.!?])\s+(?=[A-Z“"])/).filter(Boolean);
  const risksLeft = s.risks.filter((r) => !settled(["risk"], r)).length;
  const late = plan ? plan.late : 0;
  return (
    <Section title={past ? "Where the project stood" : "Where the project stands"} note={shortDate(s.on)}>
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
        <div class="stand-cols">
          <div>
            <h3>
              <Tile icon="check" tone="green" />
              {s.since ? `Done since ${shortDate(s.since.on)}` : "Done so far"}
            </h3>
            <Listed items={s.done.map((x) => <li>{x}</li>)} empty="Nothing yet." />
          </div>
          <div>
            <h3>
              <Tile icon="calendar" tone={late ? "red" : "blue"} />
              Schedule
            </h3>
            {plan ? (
              <ul>
                {plan.phases.map((x, i) => {
                  const now = settled(["phase"], x.name);
                  const isLate = i === plan.at && plan.late > 0;
                  return (
                    <li class={i === plan.at ? "is-now" : ""}>
                      {x.name}
                      <span class="stand-was">
                        <span class={now ? "was" : isLate ? "is-late" : ""}>
                          {x.status === "done" ? "Done" : isLate ? `${many(plan.late, "day")} late` : `${x.status === "in_progress" ? "Due" : "By"} ${shortDate(x.end)}`}
                        </span>
                        {now && <Now x={now} />}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p class="muted">No phases with dates yet.</p>
            )}
          </div>
          <div>
            <h3>
              <Tile icon="todo" tone="violet" />
              Still open
            </h3>
            <Listed
              items={[
                ...s.open.map((t) => {
                  const now = settled([t.who === "team" ? "ours" : "task"], t.title);
                  const isLate = Boolean(t.due_on && t.due_on < s.on);
                  return (
                    <li>
                      {t.title}
                      <span class="stand-was">
                        <span>{t.who === "team" ? OWNERS.team : client}</span>
                        {t.due_on && <span class={now ? "was" : isLate ? "is-late" : ""}>{isLate && !now ? `was due ${shortDate(t.due_on)}` : shortDate(t.due_on)}</span>}
                        {now && <Now x={now} />}
                      </span>
                    </li>
                  );
                }),
                ...(s.questions ? [<li>{many(s.questions, "open question")}</li>] : []),
              ]}
              empty="Nothing."
            />
          </div>
          <div>
            <h3>
              <Tile icon="flag" tone={risksLeft ? "red" : "grey"} />
              Risks
            </h3>
            <Listed
              items={s.risks.map((r) => {
                const now = settled(["risk"], r);
                return (
                  <li>
                    {r}
                    {now && (
                      <span class="stand-was">
                        <Now x={now} />
                      </span>
                    )}
                  </li>
                );
              })}
              empty="None noted."
            />
          </div>
        </div>
      </div>
    </Section>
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

const Earlier = ({ s }: { s: Shift }) => (
  <>
    {s.before}
    {s.on && <small>Said {shortDate(s.on)}</small>}
  </>
);

/** Something that was said differently and touches nothing on the project. */
export function ShiftTable({ shifts, transcript }: { shifts: Shift[]; transcript: Transcript }) {
  return (
    <div class="sheet">
      <table class="table shifts">
        <thead>
          <tr>
            <th>Before</th>
            <th>Now</th>
          </tr>
        </thead>
        <tbody>
          {shifts.map((s) => (
            <tr class="t-violet">
              <td>
                <Earlier s={s} />
              </td>
              <td>
                <strong>{s.now}</strong>
                <Quote said={s.quote} transcript={transcript} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Pick = ({ name, on, label }: { name: string; on: boolean; label: string }) => (
  <td class="col-pick">
    <label>
      <input type="checkbox" name={name} value="1" checked={on} aria-label={label} />
    </label>
  </td>
);

const PickHead = () => (
  <th class="col-pick">
    <span class="sr">Add it</span>
  </th>
);

const was = (x: Change) => (x.was ? x.was.replace(/^by /, "Due ") : { question: "Not answered", risk: "Open", limit: "As written" }[x.kind as string] ?? "Open");

/** What the meeting finishes, moves, answers or changes. Editable until it's added. */
export function ChangeTable({ changes, before, transcript, bills, edit = true }: { changes: Change[]; before: Map<object, Shift>; transcript: Transcript; bills?: Set<string>; edit?: boolean }) {
  return (
    <div class="sheet">
      <table class="table founds">
        <thead>
          <tr>
            {edit && <PickHead />}
            <th>Item</th>
            <th>Type</th>
            <th>Before</th>
            <th>Now</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((x, i) => {
            const moves = Object.entries(MOVES[x.kind]);
            const wording = { question: "The answer", limit: "New wording" }[x.kind as string];
            const earlier = before.get(x);
            return (
              <tr class={`found found-change t-${moveTone(x.to)}`}>
                {edit && <Pick name={`c${i}`} on={x.sure} label={`Update ${x.title}`} />}
                <td class="col-main">
                  <strong>{x.title}</strong>
                  <Quote said={x.quote} transcript={transcript} shown={x.note} />
                </td>
                <td class="col-type">{KIND_NAMES[x.kind]}</td>
                <td class="col-was">{earlier ? <Earlier s={earlier} /> : was(x)}</td>
                <td class="col-now">
                  <div class="row-line">
                    {!edit || moves.length === 1 ? (
                      <span class={`chip t-${moveTone(x.to)}`}>{!edit && x.to === "moved" ? shortDate(x.due_on) : moveName(x)}</span>
                    ) : (
                      <select name={`c${i}_to`} aria-label="What happened">
                        {moves.map(([k, name]) => (
                          <option value={k} selected={k === x.to}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                    {edit && "moved" in MOVES[x.kind] && <input type="date" name={`c${i}_due`} value={x.due_on ?? ""} aria-label="New date" />}
                  </div>
                  {edit && wording ? (
                    <textarea class="cell-edit" name={`c${i}_note`} rows={1} maxlength={500} aria-label={wording} placeholder={wording}>
                      {x.note}
                    </textarea>
                  ) : (
                    x.note && <p class="cell-note">{x.note}</p>
                  )}
                  {edit && bills?.has(x.id) && <small>Marking it started opens its invoice.</small>}
                  {edit && x.to === "dropped" && <small>Takes the requirement and its write-up out of the brief.</small>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** It also came up in an earlier meeting. */
const Before = ({ url, at }: { url: (note: string) => string; at: FoundStep["before"] }) =>
  at && (
    <a class="found-before" href={url(at.note)}>
      {at.left ? "Left out on" : "Also came up"} {shortDate(at.on)}
    </a>
  );

const LEVELS = { must: "Must have", should: "Should have", could: "Nice to have" };

export function FeatureTable({ p, found, before, transcript, titles, noteUrl }: { p: ProjectWithClient; found: Found; before: Map<object, Shift>; transcript: Transcript; titles: Map<string, string>; noteUrl: (note: string) => string }) {
  return (
    <div class="sheet">
      <table class="table founds">
        <thead>
          <tr>
            <PickHead />
            <th>Requirement</th>
            <th>Type</th>
            <th>Priority</th>
          </tr>
        </thead>
        <tbody>
          {found.features.map((f, i) => {
            const adds = titles.get(f.match);
            const earlier = before.get(f);
            return (
              <tr class={`found t-${adds ? "blue" : "violet"}`}>
                <Pick name={`f${i}`} on={!f.before?.left} label={`Add ${f.title}`} />
                <td class="col-main">
                  {adds ? (
                    <a href={`/admin/projects/${p.id}/requirement/${f.match}`} target="_blank" rel="noopener">
                      {adds}
                    </a>
                  ) : (
                    <input class="cell-edit cell-title" name={`f${i}_title`} value={f.title} maxlength={80} aria-label="Requirement" />
                  )}
                  <textarea class="cell-edit" name={`f${i}_detail`} rows={1} maxlength={400} aria-label={adds ? "What's new" : "In one sentence"} placeholder="In one sentence">
                    {f.detail}
                  </textarea>
                  {earlier && (
                    <p class="cell-note">
                      {earlier.on ? `Said ${shortDate(earlier.on)}: ` : "Before: "}
                      {earlier.before}
                    </p>
                  )}
                  <div class="cell-foot">
                    <Quote said={f.quote} transcript={transcript} shown={f.detail} />
                    {!earlier && <Before url={noteUrl} at={f.before} />}
                  </div>
                  {(f.description || f.done.length > 0) && (
                    <button type="button" class="open-more" popovertarget={`writeup-${i}`}>
                      <Icon name="proposal" />
                      Write-up
                    </button>
                  )}
                </td>
                <td class="col-type">
                  <span class={`chip t-${adds ? "blue" : "violet"}`}>{adds ? "More detail" : "New"}</span>
                </td>
                <td class="col-set">
                  <select name={`f${i}_priority`} aria-label="Priority">
                    {PRIORITIES.map((x) => (
                      <option value={x} selected={x === f.priority}>
                        {LEVELS[x]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {found.features.map(
        (f, i) =>
          (f.description || f.done.length > 0) && (
            <Panel id={`writeup-${i}`} title={titles.get(f.match) ?? f.title} sub={f.match ? "Added to the write-up it has" : "Write-up"} wide>
              <div class="stack">
                <label>
                  Write-up
                  <textarea name={`f${i}_description`} rows={Math.min(18, f.description.split("\n").length + 3)} maxlength={8000}>
                    {f.description}
                  </textarea>
                </label>
                {f.done.length > 0 && (
                  <label>
                    Finished when <span class="opt">one per line</span>
                    <textarea name={`f${i}_done`} rows={f.done.length + 1}>
                      {f.done.join("\n")}
                    </textarea>
                  </label>
                )}
                <div>
                  <button type="button" class="btn" popovertarget={`writeup-${i}`} popovertargetaction="hide">
                    Done
                  </button>
                </div>
              </div>
            </Panel>
          ),
      )}
    </div>
  );
}

export function StepTable({ steps, transcript, client, noteUrl }: { steps: FoundStep[]; transcript: Transcript; client: string; noteUrl: (note: string) => string }) {
  return (
    <div class="sheet">
      <table class="table founds">
        <thead>
          <tr>
            <PickHead />
            <th>Next step</th>
            <th>Owner</th>
            <th>Due</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) => (
            <tr class={`found is-${s.owner}`}>
              <Pick name={`s${i}`} on={!s.before?.left} label={`Add ${s.title}`} />
              <td class="col-main">
                <input class="cell-edit cell-title" name={`s${i}_title`} value={s.title} maxlength={150} aria-label="Next step" />
                <textarea class="cell-edit" name={`s${i}_detail`} rows={1} maxlength={2000} aria-label="Details" placeholder="Details, optional">
                  {s.detail}
                </textarea>
                <div class="cell-foot">
                  <Quote said={s.quote} transcript={transcript} />
                  <Before url={noteUrl} at={s.before} />
                </div>
              </td>
              <td class="col-set">
                <select name={`s${i}_owner`} aria-label="Whose it is">
                  <option value="team" selected={s.owner === "team"}>
                    Our team
                  </option>
                  <option value="client" selected={s.owner === "client"}>
                    {client}
                  </option>
                </select>
              </td>
              <td class="col-set">
                <input type="date" name={`s${i}_due`} value={s.due_on ?? ""} aria-label="By when" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Next steps once they're on the project. */
export function StepList({ steps, client, today }: { steps: FoundStep[]; client: string; today: string }) {
  return (
    <div class="sheet">
      <table class="table">
        <thead>
          <tr>
            <th>Next step</th>
            <th>Owner</th>
            <th>Due</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s) => (
            <tr class={`is-${s.owner}`}>
              <td class="col-main">
                <strong>{s.title}</strong>
                {s.detail && <span class="row-detail">{s.detail}</span>}
              </td>
              <td>
                <Owner side={s.owner} client={client} />
              </td>
              <td>
                <Due on={s.due_on} today={today} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
