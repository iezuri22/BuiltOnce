import { Hono } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { seesBilling } from "../lib/accounts";
import { clientOverview, listClientRequests } from "../lib/portal";
import {
  HEALTH,
  type Health,
  type ProjectTask,
  type ProjectUpdate,
  UPDATE_EVERY_DAYS,
  getTask,
  listTasks,
  listUpdates,
  markUpdatesSeen,
  setTaskDone,
} from "../lib/progress";
import { clientTimeline } from "../lib/timeline";
import { addDays, dayOf, linkify, lines, renderMarkdown, todayIso } from "../lib/util";
import { type ProjectMessage, clientRoom, deleteOwnFile, isImage, libraryHref, projectLibrary, projectMessages, readUploads, saveFiles, sendProjectMessage } from "../lib/workspace";
import { ClientTimeline } from "../views/client-timeline";
import { AttachField, Attachments, fileKind, fileSize, opensInTab } from "../views/files";
import { ErrorAlert, Icon, Pill, type Tone, shortDate } from "../views/portal-ui";
import { TodoRows, todoList } from "../views/portal-todo";
import { CommentList, Comments, Page, type ProjectFrame, WRITE_ERRORS, loadFrame, readTopics, readWriting, tellOwner, withQuery, writeError } from "./client-workspace";

/** More pages inside a project: what we need from the client, updates from the team, its timeline, and every file in one place. */
export const progressRoutes = new Hono<AppEnv>();

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/* ---------------- Updates ---------------- */

const HEALTH_TONE: Record<Health, Tone> = { on_track: "done", at_risk: "action", delayed: "late" };
export const HealthPill = ({ health }: { health: Health }) => <Pill tone={HEALTH_TONE[health]}>{HEALTH[health]}</Pill>;

/** "December 18", with the year when it isn't this one. */
const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", ...(dayOf(iso).slice(0, 4) === todayIso().slice(0, 4) ? {} : { year: "numeric" }) }).format(new Date(dayOf(iso) + "T00:00:00Z"));

/** What got done and what's next, side by side. */
export function UpdateLists({ update: u }: { update: Pick<ProjectUpdate, "done" | "next"> }) {
  const sides: [string, string, string[]][] = [
    ["Done", "is-done", lines(u.done ?? "")],
    ["Next", "is-next", lines(u.next ?? "")],
  ];
  return sides.some(([, , items]) => items.length) ? (
    <div class="update-lists">
      {sides
        .filter(([, , items]) => items.length)
        .map(([title, kind, items]) => (
          <section>
            <h3>{title}</h3>
            <ul class={kind}>
              {items.map((x) => (
                <li>{raw(linkify(x))}</li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  ) : null;
}

/** A project's newest update, on the home page and its overview. */
export function LatestUpdate({ update: u, name }: { update: Omit<ProjectUpdate, "files">; name?: string }) {
  const page = `/portal/projects/${u.project_id}/updates`;
  return (
    <section class="app-card update">
      <div class="card-head">
        <h2>{name ?? "Latest update"}</h2>
        <span class="update-state">
          <span class="card-note">{shortDate(u.posted_at)}</span>
          <HealthPill health={u.health} />
        </span>
      </div>
      <p class="spec-lead">{u.summary}</p>
      <UpdateLists update={u} />
      <p>
        <a class="go" href={`${page}#update-${u.id}`}>
          {u.body ? "Read the full update" : "All updates"}
        </a>
      </p>
    </section>
  );
}

progressRoutes.get("/:id/updates", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const db = c.env.DB;
  const fresh = frame.waiting?.updates ?? 0;
  await readTopics(c, frame, ["update:*"]);
  const [updates, messages] = await Promise.all([listUpdates(db, project.id, { posted: true }), projectMessages(db, project.id, ["update:*"])]);
  if (fresh) await markUpdatesSeen(db, user.id, project.id);
  const errOn = c.req.query("on") ?? "";
  const due = project.status === "active" && updates[0] ? addDays(dayOf(updates[0].posted_at!), UPDATE_EVERY_DAYS) : null;
  return c.html(
    <Page c={c} title="Updates" frame={frame} tab="/updates">
      {updates.length ? (
        <div class="app-grid">
          <div class="app-col">
            {updates.map((u, i) => {
              const topic = `update:${u.id}`;
              const said = messages.filter((m) => m.topic === topic);
              return (
                <article class="app-card update" id={`update-${u.id}`}>
                  <header class="card-head">
                    <h2>{longDate(u.posted_at!)}</h2>
                    <span class="update-state">
                      {i < fresh && <Pill tone="action">New</Pill>}
                      <HealthPill health={u.health} />
                    </span>
                  </header>
                  <p class="spec-lead">{u.summary}</p>
                  <UpdateLists update={u} />
                  {u.body && <div class="rich">{raw(renderMarkdown(u.body, { breaks: true }))}</div>}
                  <Attachments files={u.files} base="/portal/files" />
                  <details class="update-talk" open={said.length > 0 || errOn === topic}>
                    <summary>
                      <Icon name="messages" />
                      {said.length ? many(said.length, "comment") : "Comment"}
                    </summary>
                    <Comments frame={frame} topic={topic} messages={said} placeholder="Ask about this update" error={errOn === topic ? writeError(c) : undefined} />
                  </details>
                </article>
              );
            })}
          </div>
          <aside class="app-side">
            {due && (
              <section class="app-card">
                <h2>Next update</h2>
                <p class="big-date">{longDate(due)}</p>
                <p class="card-none">One every week until launch.</p>
              </section>
            )}
            {updates.length > 1 && (
              <section class="app-card">
                <h2>All updates</h2>
                <ol class="update-nav">
                  {updates.map((u) => (
                    <li>
                      <a href={`#update-${u.id}`}>
                        <i class={`health health-${u.health}`} title={HEALTH[u.health]} />
                        {shortDate(u.posted_at)}
                      </a>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </aside>
        </div>
      ) : (
        <section class="app-card app-empty">
          <h2>No updates yet</h2>
          <p>Once work begins, you'll get one every week: what got done, what's next, and whether we're on track.</p>
        </section>
      )}
    </Page>,
  );
});

/* ---------------- Timeline ---------------- */

progressRoutes.get("/:id/timeline", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const t = await clientTimeline(c.env.DB, frame.project, { billing: seesBilling(frame.user) });
  return c.html(
    <Page c={c} title="Timeline" frame={frame} tab="/timeline">
      <ClientTimeline t={t} by={c.req.query("by") === "phase" ? "phase" : "week"} />
    </Page>,
  );
});

/* ---------------- To do ---------------- */

/** When something is needed, and whether that's passed. */
function Due({ task, today }: { task: ProjectTask; today: string }) {
  if (!task.due_on) return null;
  const late = task.due_on < today;
  return <Pill tone={late ? "late" : "info"}>{late ? `Was due ${shortDate(task.due_on)}` : `By ${shortDate(task.due_on)}`}</Pill>;
}

function OpenTask({ frame, task, today, said, open, error }: { frame: ProjectFrame; task: ProjectTask; today: string; said: ProjectMessage[]; open: boolean; error?: string }) {
  return (
    <li>
      <details class="ask task" id={`task-${task.id}`} open={open}>
        <summary>
          <i class="task-box" aria-hidden="true" />
          <span>{task.title}</span>
          <span class="reqm-has">
            {said.length > 0 && (
              <span title={many(said.length, "comment")}>
                <Icon name="messages" />
                {said.length}
              </span>
            )}
            <Due task={task} today={today} />
          </span>
        </summary>
        <div class="task-inside">
          {task.detail && <div class="rich">{raw(renderMarkdown(task.detail, { breaks: true }))}</div>}
          <CommentList user={frame.user} messages={said} />
          <form method="post" action={`/portal/projects/${frame.project.id}/todo/${task.id}`} enctype="multipart/form-data" class="write">
            <ErrorAlert error={error} />
            <label>
              <span class="sr-only">Your reply</span>
              <textarea name="body" rows={2} maxlength={10000} placeholder="Reply or attach what we asked for" />
            </label>
            <div class="write-go">
              <AttachField />
              <span class="task-go">
                <button class="btn btn-ghost btn-small" type="submit" name="done" value="">
                  Send
                </button>
                <button class="btn btn-small" type="submit" name="done" value="1">
                  Mark as done
                </button>
              </span>
            </div>
          </form>
        </div>
      </details>
    </li>
  );
}

progressRoutes.get("/:id/todo", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user, org } = frame;
  const db = c.env.DB;
  await readTopics(c, frame, ["task:*"]);
  const billing = seesBilling(user);
  const [tasks, messages, requests, money] = await Promise.all([
    listTasks(db, project.id),
    projectMessages(db, project.id, ["task:*"]),
    listClientRequests(db, user.client_id),
    billing ? clientOverview(db, user.client_id) : undefined,
  ]);
  const today = todayIso();
  const open = tasks.filter((t) => !t.done_at);
  const done = tasks.filter((t) => t.done_at);
  // Everything else that's waiting in this project. The to-dos are already on the page.
  const others = todoList({ org, today, waiting: frame.waiting ? [frame.waiting] : [], tasks: [], requests, money, inside: project.id }).filter((t) => t.icon !== "messages");
  const errOn = c.req.query("on") ?? "";
  const on = (t: ProjectTask) => messages.filter((m) => m.topic === `task:${t.id}`);
  return c.html(
    <Page c={c} title="To do" frame={frame} tab="/todo">
      {tasks.length || others.length ? (
        <>
          <section class="app-card app-flush">
            <div class="card-head">
              <h2>What we need from you</h2>
              {done.length > 0 && (
                <span class="card-note">
                  {done.length} of {tasks.length} done
                </span>
              )}
            </div>
            {open.length ? (
              <ol class="ask-list">
                {open.map((t, i) => (
                  <OpenTask frame={frame} task={t} today={today} said={on(t)} open={errOn ? errOn === `task:${t.id}` : i === 0} error={errOn === `task:${t.id}` ? writeError(c) : undefined} />
                ))}
              </ol>
            ) : (
              <p class="card-none">{done.length ? "Nothing right now. Thank you." : "Nothing right now."}</p>
            )}
          </section>
          {others.length > 0 && (
            <section class="app-card app-flush">
              <h2>To review</h2>
              <TodoRows todos={others} />
            </section>
          )}
          {done.length > 0 && (
            <section class="app-card app-flush">
              <h2>Done</h2>
              <ul class="ask-list">
                {done.map((t) => (
                  <li>
                    <details class="ask task task-done" id={`task-${t.id}`} open={errOn === `task:${t.id}`}>
                      <summary>
                        <i class="task-box" aria-hidden="true">
                          <Icon name="check" />
                        </i>
                        <span>{t.title}</span>
                        <span class="card-note">
                          {t.done_by}, {shortDate(t.done_at)}
                        </span>
                      </summary>
                      <div class="task-inside">
                        {t.detail && <div class="rich">{raw(renderMarkdown(t.detail, { breaks: true }))}</div>}
                        <CommentList user={user} messages={on(t)} />
                        <form method="post" action={`/portal/projects/${project.id}/todo/${t.id}/reopen`}>
                          <button class="linklike" type="submit">
                            Not done yet
                          </button>
                        </form>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <section class="app-card app-empty">
          <h2>Nothing to do</h2>
          <p>When we need a logo, a login or a decision from you, it'll be listed here with a date.</p>
        </section>
      )}
    </Page>,
  );
});

progressRoutes.post("/:id/todo/:taskId", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const db = c.env.DB;
  const task = await getTask(db, project.id, c.req.param("taskId"));
  if (!task) return c.notFound();
  const topic = `task:${task.id}`;
  const page = `/portal/projects/${project.id}/todo`;
  const w = await readWriting(c, project.id, { empty: true });
  const done = w.form.done === "1";
  const error = "error" in w ? w.error : !done && !w.body && !w.uploads.length ? "empty" : null;
  if (error || "error" in w) return c.redirect(withQuery(`${page}#task-${task.id}`, { err: error ?? "empty", on: topic }), 303);
  const finished = done && (await setTaskDone(db, task, user.name));
  if (finished || w.body || w.uploads.length) {
    const body = w.body || (finished ? "Marked as done." : "");
    await sendProjectMessage(db, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: task.title, topic, body, uploads: w.uploads });
    tellOwner(c, frame, `${finished ? "Done" : "Reply"}: ${task.title}`, body, w.uploads.length, "updates");
  }
  return c.redirect(done ? `${page}?ok=done` : withQuery(`${page}#task-${task.id}`, { ok: "comment" }), 303);
});

progressRoutes.post("/:id/todo/:taskId/reopen", async (c) => {
  const frame = await loadFrame(c);
  const task = frame && (await getTask(c.env.DB, frame.project.id, c.req.param("taskId")));
  if (!frame || !task) return c.notFound();
  await setTaskDone(c.env.DB, task, null);
  return c.redirect(`/portal/projects/${frame.project.id}/todo?ok=undone#task-${task.id}`, 303);
});

/* ---------------- Files ---------------- */

const SHOWN: [key: string, label: string][] = [
  ["", "All"],
  ["client", "From you"],
  ["team", "From us"],
];

progressRoutes.get("/:id/files", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project } = frame;
  const all = await projectLibrary(c.env.DB, project);
  const show = SHOWN.find(([k]) => k === c.req.query("show"))?.[0] ?? "";
  const files = show ? all.filter((f) => f.side === show) : all;
  const base = `/portal/projects/${project.id}/files`;
  return c.html(
    <Page c={c} title="Files" frame={frame} tab="/files">
      <div class="app-grid">
        <section class="app-card app-flush">
          {all.length > 0 && (
            <nav class="tabs" aria-label="Show">
              {SHOWN.map(([k, label]) => (
                <a href={k ? `${base}?show=${k}` : base} aria-current={show === k ? "page" : undefined}>
                  {label} <span>{k ? all.filter((f) => f.side === k).length : all.length}</span>
                </a>
              ))}
            </nav>
          )}
          {files.length ? (
            <ul class="file-rows">
              {files.map((f) => (
                <li>
                  <a class="file-open" href={`/portal/files/${f.id}`} {...opensInTab(f)}>
                    {isImage(f) ? <img src={`/portal/files/${f.id}`} alt="" loading="lazy" /> : <b>{fileKind(f)}</b>}
                    <strong>{f.name}</strong>
                  </a>
                  <span class="file-from">{f.on.kind !== "project" && <a href={libraryHref(f)}>{f.from}</a>}</span>
                  <span class="file-by">
                    {f.by}, {shortDate(f.created_at)}
                  </span>
                  <span class="file-size">
                    {fileSize(f.size)}
                    {f.on.kind === "project" && f.side === "client" && (
                      <form method="post" action={`${base}/${f.id}/delete`} data-confirm={`Remove ${f.name}? This can't be undone.`}>
                        <button class="linklike danger" type="submit">
                          Remove
                        </button>
                      </form>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p class="card-none">{all.length ? "Nothing here." : "Every file on this project will be listed here, whoever added it and wherever it was shared."}</p>
          )}
        </section>
        <aside class="app-side">
          <section class="app-card">
            <h2>Add files</h2>
            <ErrorAlert error={WRITE_ERRORS[c.req.query("err") ?? ""]} />
            <form method="post" action={base} enctype="multipart/form-data" class="stack drop-form">
              <div class="drop">
                <Icon name="upload" />
                <AttachField label="Choose files" />
                <p>or drop them here</p>
              </div>
              <button class="btn btn-block" type="submit">
                Add to the project
              </button>
            </form>
            <p class="hint">Logos, photos, price lists, spreadsheets you use now. Up to 8 MB each.</p>
          </section>
        </aside>
      </div>
    </Page>,
  );
});

progressRoutes.post("/:id/files", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const page = `/portal/projects/${project.id}/files`;
  const uploads = await readUploads((await c.req.parseBody({ all: true })).files, { documents: true });
  if (!Array.isArray(uploads)) return c.redirect(`${page}?err=${uploads.code}`, 303);
  if (!uploads.length) return c.redirect(`${page}?err=nofile`, 303);
  if (!(await clientRoom(c.env.DB, project.id, uploads))) return c.redirect(`${page}?err=full`, 303);
  await saveFiles(c.env.DB, project.id, { author: "client", name: user.name }, uploads);
  const names = new Intl.ListFormat("en-US").format(uploads.map((f) => f.name));
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: "Files", topic: "files", body: `Added ${names}` });
  tellOwner(c, frame, "Files added", names, 0, "files");
  return c.redirect(`${page}?ok=files`, 303);
});

progressRoutes.post("/:id/files/:fileId/delete", async (c) => {
  const frame = await loadFrame(c);
  if (!frame || !(await deleteOwnFile(c.env.DB, frame.project.id, c.req.param("fileId"), "client"))) return c.notFound();
  return c.redirect(`/portal/projects/${frame.project.id}/files?ok=removed`, 303);
});
