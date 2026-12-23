import type { Move, Glance } from "../lib/glance";
import { HEALTH } from "../lib/progress";
import { projectName } from "../lib/portal";
import { PROJECT_STATUSES, type ProjectStatus } from "../lib/types";
import { dayOf, shortDate } from "../lib/util";
import { Panel } from "./admin-layout";
import { daysLate, many } from "./board";
import { HEALTHS } from "./client-timeline";
import { ProjectName } from "./pipeline";
import { Icon } from "./portal-ui";

/** Every project in a line: how it's going, what's next for us, what we're waiting on, and when it finishes. */

const GROUPS: [title: string, statuses: ProjectStatus[]][] = [
  ["In progress", ["active"]],
  ["Before work starts", ["inquiry", "discovery", "proposal"]],
  ["Finished", ["complete", "maintenance"]],
  ["Closed", ["lost"]],
];

const lookId = (s: Glance) => `look-${s.project.id}`;

export function ProjectTable({ rows, today }: { rows: Glance[]; today: string }) {
  const groups = GROUPS.map(([title, statuses]) => ({ title, mine: rows.filter((s) => statuses.includes(s.project.status)) })).filter((g) => g.mine.length);
  return (
    <>
      <div class="sheet">
        <table class="table projects">
          <thead>
            <tr>
              <th>Project</th>
              <th>Status</th>
              <th>Our next step</th>
              <th>Waiting on the client</th>
              <th>Finishes</th>
              <th>
                <span class="sr">Open</span>
              </th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody>
              {groups.length > 1 && (
                <tr class="group">
                  <th colspan={6} scope="rowgroup">
                    {g.title} <span>{g.mine.length}</span>
                  </th>
                </tr>
              )}
              {g.mine.map((s) => (
                <Row s={s} today={today} />
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {rows.map((s) => (
        <QuickLook s={s} today={today} />
      ))}
    </>
  );
}

/** Two lines in every column, so a row reads straight across: what it is, then when. */
function Row({ s, today }: { s: Glance; today: string }) {
  const p = s.project;
  const end = p.plan?.end;
  const over = p.status === "active" && end !== undefined && end < today;
  return (
    <tr data-opens={lookId(s)}>
      <td class="col-main">
        <ProjectName p={p} />
      </td>
      <td class="col-how">
        <How s={s} />
        <PhaseLine s={s} />
      </td>
      <td class="col-ours">
        <Next m={s.ours[0]} today={today} />
      </td>
      <td class="col-theirs">
        <Next m={s.theirs[0]} today={today} />
      </td>
      <td class="col-end">
        {end ? <strong class={over ? "is-late" : undefined}>{shortDate(end)}</strong> : <None />}
        {over && <small class="is-late">Overdue</small>}
      </td>
      <td class="col-open">
        <button type="button" popovertarget={lookId(s)} aria-label={`Everything open on ${projectName(p.name, p.client_company || p.client_name)}`}>
          <Icon name="next" />
        </button>
      </td>
    </tr>
  );
}

const None = () => (
  <span class="muted" aria-label="Nothing">
    –
  </span>
);

function How({ s }: { s: Glance }) {
  const p = s.project;
  return <strong class={`how ${s.health ? `t-${HEALTHS[s.health]}` : `s-${p.status}`}`}>{s.health ? HEALTH[s.health] : PROJECT_STATUSES[p.status]}</strong>;
}

/** The phase and its date, or how long it's been here. */
function PhaseLine({ s }: { s: Glance }) {
  const { phase, project: p } = s;
  if (!phase) return <small>{p.status === "active" ? (p.phases.length ? "Every phase is done" : "No plan yet") : `Since ${shortDate(dayOf(p.status === "inquiry" ? p.created_at : p.updated_at))}`}</small>;
  if (!phase.started) return <small>{phase.name} is next</small>;
  return <small>{phase.end ? `${phase.name} ${phase.late ? "was due" : "until"} ${shortDate(phase.end)}` : phase.name}</small>;
}

function When({ m, today }: { m: Move; today: string }) {
  if (!m.due) return null;
  return m.late ? <span class="is-late">{many(daysLate(m.due, today), "day")} late</span> : <span>{m.due === today ? "Due today" : `Due ${shortDate(m.due)}`}</span>;
}

/** The first thing on a side. The rest are beside the list. */
function Next({ m, today }: { m?: Move; today: string }) {
  if (!m) return <None />;
  return (
    <>
      <strong title={m.title}>{m.title}</strong>
      <small>
        <When m={m} today={today} />
      </small>
    </>
  );
}

const Moves = ({ title, moves, today, none }: { title: string; moves: Move[]; today: string; none: string }) => (
  <section>
    <h3>
      {title} {moves.length > 0 && <span class="count">{moves.length}</span>}
    </h3>
    {moves.length ? (
      <ul class="moves">
        {moves.map((m) => (
          <li>
            <a href={m.href}>{m.title}</a>
            <When m={m} today={today} />
          </li>
        ))}
      </ul>
    ) : (
      <p class="muted">{none}</p>
    )}
  </section>
);

/** One project without leaving the list. */
function QuickLook({ s, today }: { s: Glance; today: string }) {
  const p = s.project;
  const org = p.client_company || p.client_name;
  const base = `/admin/projects/${p.id}`;
  return (
    <Panel id={lookId(s)} title={projectName(p.name, org)} sub={org}>
      <div class="about">
        <div class="look-how">
          <How s={s} />
          {s.why && <span>{s.why}</span>}
        </div>
        {s.phase && (
          <dl class="about-dates">
            <div>
              <dt>{s.phase.started ? "Working on" : "Up next"}</dt>
              <dd>
                {s.phase.name} {s.phase.end && s.phase.started && <small class={s.phase.late ? "is-late" : undefined}>{`${s.phase.late ? "was due" : "until"} ${shortDate(s.phase.end)}`}</small>}
              </dd>
            </div>
            <div>
              <dt>Finishes</dt>
              <dd>{p.plan ? shortDate(p.plan.end) : "Not set"}</dd>
            </div>
          </dl>
        )}
        <Moves title="Our next steps" moves={s.ours} today={today} none="Nothing open for us." />
        <Moves title="Waiting on the client" moves={s.theirs} today={today} none="Nothing to wait for." />
        {s.update && (
          <section>
            <h3>Last update to the client, {shortDate(s.update.on)}</h3>
            <p>{s.update.summary}</p>
          </section>
        )}
        {s.latest.length > 0 && (
          <section>
            <h3>Latest</h3>
            <ul class="moves">
              {s.latest.map((x) => (
                <li>
                  <span>{x.text}</span>
                  <span>{shortDate(x.on)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <footer>
          <a class="btn" href={base}>
            Open the project
          </a>
          <a class="btn btn-ghost" href={`${base}?tab=timeline`}>
            Timeline
          </a>
          <a class="btn btn-ghost" href={`${base}?tab=plan`}>
            Plan
          </a>
        </footer>
      </div>
    </Panel>
  );
}
