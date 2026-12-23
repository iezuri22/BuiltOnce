import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { type PortalUser, absoluteUrl, clientLabel, listClientUsers } from "../lib/accounts";
import { notifyOwner } from "../lib/email";
import { getClientProject, intakeNotes, projectName, readBrief } from "../lib/portal";
import { BUILD_STATUSES, type BuildStatus, type Progress, answerRequirement, approval, approveRequirements, buildProgress } from "../lib/progress";
import { type Changes, type Feature, PRIORITIES, type Priority, parseStoredRequirements } from "../lib/requirements";
import type { Note, ProjectWithClient } from "../lib/types";
import { linkify, lines, renderMarkdown } from "../lib/util";
import {
  MOCKUP_STATUSES,
  type ProjectItem,
  type ProjectMessage,
  type ProjectWaiting,
  type Topic,
  type TopicCount,
  UPLOAD_PROBLEMS,
  type Upload,
  answerMockup,
  clientRoom,
  conversations,
  fileResponse,
  findTopic,
  getItem,
  isImage,
  lastSeen,
  listItems,
  markSeen,
  projectFiles,
  projectMessages,
  readPin,
  readUpTo,
  readUploads,
  sendProjectMessage,
  sharedNotes,
  shortUrl,
  topicCounts,
  videoEmbed,
  waitingByProject,
} from "../lib/workspace";
import { AttachField, Attachments } from "../views/files";
import { OtherFiles, Screens, numberPins } from "../views/screens";
import { AppLayout, Avatar, ErrorAlert, Icon, PageTop, Pill, ProjectPill, type Tone, When, shortDate } from "../views/portal-ui";

/**
 * Inside a project in the client portal: notes and requirements, mockups to approve, messages, and the product with
 * its tutorials. Mounted behind the portal's sign-in check. Clients only see what the team has shared.
 */
export const workspaceRoutes = new Hono<AppEnv>();

/* ---------------- The project's own menu ---------------- */

export interface ProjectFrame {
  user: PortalUser;
  org: string;
  project: ProjectWithClient;
  /** The project as the client knows it, without their own name in front. */
  name: string;
  waiting: ProjectWaiting | undefined;
  /** Links to the product, live ones first. */
  links: ProjectItem[];
}

/** The project in the address, only if it's theirs. */
export async function loadFrame(c: Context<AppEnv>, id = c.req.param("id")): Promise<ProjectFrame | null> {
  const user = c.get("clientUser")!;
  const db = c.env.DB;
  const project = await getClientProject(db, user.client_id, id ?? "");
  if (!project) return null;
  const [waiting, links] = await Promise.all([waitingByProject(db, user), listItems(db, project.id, { kind: "link", shared: true })]);
  const org = clientLabel(user);
  return { user, org, project, name: projectName(project.name, org), waiting: waiting.find((w) => w.project_id === project.id), links };
}

const TABS: [path: string, label: string][] = [
  ["", "Overview"],
  ["/todo", "To do"],
  ["/updates", "Updates"],
  ["/timeline", "Timeline"],
  ["/requirements", "Requirements"],
  ["/mockups", "Mockups"],
  ["/messages", "Messages"],
  ["/files", "Files"],
  ["/product", "Product"],
];

/** The project's name, its product, and its pages with what's waiting on each. */
export function ProjectTop({ frame, tab, children }: { frame: ProjectFrame; tab: string; children?: any }) {
  const { project, name, waiting, links } = frame;
  const counts: Record<string, [number, string]> = {
    "/todo": [waiting?.tasks ?? 0, "to do"],
    "/updates": [tab === "/updates" ? 0 : (waiting?.updates ?? 0), "new"],
    "/requirements": [(waiting?.approve ?? 0) + (waiting?.ready ?? 0), waiting?.approve && waiting.ready ? "waiting" : waiting?.approve ? "to approve" : "to try"],
    "/mockups": [waiting?.mockups ?? 0, "to review"],
    "/messages": [tab === "/messages" ? 0 : (waiting?.messages ?? 0), "new"],
  };
  // The product's own page has a button for every link.
  const open = tab === "/product" ? undefined : links.find((l) => l.url);
  return (
    <div class={tab ? "project-top project-inner" : "project-top"}>
      <PageTop title={name} crumbs={[["/portal/projects", "Projects"]]} pill={<ProjectPill status={project.status} />}>
        {children}
        {open && (
          <a class={children ? "btn btn-ghost" : "btn"} href={open.url!} target="_blank" rel="noopener">
            {open.status === "live" ? "Open the product" : "Open the preview"}
            <Icon name="link" />
          </a>
        )}
      </PageTop>
      <nav class="project-tabs" aria-label={name}>
        {TABS.map(([path, label]) => {
          const [n, what] = counts[path] ?? [0, ""];
          return (
            <a href={`/portal/projects/${project.id}${path}`} aria-current={tab === path ? "page" : undefined}>
              {label}
              {n > 0 && (
                <b title={`${n} ${what}`}>
                  {n}
                  <span class="sr-only"> {what}</span>
                </b>
              )}
            </a>
          );
        })}
      </nav>
    </div>
  );
}

const OK: Record<string, string> = {
  done: "Done. The team has been told.",
  undone: "Back on your list.",
  files: "Files added. The team can see them now.",
  removed: "File removed.",
  approve: "Requirements approved. The team has been told.",
  works: "Confirmed. The team has been told.",
  broken: "Sent. We'll look at it and let you know when it's ready again.",
  answer: "Answer sent to the team.",
  comment: "Comment sent to the team.",
  approved: "Approved. The team has been told.",
  changes: "Sent. We'll share a new version here.",
};

export function Page({ c, title, frame, tab, children }: { c: Context<AppEnv>; title: string; frame: ProjectFrame; tab: string; children: any }) {
  return (
    <AppLayout c={c} title={`${title} · ${frame.name}`} ok={OK[c.req.query("ok") ?? ""]}>
      <ProjectTop frame={frame} tab={tab} />
      {children}
    </AppLayout>
  );
}

/** Tells the owner by email that a client wrote. Everything also shows in admin. */
export function tellOwner(c: Context<AppEnv>, frame: ProjectFrame, subject: string, body: string, files = 0, tab = "messages") {
  const words = [body, files > 0 && `${files === 1 ? "1 file" : `${files} files`} attached.`].filter(Boolean).join("\n\n");
  c.executionCtx.waitUntil(
    notifyOwner(c.env, `${subject}: ${frame.project.name}`, `${frame.user.name} (${frame.org}) wrote:\n\n${words}\n\nReply: ${absoluteUrl(c, `/admin/projects/${frame.project.id}?tab=${tab}`)}`),
  );
}

/* ---------------- Comments and attachments ---------------- */

export const WRITE_ERRORS: Record<string, string> = { empty: "Write a few words or attach a file before sending.", nofile: "Choose a file first.", ...UPLOAD_PROBLEMS };
export const writeError = (c: Context<AppEnv>) => WRITE_ERRORS[c.req.query("err") ?? ""];

/** The words and files someone sent, or the code for what's wrong with them. */
export async function readWriting(c: Context<AppEnv>, projectId: string, opts: { empty?: boolean } = {}): Promise<{ form: Record<string, unknown>; body: string; uploads: Upload[] } | { form: Record<string, unknown>; error: string }> {
  const form = (await c.req.parseBody({ all: true })) as Record<string, unknown>;
  const body = typeof form.body === "string" ? form.body.trim() : "";
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return { form, error: uploads.code };
  if (!opts.empty && !body && !uploads.length) return { form, error: "empty" };
  if (!(await clientRoom(c.env.DB, projectId, uploads))) return { form, error: "full" };
  return { form, body, uploads };
}

/** Adds something to an address that may already have a query or a place on the page. */
export function withQuery(path: string, query: Record<string, string>): string {
  const u = new URL(path, "http://x");
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  return u.pathname + u.search + u.hash;
}

/** What's been said about one thing. A comment that points at a spot on a screen carries its number. */
export function CommentList({ user, messages, pins }: { user: PortalUser; messages: ProjectMessage[]; pins?: Map<number, number> }) {
  return messages.length ? (
    <ol class="comments">
      {messages.map((m) => {
        const pin = pins?.get(m.id);
        return (
          <li id={`m${m.id}`} data-pin={pin}>
            {pin ? (
              <a class={m.pin_done_at ? "pin-no pin-done" : "pin-no"} href={`#pin-${pin}`} aria-label={`Comment ${pin}: show it on the screen`}>
                {pin}
              </a>
            ) : (
              <Avatar name={m.author_name} team={m.author === "team"} />
            )}
            <div>
              <p>
                <strong>{m.user_id === user.id ? "You" : m.author_name}</strong> <When at={m.created_at} />
                {m.pin_done_at && <Pill tone="done">Changed</Pill>}
              </p>
              {m.body && <p class="prewrap">{raw(linkify(m.body))}</p>}
              <Attachments files={m.files} base="/portal/files" />
            </div>
          </li>
        );
      })}
    </ol>
  ) : null;
}

/** A thread about one thing, with a box to add to it. */
export function Comments({ frame, topic, messages, placeholder, error, pins }: { frame: ProjectFrame; topic: string; messages: ProjectMessage[]; placeholder: string; error?: string; pins?: Map<number, number> }) {
  return (
    <div class="talk">
      <CommentList user={frame.user} messages={messages} pins={pins} />
      <form method="post" action={`/portal/projects/${frame.project.id}/comments`} enctype="multipart/form-data" class="write">
        <ErrorAlert error={error} />
        <input type="hidden" name="topic" value={topic} />
        <label>
          <span class="sr-only">Comment</span>
          <textarea name="body" rows={2} maxlength={10000} required placeholder={placeholder} data-send />
        </label>
        <div class="write-go">
          <AttachField />
          <button class="btn btn-small" type="submit">
            Comment
          </button>
        </div>
      </form>
    </div>
  );
}

workspaceRoutes.post("/:id/comments", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const w = await readWriting(c, project.id);
  const topic = await findTopic(c.env.DB, project, w.form.topic);
  if (!topic) return c.notFound();
  const page = `/portal/projects/${project.id}${topic.path}`;
  if ("error" in w) return c.redirect(withQuery(page, { err: w.error, on: topic.key }), 303);
  const item = topic.key.startsWith("item:") && w.form.pin_file ? await getItem(c.env.DB, project.id, topic.key.slice(5)) : null;
  const pin = item && readPin(w.form, item);
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: topic.label, topic: topic.key, body: w.body, uploads: w.uploads, pin });
  tellOwner(c, frame, `Comment on ${topic.label}`, w.body, w.uploads.length);
  return c.redirect(withQuery(page, { ok: "comment" }), 303);
});

/** From the conversation to the page a message is about. */
workspaceRoutes.get("/:id/about", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const topic = await findTopic(c.env.DB, frame.project, c.req.query("topic"));
  return c.redirect(`/portal/projects/${frame.project.id}${topic?.path ?? "/messages"}`, 303);
});

/** Opening a page reads the comments on it. Gives back what this person had read before. */
export async function readTopics(c: Context<AppEnv>, frame: ProjectFrame, topics: string[]): Promise<number> {
  const db = c.env.DB;
  const seen = await lastSeen(db, frame.user.id, frame.project.id);
  if (frame.waiting?.messages) {
    const now = await readUpTo(db, frame.project.id, "team", seen, topics);
    if (now > seen) {
      await markSeen(db, frame.user.id, frame.project.id, now);
      frame.waiting = (await waitingByProject(db, frame.user)).find((w) => w.project_id === frame.project.id);
    }
  }
  return seen;
}

/* ---------------- Requirements and notes ---------------- */

/** What they asked for when they started the project, set out as labelled answers. */
export function AskedFor({ note }: { note: Note }) {
  const b = readBrief(note.body);
  return (
    <section class="app-card brief">
      <h2>What you asked for</h2>
      {b.facts.length > 0 && (
        <dl>
          {b.facts.map(([k, v]) => (
            <>
              <dt>{k === "What success looks like" ? "Goal" : k}</dt>
              <dd>{v}</dd>
            </>
          ))}
        </dl>
      )}
      {b.needs.length > 0 && (
        <ul>
          {b.needs.map((x) => (
            <li>{x.replace(/^[^:]{2,24}: /, "")}</li>
          ))}
        </ul>
      )}
      {b.words.map((w) => (
        <p class="prewrap">{w}</p>
      ))}
    </section>
  );
}

const PRIORITY_NAMES: Record<Priority, string> = { must: "Must have", should: "Should have", could: "Later" };
const NOTE_KINDS: Record<string, string> = { meeting: "Meeting", call: "Call", email: "Email", note: "Note" };

/** A row of the requirements: what it is on the left, what we agreed on the right. */
function SpecRow({ label, items }: { label: string; items: string[] }) {
  return items.length ? (
    <div class="spec-row">
      <h3>{label}</h3>
      <ul class="spec-plain">
        {items.map((x) => (
          <li>{x}</li>
        ))}
      </ul>
    </div>
  ) : null;
}

/** Messages keep what they're about cut to 200 characters. */
const aboutKey = (text: string) => text.slice(0, 200);

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const BUILD_TONE: Record<BuildStatus, Tone> = { planned: "quiet", building: "info", ready: "action", done: "done" };

/** How much is built: a bar for every requirement, and the count. */
export function BuildMeter({ ordered, progress }: { ordered: Feature[]; progress: Map<string, Progress> }) {
  const status = (f: Feature) => progress.get(f.id)?.status ?? "planned";
  const rank: BuildStatus[] = ["done", "ready", "building", "planned"];
  const done = ordered.filter((f) => status(f) === "done").length;
  return (
    <span class="built">
      <span class="meter" role="img" aria-label={`${done} of ${ordered.length} done`}>
        {[...ordered]
          .sort((a, b) => rank.indexOf(status(a)) - rank.indexOf(status(b)))
          .map((f) => (
            <i class={{ done: "is-done", ready: "is-ready", building: "is-now", planned: "is-next" }[status(f)]} />
          ))}
      </span>
      {done} of {ordered.length} done
    </span>
  );
}

/** The requirements in the order people read them: must have first. */
export const inOrder = (features: Feature[]): Feature[] => PRIORITIES.flatMap((level) => features.filter((f) => f.priority === level));

/** Asks for a yes to the requirements, or says who gave it. What's different since the last yes is listed first. */
function Approve({ project, features }: { project: ProjectWithClient; features: Feature[] }) {
  const a = approval(project);
  const titles = (ids: Set<string>) => features.filter((f) => ids.has(f.id)).map((f) => f.title);
  if (!a.waiting) return null;
  const rows: [string, string[]][] = a.changes
    ? [
        ["New", titles(a.changes.added)],
        ["Changed", [...titles(a.changes.changed), ...(a.changes.brief ? ["Summary and goals"] : [])]],
        ["Removed", a.changes.removed],
      ]
    : [];
  return (
    <section class="app-card approve" id="approve">
      <div>
        <h2>{a.changes ? "Changed since you approved" : "Ready to approve"}</h2>
        {a.changes ? (
          <dl>
            {rows
              .filter(([, items]) => items.length)
              .map(([label, items]) => (
                <>
                  <dt>{label}</dt>
                  <dd>{items.join(", ")}</dd>
                </>
              ))}
          </dl>
        ) : (
          <p>This is what we'll build. Comment on anything that should change before you approve.</p>
        )}
      </div>
      <form method="post" action={`/portal/projects/${project.id}/requirements/approve`}>
        <input type="hidden" name="at" value={project.requirements_shared_at ?? ""} />
        <button class="btn" type="submit">
          {a.changes ? "Approve changes" : "Approve requirements"}
        </button>
      </form>
    </section>
  );
}

/** A requirement in the list: its name and one line, with how far along it is and what's inside. */
function RequirementRow({ frame, f, n, count, progress, changes }: { frame: ProjectFrame; f: Feature; n: number; count: TopicCount | undefined; progress: Progress | undefined; changes: Changes | null }) {
  return (
    <li>
      <a href={`/portal/projects/${frame.project.id}/requirements/${f.id}`} class="reqm">
        <i aria-hidden="true">{n}</i>
        <span class="reqm-text">
          <strong>
            {f.title}
            {changes?.added.has(f.id) && <em>New</em>}
            {changes?.changed.has(f.id) && <em>Changed</em>}
          </strong>
          {f.detail && <span>{f.detail}</span>}
        </span>
        <span class="reqm-has">
          {f.files.length > 0 && (
            <span title={many(f.files.length, "file")}>
              <Icon name="attach" />
              {f.files.length}
              <span class="sr-only">{f.files.length === 1 ? "file" : "files"}</span>
            </span>
          )}
          {count && (
            <span title={many(count.n, "comment")}>
              <Icon name="messages" />
              {count.n}
              <span class="sr-only">{count.n === 1 ? "comment" : "comments"}</span>
              {count.fresh > 0 && <b class="fresh" title={`${count.fresh} new`} />}
            </span>
          )}
          {progress && <Pill tone={BUILD_TONE[progress.status]}>{BUILD_STATUSES[progress.status]}</Pill>}
        </span>
        <Icon name="next" />
      </a>
    </li>
  );
}

workspaceRoutes.get("/:id/requirements", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project } = frame;
  const db = c.env.DB;
  const here = ["requirements", "question", "note:*"];
  const seen = await readTopics(c, frame, here);
  const [notes, messages, intake, counts, noteFiles, progress] = await Promise.all([
    sharedNotes(db, project.id),
    projectMessages(db, project.id, here),
    intakeNotes(db, project.id).all<Note>(),
    topicCounts(db, project.id, "team", seen),
    projectFiles(db, project.id, "note"),
    buildProgress(db, project.id),
  ]);
  const req = parseStoredRequirements(project.shared_requirements_json);
  const approved = approval(project);
  const on = (topic: string) => messages.filter((m) => m.topic === topic);
  const answers = (q: string) => messages.filter((m) => m.topic === "question" && m.author === "client" && m.about === aboutKey(q));
  const err = writeError(c);
  const errOn = c.req.query("on") ?? "";
  // The note someone just wrote on, or came to read, is the one that's open.
  const openNote = errOn.startsWith("note:") ? errOn.slice(5) : (c.req.query("note") ?? notes[0]?.id);
  const ordered = inOrder(req?.features ?? []);
  return c.html(
    <Page c={c} title="Requirements and notes" frame={frame} tab="/requirements">
      <div class="app-grid">
        <div class="app-col">
          <ErrorAlert error={c.req.query("err") === "newer" ? "The team updated the requirements while you were reading. Here's the latest version." : undefined} />
          <Approve project={project} features={ordered} />
          <section class="app-card spec">
            <div class="card-head">
              <h2>Requirements</h2>
              {project.requirements_shared_at && (
                <span class="card-note">
                  {approved.at && !approved.waiting ? `Approved by ${approved.by}, ${shortDate(approved.at)}` : `Updated ${shortDate(project.requirements_shared_at)}`}
                </span>
              )}
            </div>
            {req ? (
              <>
                {req.summary && <p class="spec-lead">{req.summary}</p>}
                <SpecRow label="Goals" items={req.goals} />
                <SpecRow label="Who uses it" items={req.users} />
                <SpecRow label="Connects to" items={req.integrations} />
              </>
            ) : (
              <p class="card-none">We'll write up what you need after we've talked: the goals, who uses it, and every feature in order of priority. You'll read it here.</p>
            )}
          </section>

          {ordered.length > 0 && (
            <section class="app-card app-flush" id="features">
              <div class="card-head">
                <h2>What we're building</h2>
                {progress.size ? <BuildMeter ordered={ordered} progress={progress} /> : <span class="card-note">Open any item for its details, files and comments</span>}
              </div>
              {PRIORITIES.map((level) => {
                const features = ordered.filter((f) => f.priority === level);
                return features.length ? (
                  <>
                    <h3 class="reqm-level">{PRIORITY_NAMES[level]}</h3>
                    <ul class="reqm-list">
                      {features.map((f) => (
                        <RequirementRow frame={frame} f={f} n={ordered.indexOf(f) + 1} count={counts.get(`req:${f.id}`)} progress={progress.get(f.id)} changes={approved.changes} />
                      ))}
                    </ul>
                  </>
                ) : null;
              })}
            </section>
          )}

          {req && req.questions.length > 0 && (
            <section class="app-card app-flush" id="questions">
              <h2>Questions for you</h2>
              <ErrorAlert error={errOn === "question" ? err : undefined} />
              <ol class="ask-list">
                {req.questions.map((q, i) => {
                  const said = answers(q);
                  return (
                    <li>
                      <details class="ask" open={!said.length && i === req.questions.findIndex((x) => !answers(x).length)}>
                        <summary>
                          <span>{q}</span>
                          {said.length ? <Pill tone="done">Answered</Pill> : <Pill tone="action">Answer</Pill>}
                        </summary>
                        {said.map((m) => (
                          <div class="ask-said">
                            <p class="prewrap">
                              <strong>{m.author_name}</strong> {m.body}
                            </p>
                            <Attachments files={m.files} base="/portal/files" />
                          </div>
                        ))}
                        <form method="post" action={`/portal/projects/${project.id}/questions`} enctype="multipart/form-data" class="write">
                          <input type="hidden" name="q" value={q} />
                          <label>
                            <span class="sr-only">Your answer</span>
                            <textarea name="body" rows={2} maxlength={10000} required placeholder={said.length ? "Add to your answer" : "Your answer"} />
                          </label>
                          <div class="write-go">
                            <AttachField />
                            <button class="btn btn-small" type="submit">
                              Send answer
                            </button>
                          </div>
                        </form>
                      </details>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          <section class="app-card app-flush" id="notes">
            <h2>Notes</h2>
            {notes.length ? (
              <ul class="note-list">
                {notes.map((n) => {
                  const topic = `note:${n.id}`;
                  const count = counts.get(topic);
                  const files = noteFiles.filter((f) => f.note_id === n.id);
                  return (
                    <li>
                      <details class="note" id={`note-${n.id}`} open={n.id === openNote}>
                        <summary>
                          <span class="note-kind">{NOTE_KINDS[n.kind] ?? "Note"}</span>
                          <strong>{n.title || `${NOTE_KINDS[n.kind] ?? "Note"} notes`}</strong>
                          <span class="reqm-has">
                            {files.length > 0 && (
                              <span title={many(files.length, "file")}>
                                <Icon name="attach" />
                                {files.length}
                              </span>
                            )}
                            {count && (
                              <span title={many(count.n, "comment")}>
                                <Icon name="messages" />
                                {count.n}
                              </span>
                            )}
                            {count && count.fresh > 0 && <Pill tone="action">New</Pill>}
                          </span>
                          <time datetime={n.met_on ?? n.created_at}>{shortDate(n.met_on ?? n.created_at)}</time>
                        </summary>
                        <div class="note-inside">
                          <div class="rich">{raw(renderMarkdown(n.body, { breaks: true }))}</div>
                          <Attachments files={files} base="/portal/files" />
                          <Comments frame={frame} topic={topic} messages={on(topic)} placeholder="Comment on this note" error={errOn === topic ? err : undefined} />
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p class="card-none">Notes from our calls and meetings will be kept here.</p>
            )}
          </section>

          {req && (
            <section class="app-card" id="comments">
              <h2>Comments</h2>
              <Comments frame={frame} topic="requirements" messages={on("requirements")} placeholder="Tell us what's missing or what should change" error={errOn === "requirements" ? err : undefined} />
            </section>
          )}
        </div>
        <aside class="app-side">
          {(intake.results ?? []).map((n) => (
            <AskedFor note={n} />
          ))}
          {!req && (
            <section class="app-card">
              <h2>Something to add?</h2>
              <p class="card-none">Send files, examples or anything we should know.</p>
              <p class="card-go">
                <a class="btn btn-ghost btn-small" href={`/portal/projects/${project.id}/messages`}>
                  Send a message
                </a>
              </p>
            </section>
          )}
        </aside>
      </div>
    </Page>,
  );
});

workspaceRoutes.post("/:id/requirements/approve", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const page = `/portal/projects/${project.id}/requirements`;
  const done = await approveRequirements(c.env.DB, project.id, user, String((await c.req.parseBody()).at ?? ""));
  if (!done) return c.redirect(approval(project).waiting ? `${page}?err=newer` : page, 303);
  tellOwner(c, frame, "Requirements approved", "Approved the requirements.", 0, "requirements");
  return c.redirect(`${page}?ok=approve`, 303);
});

/** One requirement in full: the write-up, how we'll know it's finished, files, and comments. */
workspaceRoutes.get("/:id/requirements/:reqId", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project } = frame;
  const db = c.env.DB;
  const req = parseStoredRequirements(project.shared_requirements_json);
  const ordered = inOrder(req?.features ?? []);
  const at = ordered.findIndex((f) => f.id === c.req.param("reqId"));
  const f = ordered[at];
  if (!f) return c.notFound();
  const topic = `req:${f.id}`;
  await readTopics(c, frame, [topic]);
  const [messages, files, progress] = await Promise.all([projectMessages(db, project.id, [topic]), projectFiles(db, project.id, "requirement"), buildProgress(db, project.id)]);
  const built = progress.get(f.id);
  const product = frame.links.find((l) => l.url);
  const attached = f.files.map((id) => files.find((x) => x.id === id)).filter((x) => x !== undefined);
  const base = `/portal/projects/${project.id}/requirements`;
  const [before, after] = [ordered[at - 1], ordered[at + 1]];
  return c.html(
    <Page c={c} title={f.title} frame={frame} tab="/requirements">
      <div class="app-grid">
        <div class="app-col">
          <article class="app-card reqd">
            <p class="reqd-top">
              <a href={base}>
                <Icon name="back" />
                All requirements
              </a>
              <span>
                {at + 1} of {ordered.length}
              </span>
            </p>
            <h2>{f.title}</h2>
            <p class="reqd-state">
              <Pill tone={f.priority === "could" ? "quiet" : "info"}>{PRIORITY_NAMES[f.priority]}</Pill>
              {built && <Pill tone={BUILD_TONE[built.status]}>{BUILD_STATUSES[built.status]}</Pill>}
            </p>
            {f.detail && <p class="spec-lead">{f.detail}</p>}
            {f.description && <div class="rich">{raw(renderMarkdown(f.description, { breaks: true }))}</div>}
            {f.done.length > 0 && (
              <section>
                <h3>Finished when</h3>
                <ul class={built?.status === "done" ? "ticks ticks-done" : "ticks"}>
                  {f.done.map((x) => (
                    <li>{x}</li>
                  ))}
                </ul>
              </section>
            )}
            {attached.length > 0 && (
              <section>
                <h3>Attachments</h3>
                <Attachments files={attached} base="/portal/files" />
              </section>
            )}
            {!f.description && !f.done.length && !attached.length && <p class="card-none">The full write-up will be added here as we plan the work.</p>}
          </article>
          <section class="app-card" id="comments">
            <h2>Comments</h2>
            <Comments frame={frame} topic={topic} messages={messages} placeholder="Ask a question, add detail or attach an example" error={writeError(c)} />
          </section>
          <nav class="reqd-turn" aria-label="Requirements">
            {before ? (
              <a href={`${base}/${before.id}`}>
                <Icon name="back" />
                <span>{before.title}</span>
              </a>
            ) : (
              <span />
            )}
            {after && (
              <a href={`${base}/${after.id}`}>
                <span>{after.title}</span>
                <Icon name="next" />
              </a>
            )}
          </nav>
        </div>
        <aside class="app-side">
          {built?.status === "ready" && (
            <section class="app-card review" id="try">
              <h2>Ready to try</h2>
              <p class="review-note">{product ? "Open it, use it the way you normally would, then tell us." : "Try it the way you normally would, then tell us."}</p>
              {product && (
                <p>
                  <a class="btn btn-ghost btn-block" href={product.url!} target="_blank" rel="noopener">
                    {product.status === "live" ? "Open the product" : "Open the preview"}
                    <Icon name="link" />
                  </a>
                </p>
              )}
              <form method="post" action={`${base}/${f.id}/try`} enctype="multipart/form-data" class="stack">
                <ErrorAlert error={c.req.query("err") === "words" ? "Tell us what went wrong." : c.req.query("err") === "old" ? "This has changed since you opened it." : undefined} />
                <label>
                  What you found
                  <textarea name="body" rows={3} maxlength={10000} placeholder="Optional if it works" />
                </label>
                <AttachField label="Attach a screenshot" />
                <div class="review-go">
                  <button class="btn" type="submit" name="answer" value="works">
                    It works
                  </button>
                  <button class="btn btn-ghost" type="submit" name="answer" value="broken">
                    Needs work
                  </button>
                </div>
              </form>
            </section>
          )}
          {built?.status === "done" && (
            <p class="review-done review-approved">
              <Icon name="check" />
              <span>{built.confirmed_by ? `${built.confirmed_by} confirmed it works, ${shortDate(built.updated_at)}` : `Finished ${shortDate(built.updated_at)}`}</span>
            </p>
          )}
          <section class="app-card">
            <h2>Requirements</h2>
            <ol class="lesson-nav">
              {ordered.map((x) => (
                <li>
                  <a href={`${base}/${x.id}`} aria-current={x === f ? "page" : undefined}>
                    {x.title}
                  </a>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </Page>,
  );
});

workspaceRoutes.post("/:id/requirements/:reqId/try", async (c) => {
  const frame = await loadFrame(c);
  const f = parseStoredRequirements(frame?.project.shared_requirements_json ?? null)?.features.find((x) => x.id === c.req.param("reqId"));
  if (!frame || !f) return c.notFound();
  const page = `/portal/projects/${frame.project.id}/requirements/${f.id}`;
  const w = await readWriting(c, frame.project.id, { empty: true });
  if ("error" in w) return c.redirect(`${page}?err=${w.error}#try`, 303);
  const works = w.form.answer === "works";
  if (!works && !w.body && !w.uploads.length) return c.redirect(`${page}?err=words#try`, 303);
  if (!(await answerRequirement(c.env.DB, frame.project.id, f, frame.user, { works, words: w.body, uploads: w.uploads }))) return c.redirect(`${page}?err=old`, 303);
  tellOwner(c, frame, `${works ? "It works" : "Needs work"}: ${f.title}`, w.body || "Tried it, it works.", w.uploads.length, "requirements");
  return c.redirect(`${page}?ok=${works ? "works" : "broken"}`, 303);
});

workspaceRoutes.post("/:id/questions", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const w = await readWriting(c, project.id);
  const question = parseStoredRequirements(project.shared_requirements_json)?.questions.find((q) => q === w.form.q);
  if (!question) return c.notFound();
  const page = `/portal/projects/${project.id}/requirements`;
  if ("error" in w) return c.redirect(`${page}?err=${w.error}&on=question#questions`, 303);
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: aboutKey(question), topic: "question", body: w.body, uploads: w.uploads });
  tellOwner(c, frame, "Question answered", `${question}\n\n${w.body}`, w.uploads.length);
  return c.redirect(`${page}?ok=answer#questions`, 303);
});

/* ---------------- Mockups ---------------- */

function mockupTone(status: string | null): Tone {
  return status === "approved" ? "done" : status === "changes" ? "info" : "action";
}

const MockupPill = ({ item }: { item: ProjectItem }) => <Pill tone={mockupTone(item.status)}>{MOCKUP_STATUSES[item.status as keyof typeof MOCKUP_STATUSES] ?? item.status}</Pill>;

workspaceRoutes.get("/:id/mockups", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project } = frame;
  const items = await listItems(c.env.DB, project.id, { kind: "mockup", shared: true });
  return c.html(
    <Page c={c} title="Mockups" frame={frame} tab="/mockups">
      {items.length ? (
        <ul class="mocks">
          {items.map((m) => {
            const cover = m.files.find(isImage);
            const screens = m.files.length;
            return (
              <li>
                <a href={`/portal/projects/${project.id}/mockups/${m.id}`} class="mock">
                  <span class="mock-cover">{cover ? <img src={`/portal/files/${cover.id}`} alt="" loading="lazy" /> : <Icon name={m.files.length ? "file" : "link"} />}</span>
                  <span class="mock-text">
                    <strong>{m.title}</strong>
                    <span>{[screens > 1 && `${screens} screens`, m.version > 1 && `version ${m.version}`, shortDate(m.shared_at)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <MockupPill item={m} />
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <section class="app-card app-empty">
          <h2>No mockups yet</h2>
          <p>Once design starts, you'll see each screen here and approve it before we build.</p>
        </section>
      )}
    </Page>,
  );
});

/** A shared item of one kind, in a project that's theirs. */
async function loadItem(c: Context<AppEnv>, frame: ProjectFrame, kind: ProjectItem["kind"]): Promise<ProjectItem | null> {
  const item = await getItem(c.env.DB, frame.project.id, c.req.param("itemId") ?? "");
  return item?.kind === kind && item.shared_at ? item : null;
}

/** Pictures that open full size, for a tutorial. */
function Pictures({ item }: { item: ProjectItem }) {
  const images = item.files.filter(isImage);
  return (
    <>
      {images.map((f, i) => (
        <a class="screen" href={`/portal/files/${f.id}`} data-view target="_blank" rel="noopener">
          <img src={`/portal/files/${f.id}`} alt={images.length > 1 ? `${item.title}, picture ${i + 1} of ${images.length}` : item.title} loading={i ? "lazy" : undefined} />
        </a>
      ))}
      <OtherFiles files={item.files.filter((f) => !isImage(f))} base="/portal/files" />
    </>
  );
}

workspaceRoutes.get("/:id/mockups/:itemId", async (c) => {
  const frame = await loadFrame(c);
  const item = frame && (await loadItem(c, frame, "mockup"));
  if (!frame || !item) return c.notFound();
  const { project } = frame;
  const topic = `item:${item.id}`;
  await readTopics(c, frame, [topic]);
  const comments = await projectMessages(c.env.DB, project.id, [topic]);
  const err = { words: "Tell us what to change.", old: "There's a newer version. Have a look before you answer." }[c.req.query("err") ?? ""];
  const page = `/portal/projects/${project.id}/mockups/${item.id}`;
  // Earlier versions can be looked back at, but only the latest can be answered.
  const past = [...new Set(item.earlier.map((f) => f.version))].sort((x, y) => y - x);
  const old = past.find((v) => String(v) === c.req.query("v"));
  const files = old ? item.earlier.filter((f) => f.version === old) : item.files;
  const pins = numberPins(comments, files);
  return c.html(
    <Page c={c} title={item.title} frame={frame} tab="/mockups">
      <div class="app-grid mock-view">
        <div class="app-col">
          {old && (
            <p class="alert alert-info">
              This is version {old}. <a href={page}>See the latest version</a>
            </p>
          )}
          {!old && files.some(isImage) && <p class="pin-hint">Click or tap any spot on a screen to comment on it.</p>}
          <section class="app-card screens">
            <Screens title={item.title} files={files} pins={pins} topic={topic} base="/portal/files" action={old ? undefined : `/portal/projects/${project.id}/comments`} />
            {item.url && !files.length && (
              <div class="screens-link">
                <Icon name="link" />
                <p>{shortUrl(item.url)}</p>
                <a class="btn" href={item.url} target="_blank" rel="noopener">
                  Open the design
                </a>
              </div>
            )}
          </section>
          <section class="app-card" id="comments">
            <h2>Comments</h2>
            <Comments frame={frame} topic={topic} messages={comments} pins={new Map(pins.map((p) => [p.m.id, p.n]))} placeholder="Ask a question or attach an example" error={writeError(c)} />
          </section>
        </div>
        <aside class="app-side">
          <section class="app-card review" id="review">
            <MockupPill item={item} />
            <h2>{item.title}</h2>
            <p class="card-note">
              Version {item.version} · {shortDate(item.shared_at)}
            </p>
            {item.body && <p class="prewrap review-note">{raw(linkify(item.body))}</p>}
            {item.url && item.files.length > 0 && (
              <p>
                <a class="go" href={item.url} target="_blank" rel="noopener">
                  Open the design
                </a>
              </p>
            )}
            {item.status === "review" ? (
              !old && (
                <form method="post" action={page} class="stack">
                  <ErrorAlert error={err} />
                  <input type="hidden" name="version" value={String(item.version)} />
                  <label>
                    Feedback
                    <textarea name="body" rows={4} placeholder="Optional" />
                  </label>
                  <div class="review-go">
                    <button class="btn" type="submit" name="answer" value="approve">
                      Approve
                    </button>
                    <button class="btn btn-ghost" type="submit" name="answer" value="changes">
                      Ask for changes
                    </button>
                  </div>
                </form>
              )
            ) : (
              <p class={`review-done review-${item.status}`}>
                {item.status === "approved" && <Icon name="check" />}
                <span>
                  {item.answered_by} {item.status === "approved" ? "approved this" : "asked for changes"} on {shortDate(item.answered_at)}.{item.status === "changes" && " A new version will be shared here."}
                </span>
              </p>
            )}
          </section>
          {past.length > 0 && (
            <section class="app-card">
              <h2>Versions</h2>
              <ol class="versions">
                <li>
                  <a href={page} aria-current={old ? undefined : "page"}>
                    Version {item.version} <span>Latest</span>
                  </a>
                </li>
                {past.map((v) => (
                  <li>
                    <a href={`${page}?v=${v}`} aria-current={old === v ? "page" : undefined}>
                      Version {v} <span>{shortDate(item.earlier.find((f) => f.version === v)!.created_at)}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </aside>
      </div>
    </Page>,
  );
});

workspaceRoutes.post("/:id/mockups/:itemId", async (c) => {
  const frame = await loadFrame(c);
  const item = frame && (await loadItem(c, frame, "mockup"));
  if (!frame || !item) return c.notFound();
  const form = await c.req.parseBody();
  const words = String(form.body ?? "").trim();
  const approve = form.answer === "approve";
  const page = `/portal/projects/${frame.project.id}/mockups/${item.id}`;
  const pins = approve || words ? 0 : numberPins(await projectMessages(c.env.DB, frame.project.id, [`item:${item.id}`]), item.files).filter((p) => p.m.author === "client").length;
  if (!approve && !words && !pins) return c.redirect(`${page}?err=words#review`, 303);
  const done = await answerMockup(c.env.DB, item, frame.user, { approve, version: Number(form.version), words: words || (pins ? `Asked for changes: see ${pins === 1 ? "the comment" : `the ${pins} comments`} on the screens.` : "") });
  if (!done) return c.redirect(`${page}?err=old#review`, 303);
  tellOwner(c, frame, approve ? "Mockup approved" : "Mockup changes", `${item.title}: ${approve ? "approved" : "changes requested"}${words ? `\n\n${words}` : ""}`);
  return c.redirect(`${page}?ok=${approve ? "approved" : "changes"}`, 303);
});

/* ---------------- Messages ---------------- */

/** One message. Several in a row from the same person share a name and time. */
function Bubble({ m, mine, follows }: { m: ProjectMessage; mine: boolean; follows: boolean }) {
  return (
    <li class={["said", `said-${m.author}`, mine && "said-mine", follows && "said-follows"].filter(Boolean).join(" ")} id={`m${m.id}`} data-id={m.id}>
      <Avatar name={m.author_name} team={m.author === "team"} />
      <div>
        <p class="said-by">
          <strong>{mine ? "You" : m.author_name}</strong> <When at={m.created_at} />
        </p>
        <div class="said-body">
          {m.about && (
            <p class="said-about">{m.topic ? <a href={`/portal/projects/${m.project_id}/about?topic=${encodeURIComponent(m.topic)}`}>{m.about}</a> : m.about}</p>
          )}
          {m.body && <p class="prewrap">{raw(linkify(m.body))}</p>}
          <Attachments files={m.files} base="/portal/files" />
        </div>
      </div>
    </li>
  );
}

const minutes = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60_000;

/** Bubbles for some messages, following on from the one before them. */
function Bubbles({ messages, user, before, firstNew }: { messages: ProjectMessage[]; user: PortalUser; before?: ProjectMessage; firstNew?: ProjectMessage }) {
  return (
    <>
      {messages.map((m, i) => {
        const last = messages[i - 1] ?? before;
        return (
          <>
            {m === firstNew && last && (
              <li class="chat-new">
                <span>New</span>
              </li>
            )}
            <Bubble
              m={m}
              mine={m.user_id === user.id}
              follows={Boolean(last && m !== firstNew && !m.about && last.author === m.author && last.author_name === m.author_name && minutes(last.created_at, m.created_at) < 10)}
            />
          </>
        );
      })}
    </>
  );
}

/** A project's conversation with a box to write in. portal.js asks for new messages while it's open. */
function Chat({ frame, messages, seen, about, error, inbox = false }: { frame: ProjectFrame; messages: ProjectMessage[]; seen: number; about?: Topic | null; error?: string; inbox?: boolean }) {
  const { project, user } = frame;
  const base = `/portal/projects/${project.id}/messages`;
  return (
    <section class="app-card app-flush chat" data-chat={`${base}/new`}>
      {inbox && (
        <header class="chat-top">
          <a class="chat-back" href="/portal/messages" aria-label="All conversations">
            <Icon name="back" />
          </a>
          <h2>{frame.name}</h2>
          <a class="go" href={`/portal/projects/${project.id}`}>
            Open the project
          </a>
        </header>
      )}
      <div class="chat-scroll" tabindex={0} role="region" aria-label="Conversation">
        <ol class="chat-list" aria-live="polite">
          <Bubbles messages={messages} user={user} firstNew={messages.find((m) => m.author === "team" && m.id > seen)} />
        </ol>
        {!messages.length && (
          <div class="chat-none">
            <Icon name="messages" />
            <h2>Talk to the team</h2>
            <p>Questions, ideas and updates about this project. Everyone on your team can read along.</p>
          </div>
        )}
      </div>
      <form method="post" action={base} enctype="multipart/form-data" class="chat-write write">
        <ErrorAlert error={error} />
        {inbox && <input type="hidden" name="from" value="inbox" />}
        {about && (
          <p class="chat-about">
            About <strong>{about.label}</strong>
            <input type="hidden" name="topic" value={about.key} />
          </p>
        )}
        <label>
          <span class="sr-only">Message</span>
          <textarea name="body" rows={2} maxlength={10000} required placeholder="Write a message" data-send />
        </label>
        <div class="write-go">
          <AttachField />
          <button class="btn btn-small" type="submit">
            Send
          </button>
        </div>
      </form>
    </section>
  );
}

workspaceRoutes.get("/:id/messages", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user, org } = frame;
  const db = c.env.DB;
  const [messages, seen, team] = await Promise.all([projectMessages(db, project.id), lastSeen(db, user.id, project.id), listClientUsers(db, user.client_id)]);
  const last = messages.at(-1);
  if (last && last.id > seen) await markSeen(db, user.id, project.id, last.id);
  const about = await findTopic(db, project, c.req.query("topic"));
  return c.html(
    <Page c={c} title="Messages" frame={frame} tab="/messages">
      <div class="app-grid">
        <Chat frame={frame} messages={messages} seen={seen} about={about} error={writeError(c)} />
        <aside class="app-side">
          <People team={team} user={user} org={org} />
          <section class="app-card">
            <h2>Need a change?</h2>
            <p class="card-none">Send a request and you can follow it until it's done.</p>
            <p class="card-go">
              <a class="btn btn-ghost btn-small" href={`/portal/projects/${project.id}#new`}>
                New request
              </a>
            </p>
          </section>
        </aside>
      </div>
    </Page>,
  );
});

/** Messages after the last one on the page, for a conversation that's open. Asking for them reads them. */
workspaceRoutes.get("/:id/messages/new", async (c) => {
  const user = c.get("clientUser")!;
  const db = c.env.DB;
  const id = c.req.param("id");
  const after = Number(c.req.query("after")) || 0;
  // Asked for every few seconds, and nearly always there's nothing: find that out cheaply.
  const newest = await db
    .prepare("SELECT MAX(m.id) AS id FROM projects p LEFT JOIN project_messages m ON m.project_id = p.id WHERE p.id = ? AND p.client_id = ? GROUP BY p.id")
    .bind(id, user.client_id)
    .first<{ id: number | null }>();
  if (!newest) return c.notFound();
  if ((newest.id ?? 0) <= after) return c.body(null, 204);
  const all = await projectMessages(db, id);
  const fresh = all.filter((m) => m.id > after);
  await markSeen(db, user.id, id, newest.id!);
  return c.html(<Bubbles messages={fresh} user={user} before={all[all.length - fresh.length - 1]} />);
});

/** A conversation shown beside the list counts as read once it's really on the screen. */
workspaceRoutes.post("/:id/messages/read", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const upTo = Number((await c.req.parseBody()).to);
  if (Number.isSafeInteger(upTo) && upTo > 0) await markSeen(c.env.DB, frame.user.id, frame.project.id, upTo);
  return c.body(null, 204);
});

workspaceRoutes.post("/:id/messages", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const w = await readWriting(c, project.id);
  const page = w.form.from === "inbox" ? `/portal/messages?p=${project.id}` : `/portal/projects/${project.id}/messages`;
  if ("error" in w) return c.redirect(withQuery(page, { err: w.error }), 303);
  const about = await findTopic(c.env.DB, project, w.form.topic);
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: about?.label, topic: about?.key, body: w.body, uploads: w.uploads });
  tellOwner(c, frame, "New message", w.body, w.uploads.length);
  return c.redirect(page, 303);
});

/** Who's on the project: the team, then the client's own people. */
export function People({ team, user, org }: { team: { id: string; name: string }[]; user: PortalUser; org: string }) {
  return (
    <section class="app-card">
      <div class="card-head">
        <h2>People</h2>
        <a href="/portal/team">{user.role === "owner" ? "Invite" : "See all"}</a>
      </div>
      <ul class="people">
        <li>
          <Avatar name="Built Once" team />
          <span>
            Built Once <small>Project team</small>
          </span>
        </li>
        {team.map((p) => (
          <li>
            <Avatar name={p.name} />
            <span>
              {p.name} <small>{p.id === user.id ? "You" : org}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every project's conversation in a list, with one open beside it. On a phone it's one or the other. */
export async function messagesPage(c: Context<AppEnv>) {
  const user = c.get("clientUser")!;
  const org = clientLabel(user);
  const db = c.env.DB;
  const rows = await conversations(db, user);
  if (rows.length === 1) return c.redirect(`/portal/projects/${rows[0]!.project_id}/messages`, 303);
  const picked = rows.find((r) => r.project_id === c.req.query("p"));
  // With none picked, the one with the latest message shows beside the list on a wide screen.
  const frame = rows.length ? await loadFrame(c, (picked ?? rows[0])!.project_id) : null;
  const [messages, seen] = frame ? await Promise.all([projectMessages(db, frame.project.id), lastSeen(db, user.id, frame.project.id)]) : [[], 0];
  const last = messages.at(-1);
  const unread = last && last.id > seen;
  if (picked && unread) await markSeen(db, user.id, picked.project_id, last.id);
  return c.html(
    <AppLayout c={c} title="Messages">
      <PageTop title="Messages" />
      {frame ? (
        <div class={picked ? "inbox inbox-open" : "inbox"} data-read={!picked && unread ? `/portal/projects/${frame.project.id}/messages/read` : undefined} data-read-to={last?.id}>
          <nav class="app-card app-flush inbox-list" aria-label="Conversations">
            {rows.map((r) => {
              const here = r.project_id === frame.project.id;
              const fresh = here && picked ? 0 : r.unread;
              return (
                <a href={`/portal/messages?p=${r.project_id}`} class={fresh ? "talk-row talk-new" : "talk-row"} aria-current={here ? "page" : undefined}>
                  <strong>{projectName(r.project_name, org)}</strong>
                  <time>{r.last_at && shortDate(r.last_at)}</time>
                  <span>{r.last_body ? `${r.last_author === "team" ? "Built Once" : r.last_name}: ${r.last_body}` : "No messages yet"}</span>
                  {fresh > 0 && <b title={`${fresh} new`}>{fresh}</b>}
                </a>
              );
            })}
          </nav>
          <Chat frame={frame} messages={messages} seen={seen} error={writeError(c)} inbox />
        </div>
      ) : (
        <section class="app-card app-empty">
          <h2>No conversations yet</h2>
          <p>Every project has its own. Start one and you can write to the team right away.</p>
          <a class="btn" href="/portal/projects/new">
            Start a project
          </a>
        </section>
      )}
    </AppLayout>,
  );
}

/* ---------------- The product and its tutorials ---------------- */

workspaceRoutes.get("/:id/product", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, links } = frame;
  const tutorials = await listItems(c.env.DB, project.id, { kind: "tutorial", shared: true });
  return c.html(
    <Page c={c} title="Product and tutorials" frame={frame} tab="/product">
      {links.length ? (
        <ul class="products">
          {links.map((l) => (
            <li class={l.status === "live" ? "product product-live" : "product"}>
              <div>
                <h2>
                  {l.title}
                  <Pill tone={l.status === "live" ? "live" : "info"}>{l.status === "live" ? "Live" : "Preview"}</Pill>
                </h2>
                <p class="product-url">{shortUrl(l.url!)}</p>
                {l.body && <p class="prewrap">{raw(linkify(l.body))}</p>}
              </div>
              <a class="btn" href={l.url!} target="_blank" rel="noopener">
                Open
                <Icon name="link" />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <section class="app-card app-empty">
          <h2>Nothing to open yet</h2>
          <p>During the build you'll get a preview to try, then the finished product at launch.</p>
        </section>
      )}

      <section class="app-card" id="tutorials">
        <h2>Tutorials</h2>
        {tutorials.length ? (
          <ul class="lessons">
            {tutorials.map((t, i) => {
              const cover = t.files.find(isImage);
              return (
                <li>
                  <a href={`/portal/projects/${project.id}/tutorials/${t.id}`} class="lesson">
                    <span class="lesson-cover">
                      {cover ? <img src={`/portal/files/${cover.id}`} alt="" loading="lazy" /> : <b>{i + 1}</b>}
                      {t.url && (
                        <i>
                          <Icon name="tutorial" />
                        </i>
                      )}
                    </span>
                    <strong>{t.title}</strong>
                    <span>{[t.url && "Video", lines(t.body).length > 1 && `${lines(t.body).length} steps`].filter(Boolean).join(" · ") || "Guide"}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p class="card-none">Short videos and step-by-step guides for your team will be here at launch.</p>
        )}
      </section>
    </Page>,
  );
});

workspaceRoutes.get("/:id/tutorials/:itemId", async (c) => {
  const frame = await loadFrame(c);
  const item = frame && (await loadItem(c, frame, "tutorial"));
  if (!frame || !item) return c.notFound();
  const { project } = frame;
  const all = await listItems(c.env.DB, project.id, { kind: "tutorial", shared: true });
  const next = all[all.findIndex((t) => t.id === item.id) + 1];
  const video = videoEmbed(item.url);
  const steps = lines(item.body);
  return c.html(
    <Page c={c} title={item.title} frame={frame} tab="/product">
      <div class="app-grid">
        <section class="app-card tutorial">
          <h2>{item.title}</h2>
          {video && (
            <div class="video">
              <iframe src={video} title={item.title} loading="lazy" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen />
            </div>
          )}
          {item.url && !video && (
            <p>
              <a class="btn" href={item.url} target="_blank" rel="noopener">
                Watch the video
                <Icon name="link" />
              </a>
            </p>
          )}
          {steps.length > 1 ? (
            <ol class="steps">
              {steps.map((s) => (
                <li>
                  <span>{raw(linkify(s))}</span>
                </li>
              ))}
            </ol>
          ) : (
            steps.map((s) => <p>{raw(linkify(s))}</p>)
          )}
          <Pictures item={item} />
          {next && (
            <p class="tutorial-next">
              <a class="go" href={`/portal/projects/${project.id}/tutorials/${next.id}`}>
                Next: {next.title}
              </a>
            </p>
          )}
        </section>
        <aside class="app-side">
          <section class="app-card">
            <h2>Tutorials</h2>
            <ol class="lesson-nav">
              {all.map((t) => (
                <li>
                  <a href={`/portal/projects/${project.id}/tutorials/${t.id}`} aria-current={t.id === item.id ? "page" : undefined}>
                    {t.title}
                  </a>
                </li>
              ))}
            </ol>
          </section>
          <section class="app-card">
            <h2>Stuck on something?</h2>
            <p class="card-none">Ask the team and we'll walk you through it.</p>
            <p class="card-go">
              <a class="btn btn-ghost btn-small" href={`/portal/projects/${project.id}/messages?topic=item:${item.id}`}>
                Ask a question
              </a>
            </p>
          </section>
        </aside>
      </div>
    </Page>,
  );
});

/* ---------------- Files ---------------- */

export async function clientFile(c: Context<AppEnv>) {
  return (await fileResponse(c.env.DB, c.req.param("fileId") ?? "", c.get("clientUser")!.client_id)) ?? c.notFound();
}
