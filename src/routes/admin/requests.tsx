import { Hono } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../../env";
import { absoluteUrl } from "../../lib/accounts";
import { emailConfigured, sendEmail } from "../../lib/email";
import {
  REQUEST_KINDS,
  REQUEST_STATUSES,
  type RequestRow,
  addRequestMessage,
  getRequest,
  isRequestStatus,
  listRequests,
  projectName,
  requestMessages,
  setRequestStatus,
} from "../../lib/portal";
import { logActivity } from "../../lib/services";
import { formatDate, formatMoment, linkify, todayIso } from "../../lib/util";
import { readUploads, teamUnread } from "../../lib/workspace";
import { AdminLayout, Badge, Empty, Section, back, toneOf } from "../../views/admin-layout";
import { Age } from "../../views/tasks";
import { AttachField, Attachments } from "../../views/files";

/** Requests clients send from the portal: changes, bugs and questions about their projects. */
export const requestRoutes = new Hono<AppEnv>();

export function RequestTable({ rows, showClient = true }: { rows: RequestRow[]; showClient?: boolean }) {
  const today = todayIso();
  return (
    <div class="sheet">
      <table class="table requests">
        <thead>
          <tr>
            <th>Request</th>
            {showClient && <th>Project</th>}
            <th>Type</th>
            <th>Status</th>
            <th>Last word</th>
            <th>
              <span class="sr">Open it</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const open = r.status === "open" || r.status === "in_progress";
            const waiting = open && r.last_author === "client";
            const urgent = open && r.urgency === "urgent";
            return (
              <tr class={urgent && waiting ? "row-late" : waiting ? "t-violet" : open ? "row-later" : "row-none"}>
                <td class="col-main">
                  <a href={`/admin/requests/${r.id}`}>{r.title}</a>
                  <small>{[r.author_name, r.file_count ? `${r.file_count} file${r.file_count === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ")}</small>
                </td>
                {showClient && (
                  <td>
                    <a class={`proj t-${toneOf(r.project_name)}`} href={`/admin/projects/${r.project_id}`}>
                      {projectName(r.project_name, r.client_company || r.client_name)}
                    </a>
                    <small>{r.client_company || r.client_name}</small>
                  </td>
                )}
                <td>{REQUEST_KINDS[r.kind] ?? r.kind}</td>
                <td>
                  <span class="chips">
                    <Badge status={r.status} label={REQUEST_STATUSES[r.status] ?? r.status} />
                    {urgent && <Badge status="overdue" label="Urgent" />}
                  </span>
                </td>
                <td>
                  {r.last_author === "team" ? "Our team" : "Client"}
                  <small>
                    <Age since={r.updated_at} today={today} />
                  </small>
                </td>
                <td class="col-act">
                  <a class={waiting ? "act act-go" : "act act-quiet"} href={`/admin/requests/${r.id}`} aria-label={`${waiting ? "Reply to" : "Open"} ${r.title}`}>
                    {waiting ? "Reply" : "Open"}
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

requestRoutes.get("/", async (c) => {
  const q = c.req.query("tab");
  const tab = q === "open" || q === "all" ? q : "waiting";
  const [all, unread] = await Promise.all([listRequests(c.env.DB, "all"), teamUnread(c.env.DB)]);
  const open = all.filter((r) => r.status === "open" || r.status === "in_progress");
  const waiting = open.filter((r) => r.last_author === "client");
  const rows = tab === "all" ? all : tab === "open" ? open : waiting;
  const today = todayIso();
  const pill = (key: string, label: string, n: number) => (
    <a href={`/admin/requests?tab=${key}`} class={tab === key ? "active" : ""} aria-current={tab === key ? "true" : undefined}>
      {label}
      <b>{n}</b>
    </a>
  );
  const replies = waiting.length + unread.length;
  return c.html(
    <AdminLayout c={c} title="Inbox" sub={replies ? `${replies} waiting for a reply` : "Everything has a reply"}>
      <nav class="filters" aria-label="Show">
        {pill("waiting", "Needs a reply", replies)}
        {pill("open", "Open requests", open.length)}
        {pill("all", "All requests", all.length)}
      </nav>
      {tab === "waiting" && unread.length > 0 && (
        <Section title="Messages" count={unread.length} tone="violet">
          <div class="sheet">
            <table class="table attention">
              <thead>
                <tr>
                  <th>Message</th>
                  <th>Project</th>
                  <th>New</th>
                  <th>Waiting</th>
                  <th>
                    <span class="sr">Open it</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {unread.map((m) => (
                  <tr class="t-violet">
                    <td class="col-main">
                      <a href={`/admin/projects/${m.project_id}?tab=messages`}>{m.author_name}</a>
                      <span class="row-detail">{m.body}</span>
                    </td>
                    <td>
                      <a class={`proj t-${toneOf(m.project_name)}`} href={`/admin/projects/${m.project_id}`}>
                        {projectName(m.project_name, m.client_company || m.client_name)}
                      </a>
                    </td>
                    <td>{m.unread}</td>
                    <td>
                      <Age since={m.created_at} today={today} />
                    </td>
                    <td class="col-act">
                      <a class="act act-go" href={`/admin/projects/${m.project_id}?tab=messages`} tabindex={-1} aria-hidden="true">
                        Reply
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {(rows.length > 0 || !(tab === "waiting" && unread.length > 0)) && (
        <Section title="Requests" count={rows.length} tone={tab === "waiting" && rows.length ? "violet" : undefined}>
          {rows.length ? <RequestTable rows={rows} /> : <Empty>{tab === "waiting" ? "Nothing waiting on a reply." : "Clients send changes and problems from their portal. They show up here."}</Empty>}
        </Section>
      )}
    </AdminLayout>,
  );
});

requestRoutes.get("/:id", async (c) => {
  const db = c.env.DB;
  const r = await getRequest(db, c.req.param("id"));
  if (!r) return c.notFound();
  const messages = await requestMessages(db, r);
  const author = r.user_id ? await db.prepare("SELECT email FROM client_users WHERE id = ?").bind(r.user_id).first<{ email: string }>() : null;
  const canEmail = emailConfigured(c.env) && Boolean(author?.email);
  return c.html(
    <AdminLayout
      c={c}
      title={r.title}
      crumbs={["/admin/requests", "Inbox"]}
      heading={
        <div class="page-heading">
          <h1>{r.title}</h1>
          <Badge status={r.status} label={REQUEST_STATUSES[r.status] ?? r.status} />
          {r.urgency === "urgent" && <Badge status="overdue" label="Urgent" />}
        </div>
      }
      sub={
        <span class="project-head">
          <span>{REQUEST_KINDS[r.kind] ?? r.kind}</span>
          <a href={`/admin/clients/${r.client_id}`}>{r.client_company || r.client_name}</a>
          <a href={`/admin/projects/${r.project_id}`}>{projectName(r.project_name, r.client_company || r.client_name)}</a>
          <span>Opened {formatDate(r.created_at)}</span>
          {r.confirmed_at && (
            <span>
              {r.confirmed_by} confirmed it's done, {formatDate(r.confirmed_at)}
            </span>
          )}
        </span>
      }
      actions={
        <a class="btn btn-ghost" href={`/admin/projects/${r.project_id}`}>
          Open the project
        </a>
      }
    >
      <div class="grid-wide-left">
        <div class="stack">
          <section class="card">
            <h2>Conversation</h2>
            <ol class="thread">
              {messages.map((m) => (
                <li class={`thread-msg from-${m.author}`}>
                  <div class="thread-meta">
                    <strong>{m.author_name}</strong>
                    <span class="muted small">
                      {m.author === "team" ? "Team" : "Client"} · {formatMoment(m.created_at)}
                    </span>
                  </div>
                  {m.body && <p class="thread-body">{raw(linkify(m.body))}</p>}
                  <Attachments files={m.files} base="/admin/files" />
                </li>
              ))}
            </ol>
          </section>
          <form method="post" action={`/admin/requests/${r.id}/reply`} enctype="multipart/form-data" class="card stack" data-busy="Sending…">
            <h2>Reply</h2>
            <label>
              Message
              <textarea name="body" rows={5} maxlength={10000} required />
            </label>
            <AttachField />
            <div class="row">
              <label>
                Status after replying
                <select name="status">
                  {Object.entries(REQUEST_STATUSES).map(([k, label]) => (
                    <option value={k} selected={k === (r.status === "open" ? "in_progress" : r.status)}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {canEmail ? (
              <label class="check">
                <input type="checkbox" name="notify" value="1" checked /> Email {author!.email} a copy
              </label>
            ) : (
              <p class="hint">The client sees your reply in their portal. Email isn't connected yet.</p>
            )}
            <div>
              <button class="btn" type="submit">
                Send reply
              </button>
            </div>
          </form>
        </div>
        <form method="post" action={`/admin/requests/${r.id}/status`} class="card stack">
          <h2>Status</h2>
          <label>
            Status
            <select name="status">
              {Object.entries(REQUEST_STATUSES).map(([k, label]) => (
                <option value={k} selected={k === r.status}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p class="hint">Changing the status alone doesn't message the client. They see it on the request in their portal. When it's done, they're asked to check it.</p>
          <button class="btn btn-ghost" type="submit">
            Update status
          </button>
        </form>
      </div>
    </AdminLayout>,
  );
});

requestRoutes.post("/:id/reply", async (c) => {
  const db = c.env.DB;
  const r = await getRequest(db, c.req.param("id"));
  if (!r) return c.notFound();
  const form = await c.req.parseBody({ all: true });
  const body = typeof form.body === "string" ? form.body.trim().slice(0, 10000) : "";
  const uploads = await readUploads(form.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, `/admin/requests/${r.id}`, undefined, uploads.text);
  if (!body && !uploads.length) return back(c, `/admin/requests/${r.id}`, undefined, "Write a message or attach a file first.");
  const status = isRequestStatus(form.status) ? form.status : r.status;
  const s = c.get("settings");
  await addRequestMessage(db, r, { author: "team", authorName: `${s.business_name} team`, body, status, uploads });
  await logActivity(db, r.project_id, "request", `Replied to “${r.title}”`);
  let emailed = false;
  if (form.notify && r.user_id) {
    const author = await db.prepare("SELECT email FROM client_users WHERE id = ?").bind(r.user_id).first<{ email: string }>();
    if (author)
      emailed = await sendEmail(
        c.env,
        author.email,
        `Re: ${r.title}`,
        `${body || "We sent you a file."}\n\n—\nReply or see the full conversation in your portal:\n${absoluteUrl(c, `/portal/requests/${r.id}`)}`,
      );
  }
  return back(c, `/admin/requests/${r.id}`, emailed ? "Reply sent and emailed." : "Reply sent. The client sees it in their portal.");
});

requestRoutes.post("/:id/status", async (c) => {
  const db = c.env.DB;
  const r = await getRequest(db, c.req.param("id"));
  if (!r) return c.notFound();
  const form = await c.req.parseBody();
  if (!isRequestStatus(form.status)) return back(c, `/admin/requests/${r.id}`, undefined, "Pick a status.");
  await setRequestStatus(db, r.id, form.status).run();
  return back(c, `/admin/requests/${r.id}`, "Status updated.");
});
