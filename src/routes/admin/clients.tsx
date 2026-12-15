import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { CLIENT_ROLES, absoluteUrl, createLink, emailTaken, isClientRole, listClientUsers, normalizeEmail, pendingInvites } from "../../lib/accounts";
import { sendEmail } from "../../lib/email";
import { logActivity } from "../../lib/services";
import type { Client, Payment, Project } from "../../lib/types";
import { formatDate, formatMoney, isEmail, nowIso } from "../../lib/util";
import { AdminLayout, Badge, CopyField, Empty, back } from "../../views/admin-layout";

export const clientRoutes = new Hono<AppEnv>();

clientRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.*,
       (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count,
       (SELECT COALESCE(SUM(pay.amount_cents),0) FROM payments pay JOIN projects p ON p.id = pay.project_id WHERE p.client_id = c.id) AS lifetime_cents,
       (SELECT COUNT(*) FROM maintenance_plans m JOIN projects p ON p.id = m.project_id WHERE p.client_id = c.id AND m.status IN ('active','past_due')) AS active_plans,
       (SELECT COUNT(*) FROM client_users u WHERE u.client_id = c.id) AS portal_users
     FROM clients c ORDER BY c.updated_at DESC`,
  ).all<Client & { project_count: number; lifetime_cents: number; active_plans: number; portal_users: number }>();
  const rows = results ?? [];
  return c.html(
    <AdminLayout
      c={c}
      title="Clients"
      actions={
        <a class="btn" href="/admin/projects/new">
          New project
        </a>
      }
    >
      <section class="card">
        {rows.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Contact</th>
                <th class="num">Projects</th>
                <th class="num">Lifetime value</th>
                <th>Maintenance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((cl) => (
                <tr>
                  <td>
                    <a href={`/admin/clients/${cl.id}`}>{cl.name}</a>
                    {cl.company && <div class="muted small">{cl.company}</div>}
                  </td>
                  <td class="small">
                    {cl.email && <a href={`mailto:${cl.email}`}>{cl.email}</a>}
                    {cl.phone && <div class="muted">{cl.phone}</div>}
                    <div class="muted">{cl.portal_users ? `${cl.portal_users} in portal` : "No portal access"}</div>
                  </td>
                  <td class="num">{cl.project_count}</td>
                  <td class="num">{cl.lifetime_cents ? formatMoney(cl.lifetime_cents) : "—"}</td>
                  <td>{cl.active_plans ? <Badge status="active" label={`${cl.active_plans} active`} /> : <span class="muted small">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Clients appear here when someone signs up through Start a project, or when you add a project.</Empty>
        )}
      </section>
    </AdminLayout>,
  );
});

interface ShownLink {
  label: string;
  link: string;
  emailed: boolean;
}

async function clientPage(c: Context<AppEnv>, id: string, shown?: ShownLink) {
  const db = c.env.DB;
  const cl = await db.prepare("SELECT * FROM clients WHERE id = ?").bind(id).first<Client>();
  if (!cl) return null;
  const [projectsR, paymentsR, othersR] = await db.batch([
    db.prepare("SELECT * FROM projects WHERE client_id = ? ORDER BY created_at DESC").bind(cl.id),
    db.prepare("SELECT pay.* FROM payments pay JOIN projects p ON p.id = pay.project_id WHERE p.client_id = ? ORDER BY pay.paid_at DESC").bind(cl.id),
    db.prepare("SELECT id, name, company, email FROM clients WHERE id != ? ORDER BY lower(COALESCE(company, name))").bind(cl.id),
  ]);
  const projects = (projectsR.results ?? []) as Project[];
  const payments = (paymentsR.results ?? []) as Payment[];
  const others = (othersR.results ?? []) as Pick<Client, "id" | "name" | "company" | "email">[];
  const [users, invites] = await Promise.all([listClientUsers(db, cl.id), pendingInvites(db, cl.id)]);
  const base = `/admin/clients/${cl.id}`;
  return (
    <AdminLayout
      c={c}
      title={cl.name}
      actions={
        <a class="btn" href={`/admin/projects/new?client=${cl.id}`}>
          New project for {cl.name.split(" ")[0]}
        </a>
      }
    >
      <div class="grid-2">
        <div class="stack">
          <form method="post" action={base} class="card stack">
            <h2>Contact</h2>
            <div class="row">
              <label>
                Name
                <input name="name" value={cl.name} required />
              </label>
              <label>
                Company
                <input name="company" value={cl.company ?? ""} />
              </label>
            </div>
            <div class="row">
              <label>
                Email
                <input name="email" type="email" value={cl.email ?? ""} />
              </label>
              <label>
                Phone
                <input name="phone" value={cl.phone ?? ""} />
              </label>
            </div>
            <label>
              Website
              <input name="website" value={cl.website ?? ""} />
            </label>
            <label>
              Notes
              <textarea name="notes" rows={4}>
                {cl.notes ?? ""}
              </textarea>
            </label>
            <p class="muted small">
              Source: {cl.source ?? "—"} · added {formatDate(cl.created_at)}
            </p>
            <button class="btn" type="submit">
              Save
            </button>
          </form>

          <section class="card" id="portal">
            <div class="card-head">
              <h2>Portal access</h2>
              <span class="muted small">
                {users.length} {users.length === 1 ? "person" : "people"}
              </span>
            </div>
            {shown && (
              <div class="flash flash-ok" role="status">
                <p>
                  {shown.label}
                  {shown.emailed ? " We emailed it to them too." : " Email isn't set up, so send them this link yourself."}
                </p>
                <CopyField value={shown.link} label={shown.label} />
              </div>
            )}
            {users.length ? (
              <table class="table">
                <tbody>
                  {users.map((u) => (
                    <tr>
                      <td>
                        {u.name} <Badge status={u.role === "owner" ? "active" : "draft"} label={CLIENT_ROLES[u.role]} />
                        <div class="muted small">
                          {u.email} · {u.last_login_at ? `last in ${formatDate(u.last_login_at)}` : "never signed in"}
                        </div>
                        <div class="inline-actions small">
                          <form method="post" action={`${base}/portal/${u.id}/reset`}>
                            <button class="linklike" type="submit">
                              Reset link
                            </button>
                          </form>
                          <form method="post" action={`${base}/portal/${u.id}/role`}>
                            <button class="linklike" type="submit">
                              {u.role === "owner" ? "Make member" : "Make owner"}
                            </button>
                          </form>
                          <form method="post" action={`${base}/portal/${u.id}/remove`} data-confirm={`Remove ${u.name}'s portal access?`}>
                            <button class="linklike danger" type="submit">
                              Remove
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p class="muted small">No one at this client can sign in yet. Invite them below.</p>
            )}
            {invites.length > 0 && (
              <>
                <h3>Invited</h3>
                <ul class="plain-list">
                  {invites.map((i) => (
                    <li class="inline-actions">
                      <span>
                        {i.name ? `${i.name} · ` : ""}
                        {i.email} <span class="muted small">· {CLIENT_ROLES[i.role]} · expires {formatDate(i.expires_at)}</span>
                      </span>
                      <form method="post" action={`${base}/portal/invites/${i.id}/revoke`}>
                        <button class="linklike danger" type="submit">
                          Cancel
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <form method="post" action={`${base}/portal/invite`} class="stack sub-card">
              <h3>Invite someone</h3>
              <div class="row">
                <label>
                  Name
                  <input name="name" value={users.length ? "" : cl.name} />
                </label>
                <label>
                  Email
                  <input name="email" type="email" required value={users.length ? "" : (cl.email ?? "")} />
                </label>
              </div>
              <label>
                Role
                <select name="role">
                  <option value="owner" selected={!users.length}>
                    Owner (manages their team)
                  </option>
                  <option value="member" selected={users.length > 0}>
                    Member
                  </option>
                </select>
              </label>
              <div>
                <button class="btn btn-small" type="submit">
                  Create invite link
                </button>
              </div>
            </form>
          </section>
        </div>
        <div class="stack">
          <section class="card">
            <h2>Projects</h2>
            {projects.length ? (
              <ul class="plain-list">
                {projects.map((p) => (
                  <li>
                    <a href={`/admin/projects/${p.id}`}>{p.name}</a> <Badge status={p.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No projects yet.</Empty>
            )}
          </section>
          <section class="card">
            <h2>Payments · {formatMoney(payments.reduce((s, x) => s + x.amount_cents, 0))}</h2>
            {payments.length ? (
              <table class="table">
                <tbody>
                  {payments.map((pay) => (
                    <tr>
                      <td>{formatDate(pay.paid_at)}</td>
                      <td class="muted small">{pay.plan_id ? "Maintenance" : "Project"}</td>
                      <td class="num">{formatMoney(pay.amount_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No payments yet.</Empty>
            )}
          </section>
          {others.length > 0 && (
            <form
              method="post"
              action={`${base}/merge`}
              class="card stack"
              data-confirm={`Move everything from ${cl.name} into the client you picked, then delete ${cl.name}? This can't be undone.`}
            >
              <h2>Merge into another client</h2>
              <p class="hint">
                For duplicates, like someone who signed up on the site when you'd already added them. Projects, portal access and invites move to the
                client you pick, then this record is deleted.
              </p>
              <label>
                Keep this client
                <select name="target" required>
                  <option value="">Choose…</option>
                  {others.map((o) => (
                    <option value={o.id}>
                      {o.company ? `${o.company} · ${o.name}` : o.name}
                      {o.email ? ` (${o.email})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <button class="btn btn-ghost" type="submit">
                  Merge
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

clientRoutes.get("/:id", async (c) => {
  const page = await clientPage(c, c.req.param("id"));
  return page ? c.html(page) : c.notFound();
});

clientRoutes.post("/:id/portal/invite", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const cl = await db.prepare("SELECT id, name, company FROM clients WHERE id = ?").bind(id).first<Pick<Client, "id" | "name" | "company">>();
  if (!cl) return c.notFound();
  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email ?? ""));
  const name = String(form.name ?? "").trim().slice(0, 200);
  const role = isClientRole(form.role) ? form.role : "member";
  if (!isEmail(email)) return back(c, `/admin/clients/${id}#portal`, undefined, "That email doesn't look right.");
  const taken = await emailTaken(db, email);
  if (taken)
    return back(
      c,
      `/admin/clients/${id}#portal`,
      undefined,
      taken.client_id === id ? `${email} already has access.` : `${email} already has a portal account with another client. Merge the clients, or use another email.`,
    );
  const token = await createLink(db, { kind: "invite", clientId: id, email, name: name || null, role, createdBy: "admin" });
  const link = absoluteUrl(c, `/portal/invite/${token}`);
  const org = cl.company || cl.name;
  const emailed = await sendEmail(
    c.env,
    email,
    `Your ${org} client portal on Built Once`,
    `${name ? `Hi ${name.split(" ")[0]},\n\n` : ""}We've set up a client portal for ${org}. It's where you'll find your proposals, timeline, invoices and care plan, and where you can send requests to the team.\n\nSet your password here:\n${link}\n\nThe link works once, for 14 days.`,
  );
  await logActivity(db, null, "portal", `Invited ${email} to ${org}'s portal`);
  const page = await clientPage(c, id, { label: `Invite link for ${email}.`, link, emailed });
  return c.html(page!);
});

async function portalUser(c: Context<AppEnv>) {
  const u = await c.env.DB.prepare("SELECT id, client_id, name, email, role FROM client_users WHERE id = ? AND client_id = ?")
    .bind(c.req.param("userId"), c.req.param("id"))
    .first<{ id: string; client_id: string; name: string; email: string; role: string }>();
  return u ?? null;
}

clientRoutes.post("/:id/portal/:userId/reset", async (c) => {
  const u = await portalUser(c);
  if (!u) return c.notFound();
  const token = await createLink(c.env.DB, { kind: "reset", clientId: u.client_id, userId: u.id, email: u.email, createdBy: "admin" });
  const link = absoluteUrl(c, `/portal/reset/${token}`);
  const emailed = await sendEmail(
    c.env,
    u.email,
    "Reset your Built Once portal password",
    `Use this link to set a new password for your Built Once client portal:\n\n${link}\n\nIt works once, for the next 24 hours.`,
  );
  const page = await clientPage(c, u.client_id, { label: `Password reset link for ${u.email}. It works once, for 24 hours.`, link, emailed });
  return c.html(page!);
});

clientRoutes.post("/:id/portal/:userId/role", async (c) => {
  const u = await portalUser(c);
  if (!u) return c.notFound();
  await c.env.DB.prepare("UPDATE client_users SET role = ?, updated_at = ? WHERE id = ?")
    .bind(u.role === "owner" ? "member" : "owner", nowIso(), u.id)
    .run();
  return back(c, `/admin/clients/${u.client_id}#portal`, `${u.name} is now ${u.role === "owner" ? "a member" : "an owner"}.`);
});

clientRoutes.post("/:id/portal/:userId/remove", async (c) => {
  const u = await portalUser(c);
  if (!u) return c.notFound();
  await c.env.DB.prepare("DELETE FROM client_users WHERE id = ?").bind(u.id).run();
  await logActivity(c.env.DB, null, "portal", `Removed ${u.email}'s portal access`);
  return back(c, `/admin/clients/${u.client_id}#portal`, `Removed ${u.name}'s access.`);
});

clientRoutes.post("/:id/portal/invites/:linkId/revoke", async (c) => {
  await c.env.DB.prepare("DELETE FROM client_links WHERE id = ? AND client_id = ? AND kind = 'invite' AND used_at IS NULL")
    .bind(c.req.param("linkId"), c.req.param("id"))
    .run();
  return back(c, `/admin/clients/${c.req.param("id")}#portal`, "Invite canceled.");
});

clientRoutes.post("/:id/merge", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const form = await c.req.parseBody();
  const targetId = String(form.target ?? "");
  const [from, into] = await Promise.all([
    db.prepare("SELECT * FROM clients WHERE id = ?").bind(id).first<Client>(),
    db.prepare("SELECT * FROM clients WHERE id = ?").bind(targetId).first<Client>(),
  ]);
  if (!from) return c.notFound();
  if (!into || into.id === from.id) return back(c, `/admin/clients/${id}`, undefined, "Pick the client to keep.");
  const extraNotes = from.notes ? `${into.notes ? `${into.notes}\n\n` : ""}From ${from.name}: ${from.notes}` : into.notes;
  await db.batch([
    db.prepare("UPDATE projects SET client_id = ? WHERE client_id = ?").bind(into.id, from.id),
    db.prepare("UPDATE client_users SET client_id = ? WHERE client_id = ?").bind(into.id, from.id),
    db.prepare("UPDATE client_links SET client_id = ? WHERE client_id = ?").bind(into.id, from.id),
    db
      .prepare(
        "UPDATE clients SET company = COALESCE(company, ?), email = COALESCE(email, ?), phone = COALESCE(phone, ?), website = COALESCE(website, ?), notes = ?, updated_at = ? WHERE id = ?",
      )
      .bind(from.company, from.email, from.phone, from.website, extraNotes, nowIso(), into.id),
    db.prepare("DELETE FROM clients WHERE id = ?").bind(from.id),
  ]);
  await logActivity(db, null, "client", `Merged ${from.name} into ${into.name}`);
  return back(c, `/admin/clients/${into.id}`, `Merged ${from.name} into ${into.name}.`);
});

clientRoutes.post("/:id", async (c) => {
  const form = await c.req.parseBody();
  const val = (k: string, max = 500) => String(form[k] ?? "").trim().slice(0, max) || null;
  const email = val("email", 200);
  if (email && !isEmail(email)) return back(c, `/admin/clients/${c.req.param("id")}`, undefined, "That email doesn't look right.");
  await c.env.DB.prepare("UPDATE clients SET name = COALESCE(?, name), company = ?, email = ?, phone = ?, website = ?, notes = ?, updated_at = ? WHERE id = ?")
    .bind(val("name", 200), val("company", 200), email?.toLowerCase() ?? null, val("phone", 50), val("website", 300), val("notes", 5000), nowIso(), c.req.param("id"))
    .run();
  return back(c, `/admin/clients/${c.req.param("id")}`, "Saved.");
});
