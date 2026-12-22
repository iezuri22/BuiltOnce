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
  requestMessages,
  setRequestStatus,
} from "../../lib/portal";
import { logActivity } from "../../lib/services";
import { formatDate, linkify } from "../../lib/util";
import { readUploads, teamUnread } from "../../lib/workspace";
import { AdminLayout, Badge, Empty, Tabs, back } from "../../views/admin-layout";
import { AttachField, Attachments } from "../../views/files";

/** Requests clients send from the portal: changes, bugs and questions about their projects. */
export const requestRoutes = new Hono<AppEnv>();

function when(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}

export function RequestTable({ rows, showClient = true }: { rows: RequestRow[]; showClient?: boolean }) {
  return (
    <table class="table">
      <thead>
        <tr>
          <th>Request</th>
          {showClient && <th>Client · project</th>}
          <th>Status</th>
          <th>Last word</th>
          <th>Updated</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const waiting = r.last_author === "client" && (r.status === "open" || r.status === "in_progress");
          return (
            <tr>
              <td>
                <a href={`/admin/requests/${r.id}`}>{r.title}</a>{" "}
                {r.urgency === "urgent" && r.status !== "done" && r.status !== "declined" && <Badge status="overdue" label="Urgent" />}
                <div class="muted small">
                  {REQUEST_KINDS[r.kind] ?? r.kind}
                  {r.author_name ? ` · ${r.author_name}` : ""}
                  {r.file_count ? ` · ${r.file_count} file${r.file_count === 1 ? "" : "s"}` : ""}
                </div>
              </td>
              {showClient && (
                <td>
                  <a href={`/admin/clients/${r.client_id}`}>{r.client_company || r.client_name}</a>
                  <div class="muted small">
                    <a href={`/admin/projects/${r.project_id}`}>{r.project_name}</a>
                  </div>
                </td>
              )}
              <td>
                <Badge status={r.status} label={REQUEST_STATUSES[r.status] ?? r.status} />
              </td>
              <td>{waiting ? <Badge status="open" label="Needs reply" /> : <span class="muted small">{r.last_author === "team" ? "You" : "Client"}</span>}</td>
              <td class="small">{formatDate(r.updated_at)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

requestRoutes.get("/", async (c) => {
  const q = c.req.query("tab");
  const tab = q === "open" || q === "all" ? q : "waiting";
  const [rows, unread] = await Promise.all([listRequests(c.env.DB, tab), teamUnread(c.env.DB)]);
  return c.html(
    <AdminLayout c={c} title="Inbox">
      <Tabs
        base="/admin/requests"
        current={tab}
        tabs={[
          ["waiting", "Needs reply"],
          ["open", "Open"],
          ["all", "All"],
        ]}
      />
      {tab === "waiting" && unread.length > 0 && (
        <section class="card">
          <h2>New messages</h2>
          <ul class="attention">
            {unread.map((m) => (
              <li class="att-request">
                <a href={`/admin/projects/${m.project_id}?tab=messages`}>
                  {m.author_name}: {m.body}
                </a>
                <span class="muted">
                  {m.project_name} · {formatDate(m.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section class="card">
        <h2>Requests</h2>
        {rows.length ? (
          <RequestTable rows={rows} />
        ) : (
          <Empty>
            {tab === "waiting"
              ? "Nothing waiting on a reply."
              : "Clients send changes and problems from their portal. They show up here."}
          </Empty>
        )}
      </section>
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
      actions={
        <a class="btn btn-ghost" href={`/admin/projects/${r.project_id}`}>
          Open project
        </a>
      }
    >
      <div class="project-head">
        <span>
          <Badge status={r.status} label={REQUEST_STATUSES[r.status] ?? r.status} />
        </span>
        {r.urgency === "urgent" && (
          <span>
            <Badge status="overdue" label="Urgent" />
          </span>
        )}
        <span>{REQUEST_KINDS[r.kind] ?? r.kind}</span>
        <span>
          <a href={`/admin/clients/${r.client_id}`}>{r.client_company || r.client_name}</a> ·{" "}
          <a href={`/admin/projects/${r.project_id}`}>{r.project_name}</a>
        </span>
        <span class="muted">Opened {formatDate(r.created_at)}</span>
        {r.confirmed_at && (
          <span class="muted">
            {r.confirmed_by} confirmed it's done, {formatDate(r.confirmed_at)}
          </span>
        )}
      </div>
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
                      {m.author === "team" ? "Team" : "Client"} · {when(m.created_at)}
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
              <p class="hint">The client sees your reply in their portal. Email notifications start once RESEND_API_KEY is set.</p>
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
