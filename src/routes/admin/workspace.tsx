import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../../env";
import { type ClientUser, absoluteUrl, listClientUsers } from "../../lib/accounts";
import { emailConfigured, sendEmail } from "../../lib/email";
import { getProject, logActivity, touchProject } from "../../lib/services";
import type { ProjectWithClient } from "../../lib/types";
import { formatDate, linkify } from "../../lib/util";
import {
  type ItemKind,
  type ItemInput,
  LINK_STATUSES,
  MAX_FILES,
  MOCKUP_STATUSES,
  type ProjectItem,
  type ProjectMessage,
  addItem,
  deleteItem,
  getItem,
  isImage,
  moveItemUp,
  readUploads,
  sendProjectMessage,
  shareItem,
  shareNote,
  shareRequirements,
  shortUrl,
  updateItem,
  videoEmbed,
  webUrl,
} from "../../lib/workspace";
import { Badge, Empty, back } from "../../views/admin-layout";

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
    <p class="hint">{names} will see this in the portal. Emails start once RESEND_API_KEY is set.</p>
  );
}

/** Emails everyone at the client who can sign in. How many went out. */
async function emailClient(c: Context<AppEnv>, p: ProjectWithClient, subject: string, text: string, path: string): Promise<number> {
  if (!emailConfigured(c.env)) return 0;
  const users = await listClientUsers(c.env.DB, p.client_id);
  const sent = await Promise.all(users.map((u) => sendEmail(c.env, u.email, subject, `${text}\n\n—\nOpen it in your portal:\n${absoluteUrl(c, path)}`)));
  return sent.filter(Boolean).length;
}

const told = (n: number) => (n ? ` ${n === 1 ? "One person" : `${n} people`} emailed.` : "");

const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/* ---------------- Messages ---------------- */

export function MessagesTab({ p, messages, seen, audience }: { p: ProjectWithClient; messages: ProjectMessage[]; seen: number; audience: Audience }) {
  return (
    <div class="grid-wide-left">
      <section class="card">
        <h2>Conversation</h2>
        {messages.length ? (
          <ol class="thread">
            {messages.map((m) => (
              <li class={`thread-msg from-${m.author}`}>
                <div class="thread-meta">
                  <strong>{m.author_name}</strong>
                  <span class="muted small">
                    {m.author === "team" ? "Team" : "Client"} · {when(m.created_at)}
                  </span>
                  {m.author === "client" && m.id > seen && <Badge status="open" label="New" />}
                </div>
                {m.about && <p class="thread-about">{m.about}</p>}
                <p class="thread-body">{raw(linkify(m.body))}</p>
              </li>
            ))}
          </ol>
        ) : (
          <Empty>No messages yet. Write the first one and the client sees it in their portal.</Empty>
        )}
      </section>
      <form method="post" action={`/admin/projects/${p.id}/messages`} class="card stack" id="write">
        <h2>Send a message</h2>
        <label>
          Message
          <textarea name="body" rows={7} required />
        </label>
        <NotifyField {...audience} />
        <button class="btn" type="submit">
          Send message
        </button>
      </form>
    </div>
  );
}

workspaceAdminRoutes.post("/:id/messages", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  const form = await c.req.parseBody();
  const url = `/admin/projects/${p.id}?tab=messages`;
  const body = String(form.body ?? "").trim();
  if (!body) return back(c, url, undefined, "Write a message first.");
  await sendProjectMessage(c.env.DB, { projectId: p.id, author: "team", authorName: `${c.get("settings").business_name} team`, body });
  await logActivity(c.env.DB, p.id, "message", "Message sent to the client");
  const n = form.notify ? await emailClient(c, p, `New message about ${p.name}`, body, `/portal/projects/${p.id}/messages`) : 0;
  return back(c, url, `Message sent.${told(n) || " The client sees it in their portal."}`);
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
    <li class="item">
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
              <a href={`/admin/projects/${p.id}?tab=messages`}>Read what they said</a>
            </span>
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
      <details class="item-edit">
        <summary>{item.kind === "mockup" ? "Edit or add a new version" : "Edit"}</summary>
        <form method="post" action={action} enctype="multipart/form-data" class="stack" data-busy="Saving…">
          <ItemFields kind={item.kind} item={item} />
          {item.kind === "mockup" && item.shared_at && <p class="hint">New files or a new link make a new version, and the client is asked to review it again.</p>}
          {item.kind === "mockup" && item.shared_at && <NotifyField {...audience} />}
          <button class="btn" type="submit">
            Save
          </button>
        </form>
      </details>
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
  if (typeof uploads === "string") return uploads;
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
