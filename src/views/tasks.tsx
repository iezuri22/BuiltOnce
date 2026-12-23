import { type Side, type WorkTask, dueGroup } from "../lib/progress";
import { projectName } from "../lib/portal";
import { dayOf, formatDate, shortDate } from "../lib/util";
import { Panel, toneOf } from "./admin-layout";
import { Icon } from "./portal-ui";

/** Tasks and next steps, laid out the same way wherever they show up in admin. */

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** How long something has been on the list: "Today", "12d". */
export function Age({ since, today }: { since: string; today: string }) {
  const n = days(dayOf(since), today);
  return (
    <span class={n > 30 ? "age is-old" : "age"} title={`Added ${formatDate(since)}`}>
      {n < 1 ? "Today" : `${n}d`}
    </span>
  );
}

/** When it's due, in the words that matter: "3d late", "Tomorrow", "Jan 8". */
export function Due({ on, today }: { on: string | null; today: string }) {
  if (!on) return <span class="muted">No date</span>;
  const n = days(today, on);
  return (
    <span class={n < 0 ? "due is-late" : n < 2 ? "due is-soon" : "due"} title={formatDate(on)}>
      {n < 0 ? `${-n}d late` : n === 0 ? "Today" : n === 1 ? "Tomorrow" : shortDate(on)}
    </span>
  );
}

/** Whose it is: a dot for the side, and a name. */
export function Owner({ side, client }: { side: Side; client: string }) {
  return (
    <span class={`owner is-${side}`}>
      <i />
      {side === "team" ? "Our team" : client}
    </span>
  );
}

export function ProjectLink({ id, name, org }: { id: string; name: string; org: string }) {
  return (
    <>
      <a class={`proj t-${toneOf(name)}`} href={`/admin/projects/${id}?tab=tasks`}>
        {projectName(name, org)}
      </a>
      <small>{org}</small>
    </>
  );
}

/** What was said about a task: how much, how much of it is new, and the conversation. */
export interface Said {
  count: number;
  unread: number;
  thread: any;
}

const SIDE_ID = { team: "ours", client: "task" } as const;
const panelId = (t: WorkTask) => `open-${SIDE_ID[t.side]}-${t.id}`;

/** Each row is one thing to do. Pressing it opens the task beside the list, so the list stays put. */
export function TaskTable({ tasks, today, from, project = false, talk }: { tasks: WorkTask[]; today: string; from: string; project?: boolean; talk?: (t: WorkTask) => Said | null }) {
  return (
    <>
      <div class="sheet">
        <table class={project ? "table tasks tasks-all" : "table tasks"}>
          <thead>
            <tr>
              <th>Task</th>
              {project && <th>Project</th>}
              <th>Owner</th>
              <th>Age</th>
              <th>Due</th>
              <th>
                <span class="sr">Finish it</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => {
              const said = talk?.(t);
              return (
                <tr class={t.done_at ? "row-done" : `row-${dueGroup(t.due_on, today)}`} id={`${SIDE_ID[t.side]}-${t.id}`}>
                  <td class="col-main">
                    <button type="button" class="row-open" popovertarget={panelId(t)}>
                      <strong>{t.title}</strong>
                      {t.detail && <span class="row-detail">{t.detail}</span>}
                      {said && (
                        <span class={said.unread ? "row-said is-new" : "row-said"}>
                          <Icon name="messages" />
                          {said.unread ? `${said.unread} new` : said.count === 1 ? "1 comment" : `${said.count} comments`}
                        </span>
                      )}
                    </button>
                  </td>
                  {project && (
                    <td>
                      <ProjectLink id={t.project_id} name={t.project_name} org={t.client_company || t.client_name} />
                    </td>
                  )}
                  <td>
                    <Owner side={t.side} client={t.client_name} />
                  </td>
                  <td>
                    <Age since={t.created_at} today={today} />
                  </td>
                  <td>{t.done_at ? <span class="muted">{t.done_by ? `${t.done_by}, ${shortDate(t.done_at)}` : `Done ${shortDate(t.done_at)}`}</span> : <Due on={t.due_on} today={today} />}</td>
                  <td class="col-act">
                    <form method="post" action={`${taskUrl(t)}/done`}>
                      <input type="hidden" name="done" value={t.done_at ? "" : "1"} />
                      <input type="hidden" name="from" value={from} />
                      <button class={t.done_at ? "act act-undo" : "act"} type="submit" aria-label={t.done_at ? `Put back: ${t.title}` : `Done: ${t.title}`}>
                        {t.done_at ? "Undo" : "Done"}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {tasks.map((t) => (
        <TaskPanel task={t} today={today} from={from} said={talk?.(t) ?? null} />
      ))}
    </>
  );
}

const taskUrl = (t: WorkTask) => `/admin/projects/${t.project_id}/${t.side === "team" ? "team-tasks" : "tasks"}/${t.id}`;

/** One task: where it stands, what was said about it, and everything that can be done with it. */
function TaskPanel({ task: t, today, from, said }: { task: WorkTask; today: string; from: string; said: Said | null }) {
  const org = t.client_company || t.client_name;
  return (
    <Panel id={panelId(t)} title={t.title} sub={`${projectName(t.project_name, org)}, ${org}`}>
      <dl class="facts">
        <div>
          <dt>Owner</dt>
          <dd>
            <Owner side={t.side} client={t.client_name} />
          </dd>
        </div>
        <div>
          <dt>Added</dt>
          <dd>{shortDate(t.created_at)}</dd>
        </div>
        <div>
          <dt>{t.done_at ? "Finished" : "Due"}</dt>
          <dd>{t.done_at ? shortDate(t.done_at) : <Due on={t.due_on} today={today} />}</dd>
        </div>
      </dl>
      {said && (
        <section class="panel-talk">
          <h3>Comments</h3>
          {said.thread}
        </section>
      )}
      <form method="post" action={taskUrl(t)} class="stack">
        <input type="hidden" name="from" value={from} />
        <TaskFields task={t} />
        <div class="panel-foot">
          <button class="btn" type="submit">
            Save
          </button>
          <button class="act" type="submit" name="done" value={t.done_at ? "" : "1"} formaction={`${taskUrl(t)}/done`} formnovalidate>
            {t.done_at ? "Put it back" : "Mark as done"}
          </button>
          {t.side === "client" && (
            <a class="btn btn-ghost" href={`/admin/projects/${t.project_id}?tab=messages&topic=task:${t.id}#write`}>
              Comment
            </a>
          )}
          <button class="linklike danger" type="submit" formaction={`${taskUrl(t)}/delete`} formnovalidate>
            Delete
          </button>
        </div>
      </form>
    </Panel>
  );
}

export function TaskFields({ task: t }: { task?: Pick<WorkTask, "title" | "due_on" | "detail"> }) {
  return (
    <>
      <label>
        Task
        <input name="title" maxlength={150} required value={t?.title ?? ""} />
      </label>
      <label>
        Due <span class="opt">optional</span>
        <input type="date" name="due_on" value={t?.due_on ?? ""} />
      </label>
      <label>
        Details <span class="opt">optional</span>
        <textarea name="detail" rows={3} maxlength={5000}>
          {t?.detail ?? ""}
        </textarea>
      </label>
    </>
  );
}

export function AddTaskButton({ side }: { side?: Side }) {
  return (
    <button type="button" class={side ? "btn btn-ghost btn-small" : "btn"} popovertarget={side ? `add-${side}` : "add-task"}>
      <Icon name="plus" />
      Add a task
    </button>
  );
}

/** One form for both sides: ours, or something the client needs to do. */
export function AddTaskPanel({
  id = "add-task",
  from,
  side,
  project,
  projects,
  notify,
}: {
  id?: string;
  from: string;
  side: Side;
  project?: string;
  projects?: { id: string; name: string; client: string }[];
  notify: any;
}) {
  return (
    <Panel id={id} title="Add a task">
      <form method="post" action="/admin/tasks" class="stack">
        <input type="hidden" name="from" value={from} />
        <fieldset class="choice" aria-label="Who does it">
          <label>
            <input type="radio" name="side" value="team" checked={side === "team"} /> Our team
          </label>
          <label>
            <input type="radio" name="side" value="client" checked={side === "client"} /> The client
          </label>
        </fieldset>
        {projects ? (
          <label>
            Project
            <select name="project" required>
              <option value="">Choose one</option>
              {projects.map((p) => (
                <option value={p.id} selected={p.id === project}>
                  {projectName(p.name, p.client)} ({p.client})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="project" value={project} />
        )}
        <TaskFields />
        <div class="if-client">{notify}</div>
        <div>
          <button class="btn" type="submit">
            Add
          </button>
        </div>
      </form>
    </Panel>
  );
}
