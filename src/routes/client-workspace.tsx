import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { type PortalUser, absoluteUrl, clientLabel, listClientUsers } from "../lib/accounts";
import { notifyOwner } from "../lib/email";
import { getClientProject, intakeNotes, projectName, readBrief } from "../lib/portal";
import { type Feature, PRIORITIES, type Priority, parseStoredRequirements } from "../lib/requirements";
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
export async function loadFrame(c: Context<AppEnv>): Promise<ProjectFrame | null> {
  const user = c.get("clientUser")!;
  const db = c.env.DB;
  const project = await getClientProject(db, user.client_id, c.req.param("id") ?? "");
  if (!project) return null;
  const [waiting, links] = await Promise.all([waitingByProject(db, user), listItems(db, project.id, { kind: "link", shared: true })]);
  const org = clientLabel(user);
  return { user, org, project, name: projectName(project.name, org), waiting: waiting.find((w) => w.project_id === project.id), links };
}

const TABS: [path: string, label: string][] = [
  ["", "Overview"],
  ["/requirements", "Requirements and notes"],
  ["/mockups", "Mockups"],
  ["/messages", "Messages"],
  ["/product", "Product and tutorials"],
];

/** The project's name, its product, and its pages with what's waiting on each. */
export function ProjectTop({ frame, tab, children }: { frame: ProjectFrame; tab: string; children?: any }) {
  const { project, name, waiting, links } = frame;
  const counts: Record<string, [number, string]> = {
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
                <b>
                  {n} {what}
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
  answer: "Answer sent to the team.",
  comment: "Comment sent to the team.",
  approved: "Approved. The team has been told.",
  changes: "Sent. We'll share a new version here.",
};

function Page({ c, title, frame, tab, children }: { c: Context<AppEnv>; title: string; frame: ProjectFrame; tab: string; children: any }) {
  return (
    <AppLayout c={c} title={`${title} · ${frame.name}`} ok={OK[c.req.query("ok") ?? ""]}>
      <ProjectTop frame={frame} tab={tab} />
      {children}
    </AppLayout>
  );
}

/** Tells the owner by email that a client wrote. Everything also shows in admin. */
function tellOwner(c: Context<AppEnv>, frame: ProjectFrame, subject: string, body: string, files = 0) {
  const words = [body, files > 0 && `${files === 1 ? "1 file" : `${files} files`} attached.`].filter(Boolean).join("\n\n");
  c.executionCtx.waitUntil(
    notifyOwner(c.env, `${subject}: ${frame.project.name}`, `${frame.user.name} (${frame.org}) wrote:\n\n${words}\n\nReply: ${absoluteUrl(c, `/admin/projects/${frame.project.id}?tab=messages`)}`),
  );
}

/* ---------------- Comments and attachments ---------------- */

const WRITE_ERRORS: Record<string, string> = { empty: "Write a few words or attach a file before sending.", ...UPLOAD_PROBLEMS };
const writeError = (c: Context<AppEnv>) => WRITE_ERRORS[c.req.query("err") ?? ""];

/** The words and files someone sent, or the code for what's wrong with them. */
async function readWriting(c: Context<AppEnv>, projectId: string): Promise<{ form: Record<string, unknown>; body: string; uploads: Upload[] } | { form: Record<string, unknown>; error: string }> {
  const form = (await c.req.parseBody({ all: true })) as Record<string, unknown>;
  const body = typeof form.body === "string" ? form.body.trim() : "";
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return { form, error: uploads.code };
  if (!body && !uploads.length) return { form, error: "empty" };
  if (!(await clientRoom(c.env.DB, projectId, uploads))) return { form, error: "full" };
  return { form, body, uploads };
}

/** Adds something to an address that may already have a query or a place on the page. */
function withQuery(path: string, query: Record<string, string>): string {
  const u = new URL(path, "http://x");
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  return u.pathname + u.search + u.hash;
}

/** A thread about one thing, with a box to add to it. */
function Comments({ frame, topic, messages, placeholder, error }: { frame: ProjectFrame; topic: string; messages: ProjectMessage[]; placeholder: string; error?: string }) {
  return (
    <div class="talk">
      {messages.length > 0 && (
        <ol class="comments">
          {messages.map((m) => (
            <li>
              <Avatar name={m.author_name} team={m.author === "team"} />
              <div>
                <p>
                  <strong>{m.user_id === frame.user.id ? "You" : m.author_name}</strong> <When at={m.created_at} />
                </p>
                {m.body && <p class="prewrap">{raw(linkify(m.body))}</p>}
                <Attachments files={m.files} base="/portal/files" />
              </div>
            </li>
          ))}
        </ol>
      )}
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
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: topic.label, topic: topic.key, body: w.body, uploads: w.uploads });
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
async function readTopics(c: Context<AppEnv>, frame: ProjectFrame, topics: string[]): Promise<number> {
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

/** A requirement in the list: its name and one line, with what's inside. */
function RequirementRow({ frame, f, n, count }: { frame: ProjectFrame; f: Feature; n: number; count: TopicCount | undefined }) {
  return (
    <li>
      <a href={`/portal/projects/${frame.project.id}/requirements/${f.id}`} class="reqm">
        <i aria-hidden="true">{n}</i>
        <span class="reqm-text">
          <strong>{f.title}</strong>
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
            </span>
          )}
          {count && count.fresh > 0 && <Pill tone="action">New</Pill>}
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
  const [notes, messages, intake, counts, noteFiles] = await Promise.all([
    sharedNotes(db, project.id),
    projectMessages(db, project.id, here),
    intakeNotes(db, project.id).all<Note>(),
    topicCounts(db, project.id, "team", seen),
    projectFiles(db, project.id, "note"),
  ]);
  const req = parseStoredRequirements(project.shared_requirements_json);
  const on = (topic: string) => messages.filter((m) => m.topic === topic);
  const answers = (q: string) => messages.filter((m) => m.topic === "question" && m.author === "client" && m.about === aboutKey(q));
  const err = writeError(c);
  const errOn = c.req.query("on") ?? "";
  // The note someone just wrote on, or came to read, is the one that's open.
  const openNote = errOn.startsWith("note:") ? errOn.slice(5) : (c.req.query("note") ?? notes[0]?.id);
  const ordered = req ? PRIORITIES.flatMap((level) => req.features.filter((f) => f.priority === level)) : [];
  return c.html(
    <Page c={c} title="Requirements and notes" frame={frame} tab="/requirements">
      <div class="app-grid">
        <div class="app-col">
          <section class="app-card spec">
            <div class="card-head">
              <h2>Requirements</h2>
              {project.requirements_shared_at && <span class="card-note">Updated {shortDate(project.requirements_shared_at)}</span>}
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
                <span class="card-note">Open any item for its details, files and comments</span>
              </div>
              {PRIORITIES.map((level) => {
                const features = ordered.filter((f) => f.priority === level);
                return features.length ? (
                  <>
                    <h3 class="reqm-level">{PRIORITY_NAMES[level]}</h3>
                    <ul class="reqm-list">
                      {features.map((f) => (
                        <RequirementRow frame={frame} f={f} n={ordered.indexOf(f) + 1} count={counts.get(`req:${f.id}`)} />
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
                          <time datetime={n.created_at}>{shortDate(n.created_at)}</time>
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

/** One requirement in full: the write-up, how we'll know it's finished, files, and comments. */
workspaceRoutes.get("/:id/requirements/:reqId", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project } = frame;
  const db = c.env.DB;
  const req = parseStoredRequirements(project.shared_requirements_json);
  const ordered = req ? PRIORITIES.flatMap((level) => req.features.filter((f) => f.priority === level)) : [];
  const at = ordered.findIndex((f) => f.id === c.req.param("reqId"));
  const f = ordered[at];
  if (!f) return c.notFound();
  const topic = `req:${f.id}`;
  await readTopics(c, frame, [topic]);
  const [messages, files] = await Promise.all([projectMessages(db, project.id, [topic]), projectFiles(db, project.id, "requirement")]);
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
            <Pill tone={f.priority === "must" ? "action" : f.priority === "should" ? "info" : "quiet"}>{PRIORITY_NAMES[f.priority]}</Pill>
            {f.detail && <p class="spec-lead">{f.detail}</p>}
            {f.description && <div class="rich">{raw(renderMarkdown(f.description, { breaks: true }))}</div>}
            {f.done.length > 0 && (
              <section>
                <h3>Finished when</h3>
                <ul class="ticks">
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

function Screens({ item }: { item: ProjectItem }) {
  const images = item.files.filter(isImage);
  const others = item.files.filter((f) => !isImage(f));
  return (
    <>
      {images.map((f, i) => (
        <a class="screen" href={`/portal/files/${f.id}`} target="_blank" rel="noopener">
          <img src={`/portal/files/${f.id}`} alt={images.length > 1 ? `${item.title}, screen ${i + 1} of ${images.length}` : item.title} loading={i ? "lazy" : undefined} />
        </a>
      ))}
      {others.length > 0 && (
        <ul class="file-list">
          {others.map((f) => (
            <li>
              <a href={`/portal/files/${f.id}`} target="_blank" rel="noopener">
                <Icon name="file" />
                <span>{f.name}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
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
  return c.html(
    <Page c={c} title={item.title} frame={frame} tab="/mockups">
      <div class="app-grid mock-view">
        <div class="app-col">
          <section class="app-card screens">
            <Screens item={item} />
            {item.url && !item.files.length && (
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
            <Comments frame={frame} topic={topic} messages={comments} placeholder="Ask a question or attach an example" error={writeError(c)} />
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
              <form method="post" action={`/portal/projects/${project.id}/mockups/${item.id}`} class="stack">
                <ErrorAlert error={err} />
                <input type="hidden" name="version" value={String(item.version)} />
                <label>
                  Feedback
                  <textarea name="body" rows={4} placeholder="Optional if you approve" />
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
            ) : (
              <p class={`review-done review-${item.status}`}>
                {item.status === "approved" && <Icon name="check" />}
                <span>
                  {item.answered_by} {item.status === "approved" ? "approved this" : "asked for changes"} on {shortDate(item.answered_at)}.{item.status === "changes" && " A new version will be shared here."}
                </span>
              </p>
            )}
          </section>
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
  if (!approve && !words) return c.redirect(`${page}?err=words#review`, 303);
  const done = await answerMockup(c.env.DB, item, frame.user, { approve, version: Number(form.version), words });
  if (!done) return c.redirect(`${page}?err=old#review`, 303);
  tellOwner(c, frame, approve ? "Mockup approved" : "Mockup changes", `${item.title}: ${approve ? "approved" : "changes requested"}${words ? `\n\n${words}` : ""}`);
  return c.redirect(`${page}?ok=${approve ? "approved" : "changes"}`, 303);
});

/* ---------------- Messages ---------------- */

/** One message. Several in a row from the same person share a name and time. */
function Bubble({ m, mine, follows }: { m: ProjectMessage; mine: boolean; follows: boolean }) {
  return (
    <li class={["said", `said-${m.author}`, mine && "said-mine", follows && "said-follows"].filter(Boolean).join(" ")}>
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

workspaceRoutes.get("/:id/messages", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user, org } = frame;
  const db = c.env.DB;
  const [messages, seen, team] = await Promise.all([projectMessages(db, project.id), lastSeen(db, user.id, project.id), listClientUsers(db, user.client_id)]);
  const last = messages.at(-1);
  if (last && last.id > seen) await markSeen(db, user.id, project.id, last.id);
  const firstNew = messages.find((m) => m.author === "team" && m.id > seen);
  const about: Topic | null = await findTopic(db, project, c.req.query("topic"));
  const err = writeError(c);
  return c.html(
    <Page c={c} title="Messages" frame={frame} tab="/messages">
      <div class="app-grid">
        <section class="app-card app-flush chat">
          <div class="chat-scroll" tabindex={0} role="region" aria-label="Conversation">
            {messages.length ? (
              <ol class="chat-list">
                {messages.map((m, i) => {
                  const before = messages[i - 1];
                  return (
                    <>
                      {m === firstNew && i > 0 && (
                        <li class="chat-new">
                          <span>New</span>
                        </li>
                      )}
                      <Bubble
                        m={m}
                        mine={m.user_id === user.id}
                        follows={Boolean(before && m !== firstNew && !m.about && before.author === m.author && before.author_name === m.author_name && minutes(before.created_at, m.created_at) < 10)}
                      />
                    </>
                  );
                })}
              </ol>
            ) : (
              <div class="chat-none">
                <Icon name="messages" />
                <h2>Talk to the team</h2>
                <p>Questions, ideas and updates about this project. Everyone on your team can read along.</p>
              </div>
            )}
          </div>
          <form method="post" action={`/portal/projects/${project.id}/messages`} enctype="multipart/form-data" class="chat-write write">
            <ErrorAlert error={err} />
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

workspaceRoutes.post("/:id/messages", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, user } = frame;
  const page = `/portal/projects/${project.id}/messages`;
  const w = await readWriting(c, project.id);
  if ("error" in w) return c.redirect(`${page}?err=${w.error}`, 303);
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

/** Every project's conversation in one list. With one project, straight to it. */
export async function messagesPage(c: Context<AppEnv>) {
  const user = c.get("clientUser")!;
  const org = clientLabel(user);
  const rows = await conversations(c.env.DB, user);
  if (rows.length === 1) return c.redirect(`/portal/projects/${rows[0]!.project_id}/messages`, 303);
  return c.html(
    <AppLayout c={c} title="Messages">
      <PageTop title="Messages" sub="One conversation for each project. Everyone on your team can read along." />
      <section class="app-card app-flush">
        {rows.length ? (
          <ul class="req-list">
            {rows.map((r) => (
              <li>
                <a href={`/portal/projects/${r.project_id}/messages`} class={r.unread ? "req req-reply" : "req"}>
                  <span class="req-main">
                    <strong>{projectName(r.project_name, org)}</strong>
                    <span class="req-last">{r.last_body ? `${r.last_author === "team" ? "Built Once" : r.last_name}: ${r.last_body}` : "No messages yet"}</span>
                    {r.last_at && <span class="req-meta">{shortDate(r.last_at)}</span>}
                  </span>
                  {r.unread > 0 && <Pill tone="action">{r.unread} new</Pill>}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p class="card-none">
            Messages belong to a project. <a href="/portal/projects/new">Start one</a> first.
          </p>
        )}
      </section>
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
          <Screens item={item} />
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
