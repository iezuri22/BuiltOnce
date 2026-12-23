import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../../env";
import { type ClientUser, absoluteUrl, listClientUsers } from "../../lib/accounts";
import { emailConfigured, sendEmail } from "../../lib/email";
import { BUILD_STATUSES, type Progress, type BuildStatus } from "../../lib/progress";
import { getProject, logActivity, touchProject } from "../../lib/services";
import { type Feature, PRIORITIES, type Priority, type Requirements, emptyRequirements, newFeature, parseStoredRequirements, withIds } from "../../lib/requirements";
import type { ProjectWithClient } from "../../lib/types";
import { formatDate, formatMoment, lines, linkify } from "../../lib/util";
import {
  type ItemKind,
  type ItemInput,
  LINK_STATUSES,
  MAX_FILES,
  MOCKUP_STATUSES,
  type ProjectItem,
  type ProjectMessage,
  type StoredFile,
  type Topic,
  type TopicCount,
  addItem,
  deleteFile,
  deleteItem,
  findTopic,
  getItem,
  isImage,
  markTeamSeen,
  moveItemUp,
  projectFiles,
  projectMessages,
  readPin,
  readUpTo,
  readUploads,
  saveFiles,
  saveRequirements,
  sendProjectMessage,
  shareItem,
  shareNote,
  shareRequirements,
  shortUrl,
  updateItem,
  videoEmbed,
  webUrl,
} from "../../lib/workspace";
import { AdminLayout, Badge, Empty, Panel, back, Section, type Tone } from "../../views/admin-layout";
import { Icon } from "../../views/portal-ui";
import { AttachField, Attachments } from "../../views/files";

/**
 * What the team shares with a client inside a project: messages, mockups, links to the product, tutorials, and which
 * notes and requirements they can read. Mounted on /admin/projects, behind the admin sign-in.
 */
export const workspaceAdminRoutes = new Hono<AppEnv>();

export interface Audience {
  /** People at the client who can sign in. */
  users: ClientUser[];
  clientId: string;
  /** Email is set up. */
  canEmail: boolean;
}

/** "Email Maria and Devon", or what's in the way. */
export function NotifyField({ users, clientId, canEmail }: Audience) {
  if (!users.length)
    return (
      <p class="hint">
        No one at the client can sign in yet. <a href={`/admin/clients/${clientId}#portal`}>Invite them</a> so they can see this.
      </p>
    );
  const names = new Intl.ListFormat("en-US").format(users.map((u) => u.name.split(/\s+/)[0]!));
  return canEmail ? (
    <label class="check">
      <input type="checkbox" name="notify" value="1" checked /> Email {names}
    </label>
  ) : (
    <p class="hint">{names} will see this in the portal. Email isn't connected yet.</p>
  );
}

/** Emails everyone at the client who can sign in. How many went out. */
export async function emailClient(c: Context<AppEnv>, p: ProjectWithClient, subject: string, text: string, path: string): Promise<number> {
  if (!emailConfigured(c.env)) return 0;
  const users = await listClientUsers(c.env.DB, p.client_id);
  const sent = await Promise.all(users.map((u) => sendEmail(c.env, u.email, subject, `${text}\n\n—\nOpen it in your portal:\n${absoluteUrl(c, path)}`)));
  return sent.filter(Boolean).length;
}

export const told = (n: number) => (n ? ` ${n === 1 ? "One person" : `${n} people`} emailed.` : "");

/* ---------------- Messages ---------------- */

/** Where in admin to find what a message is about. */
export function topicPage(projectId: string, topic: string): string {
  const base = `/admin/projects/${projectId}`;
  const [kind, id = ""] = topic.split(/:(.*)/s);
  if (kind === "req") return `${base}/requirement/${id}`;
  if (kind === "note") return `${base}?tab=requirements#note-${id}`;
  if (kind === "item") return `${base}/mockup/${id}`;
  if (kind === "update" || kind === "task") return `${base}?tab=${kind}s#${kind}-${id}`;
  if (kind === "files") return `${base}?tab=files`;
  return `${base}?tab=requirements`;
}

/** Messages in order. In the whole conversation, each says what it's about and can be answered there. */
export function Thread({ p, messages, seen, whole = false }: { p: ProjectWithClient; messages: ProjectMessage[]; seen: number; whole?: boolean }) {
  return (
    <ol class="thread">
      {messages.map((m) => (
        <li class={`thread-msg from-${m.author}`}>
          <div class="thread-meta">
            <strong>{m.author_name}</strong>
            <span class="muted small">
              {m.author === "team" ? "Team" : "Client"} · {formatMoment(m.created_at)}
            </span>
            {m.author === "client" && m.id > seen && <Badge status="open" label="New" />}
          </div>
          {whole && m.about && <p class="thread-about">{m.topic ? <a href={topicPage(p.id, m.topic)}>{m.about}</a> : m.about}</p>}
          {m.body && <p class="thread-body">{raw(linkify(m.body))}</p>}
          <Attachments files={m.files} base="/admin/files" />
          {whole && m.topic && m.topic !== "question" && m.author === "client" && (
            <p class="thread-reply">
              <a href={`/admin/projects/${p.id}?tab=messages&topic=${encodeURIComponent(m.topic)}#write`}>Reply about this</a>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Writes to the client: in the conversation, or on the thing it's about. */
export function WriteForm({ p, topic, audience, title, button }: { p: ProjectWithClient; topic?: Topic | null; audience: Audience; title: string; button: string }) {
  return (
    <form method="post" action={`/admin/projects/${p.id}/messages`} enctype="multipart/form-data" class="card stack" id="write" data-busy="Sending…">
      <h2>{title}</h2>
      {topic && <input type="hidden" name="topic" value={topic.key} />}
      <label>
        {topic ? "Comment" : "Message"}
        <textarea name="body" rows={topic ? 4 : 7} maxlength={10000} required />
      </label>
      <AttachField />
      <NotifyField {...audience} />
      <div class="inline-actions">
        <button class="btn" type="submit">
          {button}
        </button>
      </div>
    </form>
  );
}

export function MessagesTab({ p, messages, seen, audience, topic }: { p: ProjectWithClient; messages: ProjectMessage[]; seen: number; audience: Audience; topic: Topic | null }) {
  return (
    <div class="grid-wide-left">
      <section class="card">
        <h2>Conversation</h2>
        {messages.length ? <Thread p={p} messages={messages} seen={seen} whole /> : <Empty>No messages yet. Write the first one and the client sees it in their portal.</Empty>}
      </section>
      <WriteForm p={p} topic={topic} audience={audience} title={topic ? `About ${topic.label}` : "Send a message"} button="Send message" />
    </div>
  );
}

workspaceAdminRoutes.post("/:id/messages", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const form = await c.req.parseBody({ all: true });
  const topic = await findTopic(c.env.DB, p, form.topic);
  // A comment on a requirement or a mockup goes back to it. Everything else is in the conversation.
  const item = topic?.key.startsWith("item:") ? await getItem(c.env.DB, p.id, topic.key.slice(5)) : null;
  const url = topic && (topic.key.startsWith("req:") || item?.kind === "mockup") ? topicPage(p.id, topic.key) : `/admin/projects/${p.id}?tab=messages`;
  const body = typeof form.body === "string" ? form.body.trim() : "";
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, url, undefined, uploads.text);
  if (form.topic && !topic) return back(c, url, undefined, "The client can't see that yet. Share it first.");
  if (!body && !uploads.length) return back(c, url, undefined, "Write a message or attach a file first.");
  await sendProjectMessage(c.env.DB, { projectId: p.id, author: "team", authorName: `${c.get("settings").business_name} team`, about: topic?.label, topic: topic?.key, body, uploads, pin: item && readPin(form, item) });
  await logActivity(c.env.DB, p.id, "message", topic ? `Comment sent on ${topic.label}` : "Message sent to the client");
  const words = [body, uploads.length > 0 && `${uploads.length === 1 ? "1 file" : `${uploads.length} files`} attached.`].filter(Boolean).join("\n\n");
  const n = form.notify ? await emailClient(c, p, topic ? `${topic.label}: new comment` : `New message about ${p.name}`, words, `/portal/projects/${p.id}${topic?.path ?? "/messages"}`) : 0;
  return back(c, url, `${topic ? "Comment" : "Message"} sent.${told(n) || " The client sees it in their portal."}`);
});

/* ---------------- One requirement ---------------- */

const LEVELS: Record<Priority, string> = { must: "Must have", should: "Should have", could: "Later" };

const LEVEL_TONES: Record<Priority, Tone> = { must: "navy", should: "blue", could: "grey" };
const BUILD_TONES: Record<BuildStatus, Tone> = { planned: "grey", building: "teal", ready: "violet", done: "green" };

/** The requirements, each with how far along it is and what's been added to it. */
export function RequirementList({ p, req, counts, progress, audience }: { p: ProjectWithClient; req: Requirements | null; counts: Map<string, TopicCount>; progress: Map<string, Progress>; audience: Audience }) {
  // How far along it is only means something to the client on what they can see.
  const shared = new Set(parseStoredRequirements(p.shared_requirements_json)?.features.map((f) => f.id));
  const features = PRIORITIES.flatMap((level) => (req?.features ?? []).filter((f) => f.priority === level));
  const trackable = features.some((f) => shared.has(f.id));
  const finished = features.filter((f) => progress.get(f.id)?.status === "done").length;
  return (
    <Section
      title="Requirements"
      id="reqs"
      count={features.length}
      note={finished > 0 ? `${finished} finished` : undefined}
      actions={
        <a class="btn btn-ghost btn-small" href={`/admin/projects/${p.id}/requirement/new`}>
          <Icon name="plus" />
          Add a requirement
        </a>
      }
    >
      {features.length > 0 ? (
        <div class="sheet reqs">
          <table class="table">
            <thead>
              <tr>
                <th>Requirement</th>
                <th>Priority</th>
                <th>Write-up</th>
                <th>Comments</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {features.map((f) => {
                const at = progress.get(f.id);
                const status = at?.status ?? "planned";
                const count = counts.get(`req:${f.id}`);
                return (
                  <tr class={`t-${BUILD_TONES[status]}`}>
                    <td class="col-main">
                      <a href={`/admin/projects/${p.id}/requirement/${f.id}`}>{f.title}</a>
                      {f.detail && <span class="row-detail">{f.detail}</span>}
                    </td>
                    <td>
                      <span class={`chip t-${LEVEL_TONES[f.priority]}`}>{LEVELS[f.priority]}</span>
                    </td>
                    <td>
                      {f.description || f.done.length ? "Written" : <span class="muted">Not yet</span>}
                      {f.files.length > 0 && (
                        <small>
                          {f.files.length} file{f.files.length === 1 ? "" : "s"}
                        </small>
                      )}
                    </td>
                    <td>
                      {count ? count.n : <span class="muted">None</span>}
                      {count && count.fresh > 0 && (
                        <>
                          {" "}
                          <Badge status="open" label={`${count.fresh} new`} />
                        </>
                      )}
                    </td>
                    <td>
                      {shared.has(f.id) ? (
                        <select name={`status-${f.id}`} form="progress-form" aria-label={`Progress of ${f.title}`}>
                          {Object.entries(BUILD_STATUSES).map(([k, label]) => (
                            <option value={k} selected={k === status}>
                              {label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span class="muted">Not shared yet</span>
                      )}
                      {at?.confirmed_by && <small>{at.confirmed_by} says it works</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {trackable && (
            <form method="post" action={`/admin/projects/${p.id}/requirements/progress`} id="progress-form" class="sheet-foot">
              <NotifyField {...audience} />
              <button class="btn btn-small" type="submit">
                Save progress
              </button>
            </form>
          )}
        </div>
      ) : (
        <Empty>Add one here, or add a meeting and Claude finds them. Each has its own page for details, files and comments.</Empty>
      )}
    </Section>
  );
}

const blank = (): Feature => newFeature("", "", "must");

workspaceAdminRoutes.get("/:id/requirement/:reqId", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  if (!p) return c.notFound();
  const isNew = c.req.param("reqId") === "new";
  const f = isNew ? blank() : parseStoredRequirements(p.requirements_json)?.features.find((x) => x.id === c.req.param("reqId"));
  if (!f) return c.notFound();
  const key = `req:${f.id}`;
  const [topic, users, files, messages] = await Promise.all([
    findTopic(db, p, key),
    listClientUsers(db, p.client_id),
    projectFiles(db, p.id, "requirement"),
    isNew ? [] : projectMessages(db, p.id, [key]),
  ]);
  const seen = p.team_seen_message;
  if (messages.some((m) => m.author === "client" && m.id > seen)) await markTeamSeen(db, p.id, await readUpTo(db, p.id, "client", seen, [key]));
  const audience: Audience = { users, clientId: p.client_id, canEmail: emailConfigured(c.env) };
  const attached = f.files.map((id) => files.find((x) => x.id === id)).filter((x) => x !== undefined);
  const shared = parseStoredRequirements(p.shared_requirements_json)?.features.find((x) => x.id === f.id);
  return c.html(
    <AdminLayout c={c} title={isNew ? "Add a requirement" : f.title} crumbs={[`/admin/projects/${p.id}?tab=requirements`, p.name]}>
      <div class="grid-wide-left">
        <form method="post" action={`/admin/projects/${p.id}/requirement/${isNew ? "new" : f.id}`} enctype="multipart/form-data" class="card stack" data-busy="Saving…">
          <div class="card-head">
            <h2>Write-up</h2>
            {!isNew && (
              <span class="muted small">{!shared ? "The client can't see this yet" : JSON.stringify(shared) === JSON.stringify(f) ? "Shared with the client" : "Changed since you shared it"}</span>
            )}
          </div>
          <div class="row">
            <label>
              Title
              <input name="title" maxlength={80} required value={f.title} placeholder="Crew schedule" />
            </label>
            <label>
              Priority
              <select name="priority">
                {PRIORITIES.map((x) => (
                  <option value={x} selected={x === f.priority}>
                    {LEVELS[x]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            In one line <span class="opt">optional</span>
            <input name="detail" maxlength={300} value={f.detail} placeholder="What it does, for the list" />
          </label>
          <label>
            Details <span class="opt">optional</span>
            <span class="hint">As long as it needs to be. Start a line with # for a heading or - for a bullet, and put **stars** around bold words.</span>
            <textarea name="description" rows={14} maxlength={20000} placeholder="Who uses it, what they see and do, rules and exceptions">
              {f.description}
            </textarea>
          </label>
          <label>
            Finished when <span class="opt">optional</span>
            <span class="hint">One check per line.</span>
            <textarea name="done" rows={4} maxlength={5000}>
              {f.done.join("\n")}
            </textarea>
          </label>
          <div>
            <p class="label">
              Attachments <span class="opt">optional</span>
            </p>
            {attached.length > 0 && (
              <ul class="kept">
                {attached.map((x) => (
                  <li>
                    <Attachments files={[x]} base="/admin/files" />
                    <label class="check">
                      <input type="checkbox" name="remove" value={x.id} /> Remove
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <AttachField />
          </div>
          <div class="inline-actions">
            <button class="btn" type="submit" name="share" value="1">
              Save and share
            </button>
            <button class="btn btn-ghost" type="submit" name="share" value="">
              Save
            </button>
            <span class="muted small">Sharing sends the client the whole brief as it is now.</span>
          </div>
        </form>
        {!isNew && (
          <div class="stack">
            <section class="card" id="comments">
              <h2>Comments</h2>
              {messages.length ? <Thread p={p} messages={messages} seen={seen} /> : <Empty>{topic ? "No comments yet." : "Share the brief and the client can comment here."}</Empty>}
            </section>
            {topic && <WriteForm p={p} topic={topic} audience={audience} title="Add a comment" button="Send comment" />}
            <form method="post" action={`/admin/projects/${p.id}/requirement/${f.id}/delete`} data-confirm={`Delete "${f.title}" with its write-up and files? This can't be undone.`}>
              <button class="linklike danger" type="submit">
                Delete this requirement
              </button>
            </form>
          </div>
        )}
      </div>
    </AdminLayout>,
  );
});

workspaceAdminRoutes.post("/:id/requirement/:reqId", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  if (!p) return c.notFound();
  const reqId = c.req.param("reqId");
  const req = parseStoredRequirements(p.requirements_json) ?? emptyRequirements();
  const was = reqId === "new" ? blank() : req.features.find((f) => f.id === reqId);
  if (!was) return c.notFound();
  const form = await c.req.parseBody({ all: true });
  const text = (key: string, max: number) => (typeof form[key] === "string" ? (form[key] as string).trim().slice(0, max) : "");
  const page = `/admin/projects/${p.id}/requirement/${reqId}`;
  // One line each, without the dash that separates them in the brief's quick list.
  const line = (key: string, max: number) => text(key, max).replace(/\s+/g, " ");
  const title = line("title", 80).replace(/\s+[—–-]{1,2}\s+/g, ": ");
  if (!title) return back(c, page, undefined, "Add a title.");
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, page, undefined, uploads.text);
  const priority = PRIORITIES.find((x) => x === form.priority) ?? "should";
  const removed = new Set([form.remove ?? []].flat());
  const next: Feature = { ...was, title, priority, detail: line("detail", 300), description: text("description", 20000), done: lines(text("done", 5000)), files: was.files.filter((id) => !removed.has(id)) };
  req.features = withIds(reqId === "new" ? [...req.features, next] : req.features.map((f) => (f === was ? next : f)));
  const id = reqId === "new" ? req.features.at(-1)!.id : reqId;
  const added = await saveFiles(db, p.id, { requirement: id }, uploads);
  req.features = req.features.map((f) => (f.id === id ? { ...f, files: [...f.files, ...added] } : f));
  if (!(await saveRequirements(db, p.id, req, "manual"))) return back(c, page, undefined, "The brief is too long to save. Attach some of it as a file instead.");
  const share = form.share === "1";
  if (share) await shareRequirements(db, p.id, true);
  await logActivity(db, p.id, "requirements", `Requirement ${reqId === "new" ? "added" : "updated"}: ${title}`);
  return back(c, `/admin/projects/${p.id}/requirement/${id}`, share ? "Saved. The client sees this version now." : "Saved. The client sees it once you share the brief.");
});

workspaceAdminRoutes.post("/:id/requirement/:reqId/delete", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  const req = p && parseStoredRequirements(p.requirements_json);
  const f = req?.features.find((x) => x.id === c.req.param("reqId"));
  if (!p || !req || !f) return c.notFound();
  await saveRequirements(c.env.DB, p.id, { ...req, features: req.features.filter((x) => x !== f) }, "manual");
  await logActivity(c.env.DB, p.id, "requirements", `Requirement deleted: ${f.title}`);
  return back(c, `/admin/projects/${p.id}?tab=requirements`, `${f.title} deleted.${p.requirements_shared_at ? " Share the brief again so the client's copy matches." : ""}`);
});

/* ---------------- Files on notes ---------------- */

/** A note's files, with a way to add and remove them. */
export function NoteFiles({ p, noteId, files }: { p: ProjectWithClient; noteId: string; files: StoredFile[] }) {
  const action = `/admin/projects/${p.id}/notes/${noteId}/files`;
  return (
    <div class="note-files">
      {files.length > 0 && (
        <ul class="kept">
          {files.map((f) => (
            <li>
              <Attachments files={[f]} base="/admin/files" />
              <form method="post" action={`${action}/${f.id}/delete`} data-confirm={`Remove ${f.name}?`}>
                <button class="linklike danger" type="submit">
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <form method="post" action={action} enctype="multipart/form-data" class="inline-actions" data-busy="Saving…">
        <AttachField label="Choose files" />
        <button class="btn btn-ghost btn-small" type="submit">
          Attach
        </button>
      </form>
    </div>
  );
}

workspaceAdminRoutes.post("/:id/notes/:noteId/files", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  const note = p && (await db.prepare("SELECT id FROM notes WHERE id = ? AND project_id = ?").bind(c.req.param("noteId"), p.id).first<{ id: string }>());
  if (!p || !note) return c.notFound();
  const url = `/admin/projects/${p.id}?tab=requirements#note-${note.id}`;
  const uploads = await readUploads((await c.req.parseBody({ all: true })).files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, url, undefined, uploads.text);
  if (!uploads.length) return back(c, url, undefined, "Choose a file first.");
  await saveFiles(db, p.id, { note: note.id }, uploads);
  return back(c, url, uploads.length === 1 ? "File attached." : `${uploads.length} files attached.`);
});

workspaceAdminRoutes.post("/:id/notes/:noteId/files/:fileId/delete", async (c) => {
  await deleteFile(c.env.DB, c.req.param("id"), c.req.param("fileId"));
  return back(c, `/admin/projects/${c.req.param("id")}?tab=requirements#note-${c.req.param("noteId")}`, "File removed.");
});

/* ---------------- Mockups, links and tutorials ---------------- */

interface KindText {
  tab: string;
  /** Where the client sees it. */
  page: string;
  add: string;
  titleHint: string;
  shared: string;
}

const KINDS: Record<ItemKind, KindText> = {
  mockup: { tab: "mockups", page: "mockups", add: "Add a mockup", titleHint: "Home page", shared: "is ready to review" },
  link: { tab: "product", page: "product", add: "Add a link", titleHint: "Customer website", shared: "is ready to open" },
  tutorial: { tab: "product", page: "product", add: "Add a tutorial", titleHint: "Add a new job", shared: "is ready to watch" },
};

const isKind = (v: unknown): v is ItemKind => typeof v === "string" && Object.hasOwn(KINDS, v);

function ItemFields({ kind, item }: { kind: ItemKind; item?: ProjectItem }) {
  return (
    <>
      <label>
        Title
        <input name="title" maxlength={150} required value={item?.title ?? ""} placeholder={KINDS[kind].titleHint} />
      </label>
      {kind === "link" && (
        <div class="row">
          <label>
            Web address
            <input name="url" required value={item?.url ?? ""} placeholder="app.example.com" />
          </label>
          <label>
            Stage
            <select name="status">
              {Object.entries(LINK_STATUSES).map(([k, label]) => (
                <option value={k} selected={(item?.status ?? "live") === k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {kind !== "link" && (
        <label>
          {kind === "mockup" ? "Images or PDF" : "Screenshots or PDF"} {kind === "tutorial" && <span class="opt">optional</span>}
          <input type="file" name="files" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" data-shrink />
          <span class="hint">
            {item?.files.length ? `Replaces the ${item.files.length === 1 ? "file" : `${item.files.length} files`} there now.` : `Up to ${MAX_FILES} files, 8 MB each.`}
          </span>
        </label>
      )}
      {kind === "mockup" && (
        <label>
          Design link <span class="opt">optional</span>
          <input name="url" value={item?.url ?? ""} placeholder="Figma or another design tool" />
        </label>
      )}
      {kind === "tutorial" && (
        <label>
          Video link <span class="opt">optional</span>
          <input name="url" value={item?.url ?? ""} placeholder="YouTube, Loom or Vimeo" />
        </label>
      )}
      <label>
        {kind === "tutorial" ? "Steps" : "Note"} <span class="opt">optional</span>
        {kind !== "mockup" && <span class="hint">{kind === "tutorial" ? "One step per line." : "How to sign in, or what to try. Send passwords another way."}</span>}
        <textarea name="body" rows={kind === "tutorial" ? 6 : 3} placeholder={kind === "mockup" ? "What to look at" : undefined}>
          {item?.body ?? ""}
        </textarea>
      </label>
    </>
  );
}

function AddItem({ p, kind, audience }: { p: ProjectWithClient; kind: ItemKind; audience: Audience }) {
  return (
    <form method="post" action={`/admin/projects/${p.id}/items`} enctype="multipart/form-data" class="card stack" id={`add-${kind}`} data-busy="Saving…">
      <h2>{KINDS[kind].add}</h2>
      <input type="hidden" name="kind" value={kind} />
      <ItemFields kind={kind} />
      <NotifyField {...audience} />
      <div class="inline-actions">
        <button class="btn" type="submit" name="share" value="1">
          Share with client
        </button>
        <button class="btn btn-ghost" type="submit" name="share" value="">
          Save as draft
        </button>
      </div>
    </form>
  );
}

const MOCKUP_BADGE: Record<string, string> = { review: "sent", approved: "accepted", changes: "open" };

function ItemCard({ p, item, first, audience }: { p: ProjectWithClient; item: ProjectItem; first: boolean; audience: Audience }) {
  const action = `/admin/projects/${p.id}/items/${item.id}`;
  const images = item.files.filter(isImage);
  return (
    <li class="item" id={`item-${item.id}`}>
      <div class="item-head">
        {images[0] ? (
          <a class="item-thumb" href={`/admin/files/${images[0].id}`} target="_blank" rel="noopener">
            <img src={`/admin/files/${images[0].id}`} alt="" loading="lazy" />
          </a>
        ) : null}
        <div class="item-main">
          <strong>{item.title}</strong>
          <span class="muted small">
            {[
              item.files.length > 0 && `${item.files.length} file${item.files.length === 1 ? "" : "s"}`,
              item.kind === "mockup" && item.version > 1 && `version ${item.version}`,
              item.kind === "tutorial" && item.url && (videoEmbed(item.url) ? "video plays on the page" : "video link"),
              item.shared_at ? `shared ${formatDate(item.shared_at)}` : `added ${formatDate(item.created_at)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {item.url && (
            <a class="small" href={item.url} target="_blank" rel="noopener">
              {shortUrl(item.url)}
            </a>
          )}
          {item.answered_at && (
            <span class="small">
              {item.answered_by} {item.status === "approved" ? "approved it" : "asked for changes"} {formatDate(item.answered_at)}.{" "}
              <a href={`/admin/projects/${p.id}/mockup/${item.id}`}>Read what they said</a>
            </span>
          )}
          {item.kind === "mockup" && item.files.some(isImage) && item.shared_at && !item.answered_at && (
            <a class="small" href={`/admin/projects/${p.id}/mockup/${item.id}`}>
              Screens and comments
            </a>
          )}
        </div>
        <div class="item-state">
          {!item.shared_at ? (
            <Badge status="draft" label="Draft" />
          ) : item.kind === "mockup" ? (
            <Badge status={MOCKUP_BADGE[item.status ?? ""] ?? "sent"} label={item.status === "review" ? "Waiting on client" : MOCKUP_STATUSES[item.status as keyof typeof MOCKUP_STATUSES]} />
          ) : (
            <Badge status="active" label={item.kind === "link" ? (LINK_STATUSES[item.status as keyof typeof LINK_STATUSES] ?? "Shared") : "Shared"} />
          )}
        </div>
      </div>
      <div class="item-actions">
        <button type="button" class="linklike" popovertarget={`edit-${item.id}`}>
          {item.kind === "mockup" ? "Edit or add a version" : "Edit"}
        </button>
        <form method="post" action={`${action}/share`}>
          <input type="hidden" name="share" value={item.shared_at ? "" : "1"} />
          {!item.shared_at && audience.canEmail && audience.users.length > 0 && <input type="hidden" name="notify" value="1" />}
          <button class="linklike" type="submit">
            {item.shared_at ? "Stop sharing" : "Share with client"}
          </button>
        </form>
        {!first && item.kind !== "mockup" && (
          <form method="post" action={`${action}/up`}>
            <button class="linklike" type="submit">
              Move up
            </button>
          </form>
        )}
        <form method="post" action={`${action}/delete`} data-confirm={`Delete "${item.title}"? This can't be undone.`}>
          <button class="linklike danger" type="submit">
            Delete
          </button>
        </form>
      </div>
      <Panel id={`edit-${item.id}`} title={item.title} sub={item.kind === "mockup" ? "Edit it, or add a new version" : "Edit"}>
        <form method="post" action={action} enctype="multipart/form-data" class="stack" data-busy="Saving…">
          <ItemFields kind={item.kind} item={item} />
          {item.kind === "mockup" && item.shared_at && <p class="hint">New files or a new link make a new version, and the client is asked to review it again.</p>}
          {item.kind === "mockup" && item.shared_at && <NotifyField {...audience} />}
          <div class="panel-foot">
            <button class="btn" type="submit">
              Save
            </button>
          </div>
        </form>
      </Panel>
    </li>
  );
}

function ItemSection({ p, kind, title, empty, items, audience }: { p: ProjectWithClient; kind: ItemKind; title: string; empty: string; items: ProjectItem[]; audience: Audience }) {
  const mine = items.filter((i) => i.kind === kind);
  const byPosition = Math.min(...mine.map((i) => i.position));
  return (
    <div class="grid-wide-left">
      <section class="card">
        <h2>{title}</h2>
        {mine.length ? (
          <ul class="items">
            {mine.map((i) => (
              <ItemCard p={p} item={i} first={i.position === byPosition} audience={audience} />
            ))}
          </ul>
        ) : (
          <Empty>{empty}</Empty>
        )}
      </section>
      <AddItem p={p} kind={kind} audience={audience} />
    </div>
  );
}

export function MockupsTab({ p, items, audience }: { p: ProjectWithClient; items: ProjectItem[]; audience: Audience }) {
  return <ItemSection p={p} kind="mockup" title="Mockups" empty="Add screens or a design link. The client approves each one or asks for changes." items={items} audience={audience} />;
}

export function ProductTab({ p, items, audience }: { p: ProjectWithClient; items: ProjectItem[]; audience: Audience }) {
  return (
    <div class="stack">
      <ItemSection p={p} kind="link" title="Links to the product" empty="Add the preview while you build, then the live address at launch. The client gets a button to open it." items={items} audience={audience} />
      <ItemSection p={p} kind="tutorial" title="Tutorials" empty="Add a video, written steps, or both. The client's whole team can use them." items={items} audience={audience} />
    </div>
  );
}

/** Reads and checks the form for one kind of item. A sentence if something's wrong. */
async function readItem(form: Record<string, unknown>, kind: ItemKind, existing?: ProjectItem): Promise<ItemInput | string> {
  const text = (key: string, max: number) => (typeof form[key] === "string" ? (form[key] as string).trim().slice(0, max) : "");
  const title = text("title", 150);
  if (!title) return "Add a title.";
  const url = webUrl(form.url);
  if (text("url", 2000) && !url) return "That web address doesn't look right.";
  if (kind === "link" && !url) return "Add the web address.";
  const uploads = await readUploads(kind === "link" ? undefined : form.files);
  if (!Array.isArray(uploads)) return uploads.text;
  const body = text("body", 10000) || null;
  const hasFiles = uploads.length > 0 || Boolean(existing?.files.length);
  if (kind === "mockup" && !hasFiles && !url) return "Add an image, a PDF or a design link.";
  if (kind === "tutorial" && !hasFiles && !url && !body) return "Add a video link, some steps or a file.";
  return { title, body, url, uploads, status: kind === "link" ? (form.status === "preview" ? "preview" : "live") : null };
}

async function tellAboutItem(c: Context<AppEnv>, p: ProjectWithClient, kind: ItemKind, id: string, title: string, revised = false): Promise<number> {
  const page = `/portal/projects/${p.id}/${kind === "mockup" ? `mockups/${id}` : kind === "tutorial" ? `tutorials/${id}` : "product"}`;
  return emailClient(c, p, `${p.name}: ${title}`, revised ? `A new version of ${title} is ready to review.` : `${title} ${KINDS[kind].shared}.`, page);
}

workspaceAdminRoutes.post("/:id/items", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const form = await c.req.parseBody({ all: true });
  if (!isKind(form.kind)) return c.notFound();
  const kind = form.kind;
  const url = `/admin/projects/${p.id}?tab=${KINDS[kind].tab}`;
  const input = await readItem(form, kind);
  if (typeof input === "string") return back(c, url, undefined, input);
  const share = form.share === "1";
  const id = await addItem(c.env.DB, p.id, kind, input, share);
  const n = share && form.notify ? await tellAboutItem(c, p, kind, id, input.title) : 0;
  return back(c, url, share ? `${input.title} is shared with the client.${told(n)}` : `${input.title} saved as a draft. The client can't see it yet.`);
});

/** The item in the address, with its project. */
async function loadItem(c: Context<AppEnv>) {
  const p = await getProject(c.env.DB, c.req.param("id") ?? "");
  const item = p && (await getItem(c.env.DB, p.id, c.req.param("itemId") ?? ""));
  return p && item ? { p, item, url: `/admin/projects/${p.id}?tab=${KINDS[item.kind].tab}` } : null;
}

workspaceAdminRoutes.post("/:id/items/:itemId", async (c) => {
  const found = await loadItem(c);
  if (!found) return c.notFound();
  const { p, item, url } = found;
  const form = await c.req.parseBody({ all: true });
  const input = await readItem(form, item.kind, item);
  if (typeof input === "string") return back(c, url, undefined, input);
  const revised = await updateItem(c.env.DB, item, input);
  const n = revised && item.shared_at && form.notify ? await tellAboutItem(c, p, item.kind, item.id, input.title, true) : 0;
  return back(c, url, revised && item.shared_at ? `New version shared. It's waiting on the client.${told(n)}` : "Saved.");
});

workspaceAdminRoutes.post("/:id/items/:itemId/share", async (c) => {
  const found = await loadItem(c);
  if (!found) return c.notFound();
  const { p, item, url } = found;
  const form = await c.req.parseBody();
  const share = form.share === "1";
  await shareItem(c.env.DB, p.id, item.id, share);
  await touchProject(c.env.DB, p.id);
  await logActivity(c.env.DB, p.id, item.kind, `${share ? "Shared with the client" : "Stopped sharing"}: ${item.title}`);
  const n = share && form.notify ? await tellAboutItem(c, p, item.kind, item.id, item.title) : 0;
  return back(c, url, share ? `${item.title} is shared with the client.${told(n)}` : `The client can't see ${item.title} any more.`);
});

workspaceAdminRoutes.post("/:id/items/:itemId/up", async (c) => {
  const found = await loadItem(c);
  if (!found) return c.notFound();
  await moveItemUp(c.env.DB, found.item);
  return back(c, found.url);
});

workspaceAdminRoutes.post("/:id/items/:itemId/delete", async (c) => {
  const found = await loadItem(c);
  if (!found) return c.notFound();
  await deleteItem(c.env.DB, found.p.id, found.item.id);
  await logActivity(c.env.DB, found.p.id, found.item.kind, `Deleted: ${found.item.title}`);
  return back(c, found.url, `${found.item.title} deleted.`);
});

/* ---------------- Notes and requirements ---------------- */

workspaceAdminRoutes.post("/:id/notes/:noteId/share", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const share = (await c.req.parseBody()).share === "1";
  await shareNote(c.env.DB, p.id, c.req.param("noteId"), share);
  return back(c, `/admin/projects/${p.id}?tab=requirements#notes`, share ? "The client can read this note now." : "That note is private again.");
});

workspaceAdminRoutes.post("/:id/requirements/share", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const url = `/admin/projects/${p.id}?tab=requirements`;
  const form = await c.req.parseBody();
  const share = form.share === "1";
  if (share && !p.requirements_json) return back(c, url, undefined, "Save the brief first.");
  await shareRequirements(c.env.DB, p.id, share);
  await logActivity(c.env.DB, p.id, "requirements", share ? "Requirements shared with the client" : "Stopped sharing the requirements");
  const n = share && form.notify ? await emailClient(c, p, `Requirements for ${p.name}`, "The requirements for your project are ready to read. If there are questions for you, you can answer them on the same page.", `/portal/projects/${p.id}/requirements`) : 0;
  return back(c, url, share ? `The client can read the requirements now.${told(n)}` : "The requirements are private again.");
});
