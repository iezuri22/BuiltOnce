import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { type PortalUser, absoluteUrl, clientLabel, listClientUsers } from "../lib/accounts";
import { notifyOwner } from "../lib/email";
import { getClientProject, intakeNotes, projectName, readBrief } from "../lib/portal";
import { type Priority, parseStoredRequirements } from "../lib/requirements";
import type { Note, ProjectWithClient } from "../lib/types";
import { linkify, lines, renderMarkdown } from "../lib/util";
import {
  MOCKUP_STATUSES,
  type ProjectItem,
  type ProjectMessage,
  type ProjectWaiting,
  answerMockup,
  conversations,
  fileResponse,
  getItem,
  isImage,
  lastSeen,
  listItems,
  markSeen,
  projectMessages,
  sendProjectMessage,
  sharedNotes,
  shortUrl,
  videoEmbed,
  waitingByProject,
} from "../lib/workspace";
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
function tellOwner(c: Context<AppEnv>, frame: ProjectFrame, subject: string, body: string) {
  c.executionCtx.waitUntil(
    notifyOwner(c.env, `${subject}: ${frame.project.name}`, `${frame.user.name} (${frame.org}) wrote:\n\n${body}\n\nReply: ${absoluteUrl(c, `/admin/projects/${frame.project.id}?tab=messages`)}`),
  );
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

workspaceRoutes.get("/:id/requirements", async (c) => {
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project } = frame;
  const db = c.env.DB;
  const [notes, messages, intake] = await Promise.all([
    sharedNotes(db, project.id),
    projectMessages(db, project.id),
    intakeNotes(db, project.id).all<Note>(),
  ]);
  const req = parseStoredRequirements(project.shared_requirements_json);
  const answers = (q: string) => messages.filter((m) => m.author === "client" && m.about === aboutKey(q));
  const err = c.req.query("err") === "empty" ? "Write a few words before sending." : undefined;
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
                {(["must", "should", "could"] as const).map((level) => {
                  const features = req.features.filter((f) => f.priority === level);
                  return features.length ? (
                    <div class="spec-row">
                      <h3>{PRIORITY_NAMES[level]}</h3>
                      <ul class="spec-features">
                        {features.map((f) => (
                          <li>
                            <strong>{f.title}</strong>
                            {f.detail && <span>{f.detail}</span>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null;
                })}
                <SpecRow label="Connects to" items={req.integrations} />
              </>
            ) : (
              <p class="card-none">We'll write up what you need after we've talked: the goals, who uses it, and every feature in order of priority. You'll read it here.</p>
            )}
          </section>

          {req && req.questions.length > 0 && (
            <section class="app-card app-flush" id="questions">
              <h2>Questions for you</h2>
              <ErrorAlert error={err} />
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
                          <p class="ask-said prewrap">
                            <strong>{m.author_name}</strong> {m.body}
                          </p>
                        ))}
                        <form method="post" action={`/portal/projects/${project.id}/questions`}>
                          <input type="hidden" name="q" value={q} />
                          <label>
                            <span class="sr-only">Your answer</span>
                            <textarea name="body" rows={2} required placeholder={said.length ? "Add to your answer" : "Your answer"} />
                          </label>
                          <button class="btn btn-small" type="submit">
                            Send answer
                          </button>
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
                {notes.map((n, i) => (
                  <li>
                    <details class="note" open={i === 0}>
                      <summary>
                        <span class="note-kind">{NOTE_KINDS[n.kind] ?? "Note"}</span>
                        <strong>{n.title || `${NOTE_KINDS[n.kind] ?? "Note"} notes`}</strong>
                        <time datetime={n.created_at}>{shortDate(n.created_at)}</time>
                      </summary>
                      <div class="note-text">{raw(renderMarkdown(n.body, { breaks: true }))}</div>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              <p class="card-none">Notes from our calls and meetings will be kept here.</p>
            )}
          </section>
        </div>
        <aside class="app-side">
          {(intake.results ?? []).map((n) => (
            <AskedFor note={n} />
          ))}
          <section class="app-card">
            <h2>Something missing?</h2>
            <p class="card-none">Tell us and we'll update the requirements.</p>
            <p class="card-go">
              <a class="btn btn-ghost btn-small" href={`/portal/projects/${project.id}/messages`}>
                Send a message
              </a>
            </p>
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
  const form = await c.req.parseBody();
  const body = String(form.body ?? "").trim();
  const question = parseStoredRequirements(project.shared_requirements_json)?.questions.find((q) => q === form.q);
  const page = `/portal/projects/${project.id}/requirements`;
  if (!question || !body) return c.redirect(`${page}?err=empty#questions`, 303);
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: aboutKey(question), body });
  tellOwner(c, frame, "Question answered", `${question}\n\n${body}`);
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
  const comments = (await projectMessages(c.env.DB, project.id)).filter((m) => m.about === aboutKey(item.title));
  const err = { empty: "Tell us what to change.", old: "There's a newer version. Have a look before you answer." }[c.req.query("err") ?? ""];
  return c.html(
    <Page c={c} title={item.title} frame={frame} tab="/mockups">
      <div class="app-grid mock-view">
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
                  Comments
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
          {comments.length > 0 && (
            <section class="app-card">
              <h2>Comments</h2>
              <ol class="comments">
                {comments.map((m) => (
                  <li>
                    <Avatar name={m.author_name} team={m.author === "team"} />
                    <div>
                      <p>
                        <strong>{m.author_name}</strong> <When at={m.created_at} />
                      </p>
                      <p class="prewrap">{raw(linkify(m.body))}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <a class="go" href={`/portal/projects/${project.id}/messages?about=${item.id}`}>
                Reply in messages
              </a>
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
  if (!approve && !words) return c.redirect(`${page}?err=empty#review`, 303);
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
          {m.about && <p class="said-about">{m.about}</p>}
          <p class="prewrap">{raw(linkify(m.body))}</p>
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
  const about = c.req.query("about") ? await getItem(db, project.id, c.req.query("about")!) : null;
  const err = c.req.query("err") === "empty" ? "Write a few words before sending." : undefined;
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
          <form method="post" action={`/portal/projects/${project.id}/messages`} class="chat-write">
            <ErrorAlert error={err} />
            {about?.shared_at && (
              <p class="chat-about">
                About <strong>{about.title}</strong>
                <input type="hidden" name="about" value={about.id} />
              </p>
            )}
            <label>
              <span class="sr-only">Message</span>
              <textarea name="body" rows={2} required placeholder="Write a message" data-send />
            </label>
            <button class="btn" type="submit">
              Send
            </button>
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
  const form = await c.req.parseBody();
  const body = String(form.body ?? "").trim();
  const page = `/portal/projects/${project.id}/messages`;
  if (!body) return c.redirect(`${page}?err=empty`, 303);
  const about = typeof form.about === "string" && form.about ? await getItem(c.env.DB, project.id, form.about) : null;
  await sendProjectMessage(c.env.DB, { projectId: project.id, author: "client", userId: user.id, authorName: user.name, about: about?.shared_at ? about.title : null, body });
  tellOwner(c, frame, "New message", body);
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
              <a class="btn btn-ghost btn-small" href={`/portal/projects/${project.id}/messages?about=${item.id}`}>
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
