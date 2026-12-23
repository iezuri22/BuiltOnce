import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { emailConfigured } from "../../lib/email";
import { DUE_GROUPS, type DueGroup, type Side, type WorkTask, allTasks, dueGroup, saveTask, saveTeamTask } from "../../lib/progress";
import { projectName } from "../../lib/portal";
import { getProject } from "../../lib/services";
import { addDays, formatDate, todayIso } from "../../lib/util";
import { AdminLayout, Empty, Section, type Tone, back } from "../../views/admin-layout";
import { AddTaskButton, AddTaskPanel, TaskTable } from "../../views/tasks";
import { emailClient, told } from "./workspace";

/** Everything to do, across projects: our next steps and what clients owe us. */
export const taskRoutes = new Hono<AppEnv>();

/** Finished work stays in reach for two weeks. */
export const finishedSince = (today: string) => `${addDays(today, -14)}T00:00:00Z`;

const GROUPS = Object.entries(DUE_GROUPS) as [DueGroup, string][];
const TONES: Record<DueGroup, Tone> = { late: "red", week: "blue", later: "navy", none: "grey" };

/** Back to the admin page a form was sent from. */
export const cameFrom = (form: Record<string, unknown>, otherwise: string) => (typeof form.from === "string" && /^\/admin(?:[/?#]|$)/.test(form.from) ? form.from : otherwise);

export const readTask = (form: Record<string, unknown>) => {
  const text = (key: string, max: number) => (typeof form[key] === "string" ? (form[key] as string).trim().slice(0, max) : "");
  const due = text("due_on", 10);
  return { title: text("title", 150), detail: text("detail", 5000) || null, due_on: /^\d{4}-\d{2}-\d{2}$/.test(due) && !Number.isNaN(Date.parse(due)) ? due : null };
};

taskRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const today = todayIso();
  const [everything, { results: projects }] = await Promise.all([
    allTasks(db, { since: finishedSince(today) }),
    db.prepare("SELECT p.id, p.name, COALESCE(NULLIF(c.company, ''), c.name) AS client FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.status != 'lost' ORDER BY client, p.name").all<{ id: string; name: string; client: string }>(),
  ]);
  const side = (["team", "client"] as const).find((x) => x === c.req.query("side"));
  const project = projects.find((p) => p.id === c.req.query("project"))?.id;
  const mine = everything.filter((t) => (!side || t.side === side) && (!project || t.project_id === project));
  const open = mine.filter((t) => !t.done_at);
  const done = mine.filter((t) => t.done_at);
  const parts = new Map<DueGroup, WorkTask[]>(GROUPS.map(([key]) => [key, open.filter((t) => dueGroup(t.due_on, today) === key)]));
  const asked = c.req.query("show");
  const show = asked === "done" ? "done" : GROUPS.find(([key]) => key === asked)?.[0];
  const url = (next: { show?: string }) => {
    const q = new URLSearchParams({ ...(side && { side }), ...(project && { project }), ...(next.show && { show: next.show }) }).toString();
    return `/admin/tasks${q && `?${q}`}`;
  };
  const here = url({ show });
  const table = (tasks: WorkTask[]) => <TaskTable tasks={tasks} today={today} from={here} project />;
  const pill = (key: string | undefined, label: string, n: number) => (
    <a href={url({ show: key })} class={show === key ? "active" : ""} aria-current={show === key ? "true" : undefined}>
      {label}
      <b>{n}</b>
    </a>
  );
  const busy = new Set(open.map((t) => t.project_id)).size;
  return c.html(
    <AdminLayout c={c} title="Tasks" sub={open.length ? `${open.length} open across ${busy} project${busy === 1 ? "" : "s"}` : "Nothing open"} actions={<AddTaskButton />}>
      <div class="toolbar">
        <nav class="filters" aria-label="Show">
          {pill(undefined, "All open", open.length)}
          {GROUPS.map(([key, label]) => pill(key, label, parts.get(key)!.length))}
          {pill("done", "Finished", done.length)}
        </nav>
        <form class="picks" data-auto>
          {show && <input type="hidden" name="show" value={show} />}
          <select name="side" aria-label="Owner">
            <option value="">All owners</option>
            <option value="team" selected={side === "team"}>
              Our team
            </option>
            <option value="client" selected={side === "client"}>
              Clients
            </option>
          </select>
          <select name="project" aria-label="Project">
            <option value="">All projects</option>
            {projects.map((p) => (
              <option value={p.id} selected={p.id === project}>
                {projectName(p.name, p.client)} ({p.client})
              </option>
            ))}
          </select>
          <noscript>
            <button class="btn btn-ghost" type="submit">
              Show
            </button>
          </noscript>
        </form>
      </div>
      {show === "done" ? (
        done.length ? (
          <Section title="Finished in the last two weeks" count={done.length} tone="green">
            {table(done)}
          </Section>
        ) : (
          <Empty>Nothing finished in the last two weeks.</Empty>
        )
      ) : (show ? parts.get(show)! : open).length ? (
        GROUPS.filter(([key]) => (!show || key === show) && parts.get(key)!.length).map(([key, label]) => (
          <Section title={label} count={parts.get(key)!.length} tone={TONES[key]}>
            {table(parts.get(key)!)}
          </Section>
        ))
      ) : (
        <Empty>{show || side || project ? "Nothing here." : "No open tasks. Add one, or paste a meeting and its next steps land here."}</Empty>
      )}
      <AddTaskPanel from={here} side="team" project={project} projects={projects} notify={emailConfigured(c.env) ? <Notify /> : null} />
    </AdminLayout>,
  );
});

export const Notify = () => (
  <label class="check">
    <input type="checkbox" name="notify" value="1" checked /> Email the client
  </label>
);

taskRoutes.post("/", async (c) => {
  const form = await c.req.parseBody();
  const p = typeof form.project === "string" ? await getProject(c.env.DB, form.project) : null;
  const side: Side = form.side === "client" ? "client" : "team";
  const url = cameFrom(form, "/admin/tasks");
  const input = readTask(form);
  if (!p) return back(c, url, undefined, "Choose a project for the task.");
  if (!input.title) return back(c, url, undefined, "Say what needs doing.");
  if (side === "team") {
    await saveTeamTask(c.env.DB, p.id, null, input);
    return back(c, url, `Added: ${input.title}`);
  }
  await saveTask(c.env.DB, p.id, null, input);
  const n = form.notify ? await emailClient(c, p, `${p.name}: we need something from you`, [input.title, input.detail, input.due_on && `By ${formatDate(input.due_on)}.`].filter(Boolean).join("\n\n"), `/portal/projects/${p.id}/todo`) : 0;
  return back(c, url, `On the client's to-do list: ${input.title}.${told(n)}`);
});
