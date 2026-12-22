import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../../env";
import { listClientUsers } from "../../lib/accounts";
import { emailConfigured } from "../../lib/email";
import {
  BUILD_STATUSES,
  HEALTH,
  type ProjectTask,
  type ProjectUpdate,
  type TeamTask,
  UPDATE_EVERY_DAYS,
  buildProgress,
  deleteTask,
  deleteTeamTask,
  deleteUpdate,
  getTask,
  getUpdate,
  isBuildStatus,
  isHealth,
  postUpdate,
  saveTask,
  saveTeamTask,
  saveUpdate,
  setBuildStatus,
  setTaskDone,
  setTeamTaskDone,
} from "../../lib/progress";
import { parseStoredRequirements } from "../../lib/requirements";
import { getProject, logActivity } from "../../lib/services";
import type { Activity, ProjectWithClient } from "../../lib/types";
import { formatDate, lines, linkify, todayIso } from "../../lib/util";
import {
  type LibraryFile,
  type ProjectMessage,
  deleteFile,
  deleteOwnFile,
  findTopic,
  getItem,
  isImage,
  markTeamSeen,
  projectMessages,
  readUpTo,
  readUploads,
  saveFiles,
  setPinDone,
} from "../../lib/workspace";
import { AdminLayout, Badge, Empty, back } from "../../views/admin-layout";
import { AttachField, Attachments, fileKind, fileSize, opensInTab } from "../../views/files";
import { Screens, numberPins } from "../../views/screens";
import { type Audience, NotifyField, Thread, WriteForm, emailClient, told, topicPage } from "./workspace";

/** How a project is going, from the team's side: updates to the client, what we need from them, what's built, files, and feedback on screens. */
export const progressAdminRoutes = new Hono<AppEnv>();

const text = (form: Record<string, unknown>, key: string, max: number) => (typeof form[key] === "string" ? (form[key] as string).trim().slice(0, max) : "");

/** Marks what clients said on these topics as read. */
export async function readByTeam(db: D1Database, p: ProjectWithClient, topics: string[]) {
  const upTo = await readUpTo(db, p.id, "client", p.team_seen_message, topics);
  if (upTo > p.team_seen_message) await markTeamSeen(db, p.id, upTo);
}

/* ---------------- Updates and to-dos ---------------- */

const HEALTH_BADGE = { on_track: "active", at_risk: "sent", delayed: "open" } as const;

function UpdateFields({ update: u }: { update?: ProjectUpdate }) {
  return (
    <>
      <label>
        In one line
        <input name="summary" maxlength={200} required value={u?.summary ?? ""} placeholder="The booking screens are done and testing starts Monday" />
      </label>
      <label>
        How it's going
        <select name="health">
          {Object.entries(HEALTH).map(([k, label]) => (
            <option value={k} selected={k === (u?.health ?? "on_track")}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div class="row">
        <label>
          Done <span class="opt">one per line</span>
          <textarea name="done" rows={4} maxlength={4000}>
            {u?.done ?? ""}
          </textarea>
        </label>
        <label>
          Next <span class="opt">one per line</span>
          <textarea name="next" rows={4} maxlength={4000}>
            {u?.next ?? ""}
          </textarea>
        </label>
      </div>
      <label>
        More detail <span class="opt">optional</span>
        <textarea name="body" rows={3} maxlength={20000}>
          {u?.body ?? ""}
        </textarea>
      </label>
      {u && u.files.length > 0 && <KeptFiles files={u.files} />}
      <AttachField />
    </>
  );
}

function KeptFiles({ files }: { files: ProjectUpdate["files"] }) {
  return (
    <ul class="kept">
      {files.map((x) => (
        <li>
          <Attachments files={[x]} base="/admin/files" />
          <label class="check">
            <input type="checkbox" name="remove" value={x.id} /> Remove
          </label>
        </li>
      ))}
    </ul>
  );
}

function UpdateCard({ p, update: u, messages, audience }: { p: ProjectWithClient; update: ProjectUpdate; messages: ProjectMessage[]; audience: Audience }) {
  const action = `/admin/projects/${p.id}/updates/${u.id}`;
  const facts = [lines(u.done ?? "").length && `${lines(u.done ?? "").length} done`, lines(u.next ?? "").length && `${lines(u.next ?? "").length} next`, u.files.length && `${u.files.length} file${u.files.length === 1 ? "" : "s"}`];
  return (
    <li class="item" id={`update-${u.id}`}>
      <div class="item-head">
        <div class="item-main">
          <strong>{u.summary}</strong>
          <span class="muted small">{[u.posted_at ? `Posted ${formatDate(u.posted_at)}` : "Not posted yet", ...facts].filter(Boolean).join(" · ")}</span>
        </div>
        <div class="item-state">{u.posted_at ? <Badge status={HEALTH_BADGE[u.health]} label={HEALTH[u.health]} /> : <Badge status="draft" label="Draft" />}</div>
      </div>
      {messages.length > 0 && <Thread p={p} messages={messages} seen={p.team_seen_message} />}
      <details class="item-edit" open={!u.posted_at}>
        <summary>Edit</summary>
        <form method="post" action={action} enctype="multipart/form-data" class="stack" data-busy="Saving…">
          <UpdateFields update={u} />
          {!u.posted_at && <NotifyField {...audience} />}
          <div class="inline-actions">
            {!u.posted_at && (
              <button class="btn" type="submit" name="post" value="1">
                Post to the client
              </button>
            )}
            <button class="btn btn-ghost" type="submit" name="post" value="">
              Save
            </button>
          </div>
        </form>
      </details>
      <div class="item-actions">
        {u.posted_at && <a href={`/admin/projects/${p.id}?tab=messages&topic=update:${u.id}#write`}>Comment</a>}
        <form method="post" action={`${action}/delete`} data-confirm="Delete this update? The client won't see it any more.">
          <button class="linklike danger" type="submit">
            Delete
          </button>
        </form>
      </div>
    </li>
  );
}

function TaskFields({ task: t, ours = false }: { task?: Pick<ProjectTask, "title" | "due_on" | "detail">; ours?: boolean }) {
  return (
    <>
      <label>
        {ours ? "What needs doing" : "What you need"}
        <input name="title" maxlength={150} required value={t?.title ?? ""} placeholder={ours ? "Send the proposal" : "Send us your logo"} />
      </label>
      <label>
        {ours ? "By" : "Needed by"} <span class="opt">optional</span>
        <input type="date" name="due_on" value={t?.due_on ?? ""} />
      </label>
      <label>
        Details <span class="opt">optional</span>
        <textarea name="detail" rows={3} maxlength={5000} placeholder={ours ? "" : "Where to find it, or what it's for"}>
          {t?.detail ?? ""}
        </textarea>
      </label>
    </>
  );
}

function TaskCard({ p, task: t, messages, today }: { p: ProjectWithClient; task: ProjectTask; messages: ProjectMessage[]; today: string }) {
  const action = `/admin/projects/${p.id}/tasks/${t.id}`;
  const late = !t.done_at && t.due_on && t.due_on < today;
  return (
    <li class="item" id={`task-${t.id}`}>
      <div class="item-head">
        <div class="item-main">
          <strong>{t.title}</strong>
          <span class="muted small">
            {t.done_at ? `${t.done_by} finished it ${formatDate(t.done_at)}` : t.due_on ? `Needed by ${formatDate(t.due_on)}` : `Asked ${formatDate(t.created_at)}`}
          </span>
        </div>
        <div class="item-state">{t.done_at ? <Badge status="paid" label="Done" /> : late ? <Badge status="open" label="Late" /> : <Badge status="sent" label="Waiting on client" />}</div>
      </div>
      {messages.length > 0 && <Thread p={p} messages={messages} seen={p.team_seen_message} />}
      <details class="item-edit">
        <summary>Edit</summary>
        <form method="post" action={action} class="stack">
          <TaskFields task={t} />
          <div>
            <button class="btn" type="submit">
              Save
            </button>
          </div>
        </form>
      </details>
      <div class="item-actions">
        <a href={`/admin/projects/${p.id}?tab=messages&topic=task:${t.id}#write`}>Comment</a>
        <form method="post" action={`${action}/done`}>
          <input type="hidden" name="done" value={t.done_at ? "" : "1"} />
          <button class="linklike" type="submit">
            {t.done_at ? "Ask again" : "Mark as done"}
          </button>
        </form>
        <form method="post" action={`${action}/delete`} data-confirm={`Delete "${t.title}"?`}>
          <button class="linklike danger" type="submit">
            Delete
          </button>
        </form>
      </div>
    </li>
  );
}

/** Something the team said it would do. Only the team sees it. */
export function TeamTaskRow({ task: t, today, project, from = "" }: { task: TeamTask; today: string; project?: string; from?: "dashboard" | "" }) {
  const action = `/admin/projects/${t.project_id}/team-tasks/${t.id}`;
  const late = !t.done_at && t.due_on && t.due_on < today;
  return (
    <li class={`item ours${t.done_at ? " is-done" : ""}`} id={`ours-${t.id}`}>
      <form method="post" action={`${action}/done`}>
        <input type="hidden" name="done" value={t.done_at ? "" : "1"} />
        <input type="hidden" name="from" value={from} />
        <button class="tick" type="submit" aria-label={t.done_at ? `Put back: ${t.title}` : `Done: ${t.title}`} title={t.done_at ? "Put it back" : "Mark as done"} />
      </form>
      <div class="item-main">
        <strong>{t.title}</strong>
        {t.detail && <span class="small">{t.detail}</span>}
        {project && (
          <a class="small" href={`/admin/projects/${t.project_id}?tab=updates#ours`}>
            {project}
          </a>
        )}
        {!project && (
          <details class="item-edit">
            <summary>Edit</summary>
            <form method="post" action={action} class="stack">
              <TaskFields task={t} ours />
              <div class="inline-actions">
                <button class="btn" type="submit">
                  Save
                </button>
                <button class="linklike danger" type="submit" formaction={`${action}/delete`} formnovalidate>
                  Delete
                </button>
              </div>
            </form>
          </details>
        )}
      </div>
      <div class="item-state">
        {late ? <Badge status="open" label={`Late, ${formatDate(t.due_on)}`} /> : <span class="muted small">{t.done_at ? `Done ${formatDate(t.done_at)}` : t.due_on ? `By ${formatDate(t.due_on)}` : ""}</span>}
      </div>
    </li>
  );
}

export function UpdatesTab({
  p,
  updates,
  tasks,
  ours,
  messages,
  activity,
  audience,
}: {
  p: ProjectWithClient;
  updates: ProjectUpdate[];
  tasks: ProjectTask[];
  ours: TeamTask[];
  messages: ProjectMessage[];
  activity: Activity[];
  audience: Audience;
}) {
  const last = updates.find((u) => u.posted_at)?.posted_at ?? null;
  // What's happened since the last one, to write the next one from.
  const since = activity.filter((a) => a.kind !== "update" && a.kind !== "message" && (!last || a.created_at > last)).slice(0, 12);
  const today = todayIso();
  const on = (topic: string) => messages.filter((m) => m.topic === topic);
  return (
    <div class="stack">
      <div class="grid-wide-left">
        <section class="card">
          <h2>Updates</h2>
          {updates.length ? (
            <ul class="items">
              {updates.map((u) => (
                <UpdateCard p={p} update={u} messages={on(`update:${u.id}`)} audience={audience} />
              ))}
            </ul>
          ) : (
            <Empty>Nothing posted yet. The site promises clients an update every {UPDATE_EVERY_DAYS === 7 ? "week" : `${UPDATE_EVERY_DAYS} days`} while work is under way.</Empty>
          )}
        </section>
        <form method="post" action={`/admin/projects/${p.id}/updates`} enctype="multipart/form-data" class="card stack" id="add-update" data-busy="Saving…">
          <h2>Write an update</h2>
          {since.length > 0 && (
            <details class="since">
              <summary>{last ? `Since ${formatDate(last)}` : "What's happened so far"}</summary>
              <ul>
                {since.map((a) => (
                  <li>{a.message}</li>
                ))}
              </ul>
            </details>
          )}
          <UpdateFields />
          <NotifyField {...audience} />
          <div class="inline-actions">
            <button class="btn" type="submit" name="post" value="1">
              Post to the client
            </button>
            <button class="btn btn-ghost" type="submit" name="post" value="">
              Save as draft
            </button>
          </div>
        </form>
      </div>
      <div class="grid-wide-left">
        <section class="card" id="tasks">
          <h2>What we need from the client</h2>
          {tasks.length ? (
            <ul class="items">
              {tasks.map((t) => (
                <TaskCard p={p} task={t} messages={on(`task:${t.id}`)} today={today} />
              ))}
            </ul>
          ) : (
            <Empty>Ask for logos, logins, content or decisions here. Each one goes on the client's to-do list.</Empty>
          )}
        </section>
        <form method="post" action={`/admin/projects/${p.id}/tasks`} class="card stack">
          <h2>Ask for something</h2>
          <TaskFields />
          <NotifyField {...audience} />
          <div>
            <button class="btn" type="submit">
              Add to their list
            </button>
          </div>
        </form>
      </div>
      <div class="grid-wide-left">
        <section class="card" id="ours">
          <h2>Our next steps</h2>
          {ours.length ? (
            <ul class="items">
              {ours.map((t) => (
                <TeamTaskRow task={t} today={today} />
              ))}
            </ul>
          ) : (
            <Empty>What we've said we'll do. The client doesn't see this list.</Empty>
          )}
        </section>
        <form method="post" action={`/admin/projects/${p.id}/team-tasks`} class="card stack">
          <h2>Add a next step</h2>
          <TaskFields ours />
          <div>
            <button class="btn" type="submit">
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const updatesUrl = (id: string) => `/admin/projects/${id}?tab=updates`;

/** Saves an update, new (null) or changed, and posts it if that's the button they pressed. */
async function writeUpdate(c: Context<AppEnv>, updateId: string | null) {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id") ?? "");
  const was = p && updateId ? await getUpdate(db, p.id, updateId) : null;
  if (!p || (updateId && !was)) return c.notFound();
  const url = was ? `${updatesUrl(p.id)}#update-${was.id}` : updatesUrl(p.id);
  const form = await c.req.parseBody({ all: true });
  const summary = text(form, "summary", 200);
  if (!summary) return back(c, url, undefined, "Add a line that sums it up.");
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, url, undefined, uploads.text);
  const removed = new Set([form.remove ?? []].flat());
  for (const f of was?.files ?? []) if (removed.has(f.id)) await deleteFile(db, p.id, f.id);
  const id = await saveUpdate(db, p.id, was?.id ?? null, {
    health: isHealth(form.health) ? form.health : "on_track",
    summary,
    done: text(form, "done", 4000) || null,
    next: text(form, "next", 4000) || null,
    body: text(form, "body", 20000) || null,
    uploads,
  });
  if (form.post !== "1" || was?.posted_at) return back(c, `${updatesUrl(p.id)}#update-${id}`, was?.posted_at ? "Saved. The client sees the change." : "Saved as a draft. The client can't see it yet.");
  await postUpdate(db, p.id, id);
  const n = form.notify ? await emailClient(c, p, `Update on ${p.name}`, summary, `/portal/projects/${p.id}/updates`) : 0;
  return back(c, updatesUrl(p.id), `Update posted.${told(n)}`);
}

progressAdminRoutes.post("/:id/updates", (c) => writeUpdate(c, null));
progressAdminRoutes.post("/:id/updates/:updateId", (c) => writeUpdate(c, c.req.param("updateId")));
progressAdminRoutes.post("/:id/updates/:updateId/delete", async (c) => {
  await deleteUpdate(c.env.DB, c.req.param("id"), c.req.param("updateId"));
  return back(c, updatesUrl(c.req.param("id")), "Update deleted.");
});

/** The day in a date field, or null. */
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

const readTask = (form: Record<string, unknown>) => ({ title: text(form, "title", 150), detail: text(form, "detail", 5000) || null, due_on: day(form.due_on) });

progressAdminRoutes.post("/:id/tasks", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const form = await c.req.parseBody();
  const input = readTask(form);
  const url = `${updatesUrl(p.id)}#tasks`;
  if (!input.title) return back(c, url, undefined, "Say what you need.");
  await saveTask(c.env.DB, p.id, null, input);
  const n = form.notify ? await emailClient(c, p, `${p.name}: we need something from you`, [input.title, input.detail, input.due_on && `By ${formatDate(input.due_on)}.`].filter(Boolean).join("\n\n"), `/portal/projects/${p.id}/todo`) : 0;
  return back(c, url, `On the client's to-do list.${told(n)}`);
});

progressAdminRoutes.post("/:id/tasks/:taskId", async (c) => {
  const [id, taskId] = [c.req.param("id"), c.req.param("taskId")];
  if (!(await getTask(c.env.DB, id, taskId))) return c.notFound();
  const input = readTask(await c.req.parseBody());
  const url = `${updatesUrl(id)}#task-${taskId}`;
  if (!input.title) return back(c, url, undefined, "Say what you need.");
  await saveTask(c.env.DB, id, taskId, input);
  return back(c, url, "Saved.");
});

progressAdminRoutes.post("/:id/tasks/:taskId/done", async (c) => {
  const [id, taskId] = [c.req.param("id"), c.req.param("taskId")];
  const task = await getTask(c.env.DB, id, taskId);
  if (!task) return c.notFound();
  const done = (await c.req.parseBody()).done === "1";
  await setTaskDone(c.env.DB, task, done ? `${c.get("settings").business_name} team` : null);
  return back(c, `${updatesUrl(id)}#tasks`, done ? "Marked as done." : "Back on the client's to-do list.");
});

progressAdminRoutes.post("/:id/tasks/:taskId/delete", async (c) => {
  await deleteTask(c.env.DB, c.req.param("id"), c.req.param("taskId"));
  return back(c, `${updatesUrl(c.req.param("id"))}#tasks`, "Deleted.");
});

/* What the team said it would do. */

const oursUrl = (id: string) => `${updatesUrl(id)}#ours`;

progressAdminRoutes.post("/:id/team-tasks", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const input = readTask(await c.req.parseBody());
  if (!input.title) return back(c, oursUrl(p.id), undefined, "Say what needs doing.");
  await saveTeamTask(c.env.DB, p.id, null, input);
  return back(c, oursUrl(p.id), "Added to our next steps.");
});

progressAdminRoutes.post("/:id/team-tasks/:taskId", async (c) => {
  const [id, taskId] = [c.req.param("id"), c.req.param("taskId")];
  const input = readTask(await c.req.parseBody());
  if (!input.title) return back(c, oursUrl(id), undefined, "Say what needs doing.");
  if (!(await c.env.DB.prepare("SELECT 1 FROM team_tasks WHERE id = ? AND project_id = ?").bind(taskId, id).first())) return c.notFound();
  await saveTeamTask(c.env.DB, id, taskId, input);
  return back(c, oursUrl(id), "Saved.");
});

progressAdminRoutes.post("/:id/team-tasks/:taskId/done", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.parseBody();
  const done = form.done === "1";
  await setTeamTaskDone(c.env.DB, id, c.req.param("taskId"), done);
  return back(c, form.from === "dashboard" ? "/admin#ours" : oursUrl(id), done ? "Done." : "Back on our list.");
});

progressAdminRoutes.post("/:id/team-tasks/:taskId/delete", async (c) => {
  await deleteTeamTask(c.env.DB, c.req.param("id"), c.req.param("taskId"));
  return back(c, oursUrl(c.req.param("id")), "Deleted.");
});

/* ---------------- What's built ---------------- */

progressAdminRoutes.post("/:id/requirements/progress", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  if (!p) return c.notFound();
  const url = `/admin/projects/${p.id}?tab=requirements#progress`;
  const form = await c.req.parseBody();
  const shared = parseStoredRequirements(p.shared_requirements_json)?.features ?? [];
  const before = await buildProgress(db, p.id);
  const ready: string[] = [];
  let changed = 0;
  for (const f of shared) {
    const status = form[`status-${f.id}`];
    if (!isBuildStatus(status) || status === (before.get(f.id)?.status ?? "planned")) continue;
    await setBuildStatus(db, p.id, f.id, status);
    await logActivity(db, p.id, "requirements", `${f.title}: ${BUILD_STATUSES[status].toLowerCase()}`);
    changed++;
    if (status === "ready") ready.push(f.title);
  }
  if (!changed) return back(c, url, "Nothing changed.");
  const n = ready.length && form.notify ? await emailClient(c, p, `Ready to try: ${ready.join(", ")}`.slice(0, 180), "Open it, use it the way you normally would, then tell us if it works.", `/portal/projects/${p.id}/requirements`) : 0;
  return back(c, url, `Progress saved. The client sees it now.${told(n)}`);
});

/* ---------------- Files ---------------- */

export function FilesTab({ p, files, audience }: { p: ProjectWithClient; files: LibraryFile[]; audience: Audience }) {
  const base = `/admin/projects/${p.id}/files`;
  return (
    <div class="grid-wide-left">
      <section class="card">
        <h2>Files the client can see</h2>
        {files.length ? (
          <ul class="items file-items">
            {files.map((f) => (
              <li class="item">
                <div class="item-head">
                  <a class="item-thumb" href={`/admin/files/${f.id}`} {...opensInTab(f)}>
                    {isImage(f) ? <img src={`/admin/files/${f.id}`} alt="" loading="lazy" /> : <b>{fileKind(f)}</b>}
                  </a>
                  <div class="item-main">
                    <a href={`/admin/files/${f.id}`} {...opensInTab(f)}>
                      {f.name}
                    </a>
                    <span class="muted small">
                      {[f.by, formatDate(f.created_at), f.on.kind !== "project" && f.from, fileSize(f.size)].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  <div class="item-state">
                    {f.side === "client" && <Badge status="sent" label="From client" />}
                    {f.on.kind === "project" && (
                      <form method="post" action={`${base}/${f.id}/delete`} data-confirm={`Delete ${f.name}? The client won't have it any more.`}>
                        <button class="linklike danger" type="submit">
                          Delete
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Anything you or the client shares shows up here: attachments, mockups, and files added on their own.</Empty>
        )}
      </section>
      <form method="post" action={base} enctype="multipart/form-data" class="card stack" data-busy="Sending…">
        <h2>Add files</h2>
        <p class="hint">Contracts, brand files, exports. The client sees them right away.</p>
        <AttachField label="Choose files" />
        <NotifyField {...audience} />
        <div>
          <button class="btn" type="submit">
            Share with client
          </button>
        </div>
      </form>
    </div>
  );
}

progressAdminRoutes.post("/:id/files", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  if (!p) return c.notFound();
  const url = `/admin/projects/${p.id}?tab=files`;
  const form = await c.req.parseBody({ all: true });
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, url, undefined, uploads.text);
  if (!uploads.length) return back(c, url, undefined, "Choose a file first.");
  await saveFiles(db, p.id, { author: "team", name: `${c.get("settings").business_name} team` }, uploads);
  const names = uploads.map((f) => f.name);
  await logActivity(db, p.id, "file", `Shared with the client: ${names.join(", ")}`);
  const n = form.notify ? await emailClient(c, p, `New files for ${p.name}`, names.join("\n"), `/portal/projects/${p.id}/files`) : 0;
  return back(c, url, `${uploads.length === 1 ? "File" : `${uploads.length} files`} shared.${told(n)}`);
});

progressAdminRoutes.post("/:id/files/:fileId/delete", async (c) => {
  const gone = await deleteOwnFile(c.env.DB, c.req.param("id"), c.req.param("fileId"));
  return gone ? back(c, `/admin/projects/${c.req.param("id")}?tab=files`, "File deleted.") : c.notFound();
});

/* ---------------- Feedback on a mockup ---------------- */

progressAdminRoutes.get("/:id/mockup/:itemId", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  const item = p && (await getItem(db, p.id, c.req.param("itemId")));
  if (!p || item?.kind !== "mockup") return c.notFound();
  const key = `item:${item.id}`;
  const [topic, users, messages] = await Promise.all([findTopic(db, p, key), listClientUsers(db, p.client_id), projectMessages(db, p.id, [key])]);
  await readByTeam(db, p, [key]);
  const past = [...new Set(item.earlier.map((f) => f.version))].sort((a, b) => b - a);
  const old = past.find((v) => String(v) === c.req.query("v"));
  const files = old ? item.earlier.filter((f) => f.version === old) : item.files;
  const pins = numberPins(messages, files);
  const page = `/admin/projects/${p.id}/mockup/${item.id}`;
  const numbers = new Map(pins.map((x) => [x.m.id, x.n]));
  return c.html(
    <AdminLayout c={c} title={item.title}>
      <p class="crumb">
        <a href={`/admin/projects/${p.id}?tab=mockups`}>← {p.name}: mockups</a>
      </p>
      <div class="grid-wide-left">
        <section class="card">
          <div class="card-head">
            <h2>Screens</h2>
            {past.length > 0 && (
              <span class="small versions">
                {[item.version, ...past].map((v) =>
                  v === (old ?? item.version) ? <strong>Version {v}</strong> : <a href={v === item.version ? page : `${page}?v=${v}`}>Version {v}</a>,
                )}
              </span>
            )}
          </div>
          {files.length ? (
            <div class="screens">
              <Screens title={item.title} files={files} pins={pins} base="/admin/files" topic={key} action={topic && !old ? `/admin/projects/${p.id}/messages` : undefined} />
            </div>
          ) : (
            <Empty>This one is a design link with no screens to comment on.</Empty>
          )}
        </section>
        <div class="stack">
          <section class="card" id="comments">
            <h2>Comments</h2>
            {messages.length ? (
              <ol class="thread">
                {messages.map((m) => (
                  <li class={`thread-msg from-${m.author}`} id={`m${m.id}`}>
                    <div class="thread-meta">
                      {numbers.has(m.id) && (
                        <a class={m.pin_done_at ? "pin-no pin-done" : "pin-no"} href={`#pin-${numbers.get(m.id)}`}>
                          {numbers.get(m.id)}
                        </a>
                      )}
                      <strong>{m.author_name}</strong>
                      <span class="muted small">{formatDate(m.created_at)}</span>
                    </div>
                    {m.body && <p class="thread-body">{raw(linkify(m.body))}</p>}
                    <Attachments files={m.files} base="/admin/files" />
                    {m.pin_file_id && m.author === "client" && (
                      <form method="post" action={`${page}/pins/${m.id}`} class="thread-reply">
                        <input type="hidden" name="done" value={m.pin_done_at ? "" : "1"} />
                        <button class="linklike" type="submit">
                          {m.pin_done_at ? "Undo" : "Mark as changed"}
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <Empty>{topic ? "Nothing yet." : "Share the mockup and the client can comment on it."}</Empty>
            )}
          </section>
          {topic && <WriteForm p={p} topic={topic} audience={{ users, clientId: p.client_id, canEmail: emailConfigured(c.env) }} title="Add a comment" button="Send comment" />}
        </div>
      </div>
    </AdminLayout>,
  );
});

progressAdminRoutes.post("/:id/mockup/:itemId/pins/:messageId", async (c) => {
  const [id, itemId, messageId] = [c.req.param("id"), c.req.param("itemId"), Number(c.req.param("messageId"))];
  const done = (await c.req.parseBody()).done === "1";
  if (!Number.isSafeInteger(messageId)) return c.notFound();
  await setPinDone(c.env.DB, id, messageId, done);
  return back(c, `/admin/projects/${id}/mockup/${itemId}#m${messageId}`, done ? "Marked as changed. The client sees that on the comment." : "Open again.");
});
