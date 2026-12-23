import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import {
  ADMIN_LINK_TTL,
  CLIENT_ROLES,
  type ClientLink,
  absoluteUrl,
  claimLink,
  createLink,
  emailTaken,
  isClientRole,
  linkPayload,
  listClientUsers,
  normalizeEmail,
  pendingInvites,
  seesBilling,
} from "../../lib/accounts";
import { emailConfigured, mailtoLink, sendEmail } from "../../lib/email";
import { billingToken, projectName } from "../../lib/portal";
import { createInvoice, createMaintenancePlan, createProject, findOrCreateClient, logActivity } from "../../lib/services";
import { type SignupDetails, completeSignup, unconfirmedSignups } from "../../lib/signin";
import { projectTypes, typeNames } from "../../lib/requirements";
import type { Client, Invoice, MaintenancePlan, Payment, Project } from "../../lib/types";
import { formatDate, formatMoney, isEmail, nowIso, parseMoneyToCents } from "../../lib/util";
import { AdminLayout, Badge, CopyField, Empty, Mark, Panel, Section, Stats, back, toneOf } from "../../views/admin-layout";
import { Icon } from "../../views/portal-ui";
import { PlanTierFields, planOfferFromForm } from "../../views/plan-offer";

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
  const lifetime = rows.reduce((sum, cl) => sum + cl.lifetime_cents, 0);
  const [signups, { results: projects }] = await Promise.all([
    unconfirmedSignups(c.env.DB),
    c.env.DB.prepare("SELECT id, client_id, name, status FROM projects WHERE status != 'lost' ORDER BY updated_at DESC").all<Pick<Project, "id" | "client_id" | "name" | "status">>(),
  ]);
  return c.html(
    <AdminLayout
      c={c}
      title="Clients"
      sub={rows.length ? `${rows.length} client${rows.length === 1 ? "" : "s"}${lifetime ? `, ${formatMoney(lifetime)} paid so far` : ""}` : undefined}
      actions={
        <button type="button" class="btn" popovertarget="add-client">
          <Icon name="plus" />
          Add a client
        </button>
      }
    >
      {signups.length > 0 && (
        <Section id="signups" title="Sign-ups to confirm" count={signups.length} note="They filled in Start a project and haven't confirmed their email yet" tone="plum">
          <div class="sheet">
          <table class="table">
            <thead>
              <tr>
                <th>Who</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {signups.map((l) => (
                <tr class="t-plum">
                  <td>
                    <strong>{l.details?.name ?? l.name ?? l.email}</strong>
                    {l.details?.company && <span class="muted"> · {l.details.company}</span>}
                    <div class="muted small">
                      {l.email} · {typeNames(projectTypes(l.details?.type)) || "Project"} · {formatDate(l.created_at)}
                    </div>
                    {(l.details?.needs || l.details?.details) && <div class="small clamp-2">{[l.details.needs?.replace(/\n/g, ", "), l.details.details].filter(Boolean).join(". ")}</div>}
                  </td>
                  <td class="num">
                    <div class="inline-actions">
                      <form method="post" action={`/admin/clients/signups/${l.id}/add`}>
                        <button class="btn btn-small" type="submit">
                          Add as client
                        </button>
                      </form>
                      <form method="post" action={`/admin/clients/signups/${l.id}/dismiss`} data-confirm="Dismiss this sign-up?">
                        <button class="linklike danger" type="submit">
                          Dismiss
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Section>
      )}
      <Panel id="add-client" title="Add a client">
        <form method="post" action="/admin/clients" class="stack">
          <div class="row">
            <label>
              Name
              <input name="name" required />
            </label>
            <label>
              Company
              <input name="company" />
            </label>
          </div>
          <div class="row">
            <label>
              Email
              <input name="email" type="email" />
            </label>
            <label>
              Phone
              <input name="phone" />
            </label>
          </div>
          <div>
            <button class="btn" type="submit">
              Add client
            </button>
          </div>
        </form>
      </Panel>
      {rows.length ? (
        <div class="sheet">
          <table class="table clients">
            <thead>
              <tr>
                <th>Client</th>
                <th>Contact</th>
                <th>Projects</th>
                <th>Portal</th>
                <th>Care plan</th>
                <th class="num">Paid so far</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((cl) => {
                const mine = projects.filter((p) => p.client_id === cl.id);
                return (
                  <tr class={`t-${toneOf(cl.company || cl.name)}`}>
                    <td class="col-main">
                      <span class="with-mark">
                        <Mark name={cl.company || cl.name} />
                        <span>
                          <a href={`/admin/clients/${cl.id}`}>{cl.name}</a>
                          {cl.company && <small>{cl.company}</small>}
                        </span>
                      </span>
                    </td>
                    <td>
                      {cl.email ? <a class="plain" href={`mailto:${cl.email}`}>{cl.email}</a> : <span class="muted">No email</span>}
                      {cl.phone && <small>{cl.phone}</small>}
                    </td>
                    <td>
                      {mine.length ? (
                        <span class="chips">
                          {mine.slice(0, 3).map((p) => (
                            <a class={`chip s-${p.status}`} href={`/admin/projects/${p.id}`}>
                              {projectName(p.name, cl.company || cl.name)}
                            </a>
                          ))}
                          {mine.length > 3 && <small>and {mine.length - 3} more</small>}
                        </span>
                      ) : (
                        <span class="muted">None</span>
                      )}
                    </td>
                    <td>{cl.portal_users ? `${cl.portal_users} ${cl.portal_users === 1 ? "person" : "people"}` : <span class="muted">Not invited</span>}</td>
                    <td>{cl.active_plans ? <Badge status="paid" label="Active" /> : <span class="muted">None</span>}</td>
                    <td class="num">{formatMoney(cl.lifetime_cents)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Clients appear here when someone signs up through Start a project, or when you add one.</Empty>
      )}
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
  const [projectsR, paymentsR, othersR, invoicesR, plansR] = await db.batch([
    db.prepare("SELECT * FROM projects WHERE client_id = ? ORDER BY created_at DESC").bind(cl.id),
    db.prepare("SELECT pay.* FROM payments pay JOIN projects p ON p.id = pay.project_id WHERE p.client_id = ? ORDER BY pay.paid_at DESC").bind(cl.id),
    db.prepare("SELECT id, name, company, email FROM clients WHERE id != ? ORDER BY lower(COALESCE(company, name))").bind(cl.id),
    db
      .prepare(
        `SELECT i.*, p.name AS project_name FROM invoices i JOIN projects p ON p.id = i.project_id
         WHERE p.client_id = ? AND i.status IN ('draft', 'open') ORDER BY i.status = 'draft', i.due_date, i.number`,
      )
      .bind(cl.id),
    db
      .prepare(
        `SELECT m.*, p.name AS project_name FROM maintenance_plans m JOIN projects p ON p.id = m.project_id
         WHERE p.client_id = ? AND m.status != 'canceled' ORDER BY m.status = 'active' DESC, m.created_at DESC`,
      )
      .bind(cl.id),
  ]);
  const projects = (projectsR.results ?? []) as Project[];
  const payments = (paymentsR.results ?? []) as Payment[];
  const others = (othersR.results ?? []) as Pick<Client, "id" | "name" | "company" | "email">[];
  const invoices = (invoicesR.results ?? []) as (Invoice & { project_name: string })[];
  const plans = (plansR.results ?? []) as (MaintenancePlan & { project_name: string })[];
  const [users, invites, token] = await Promise.all([listClientUsers(db, cl.id), pendingInvites(db, cl.id), billingToken(db, cl.id)]);
  const base = `/admin/clients/${cl.id}`;
  const s = c.get("settings");
  const billingUrl = absoluteUrl(c, `/b/${token}`);
  const org = cl.company || cl.name;
  const openDue = invoices.filter((i) => i.status === "open").reduce((sum, i) => sum + i.amount_cents, 0);
  const billingMail = mailtoLink(
    cl.email,
    `Your billing page with ${s.business_name}`,
    `Hi ${cl.name.split(" ")[0]},\n\nHere's your billing page with ${s.business_name}. Invoices, proposals and care plans for ${org} are all in one place, and you can pay by card or bank there. No sign-in needed.\n\n${billingUrl}\n\nBookmark it: it stays up to date.\n\n${s.owner_name.split(" ")[0]}`,
  );
  const ProjectPick = () => (
    <label>
      Project
      <select name="project_id">
        {projects
          .filter((p) => p.status !== "lost")
          .map((p) => (
            <option value={p.id}>{p.name}</option>
          ))}
        <option value="new">New: {org} — Ongoing work</option>
      </select>
    </label>
  );
  const paid = payments.reduce((sum, x) => sum + x.amount_cents, 0);
  const monthly = plans.filter((m) => m.status === "active" || m.status === "past_due").reduce((sum, m) => sum + m.monthly_cents, 0);
  const contact = [cl.company, cl.email, cl.phone].filter(Boolean);
  return (
    <AdminLayout
      c={c}
      title={cl.name}
      crumbs={["/admin/clients", "Clients"]}
      heading={
        <div class="page-heading">
          <Mark name={org} />
          <h1>{cl.name}</h1>
        </div>
      }
      sub={
        contact.length > 0 && (
          <span class="project-head">
            {contact.map((x) => (
              <span>{x}</span>
            ))}
          </span>
        )
      }
      actions={
        <>
          <button type="button" class="btn btn-ghost" popovertarget="contact">
            Edit details
          </button>
          <a class="btn" href={`/admin/projects/new?client=${cl.id}`}>
            <Icon name="plus" />
            New project
          </a>
        </>
      }
    >
      <Stats
        items={[
          { label: "Paid so far", value: formatMoney(paid), sub: `${payments.length} payment${payments.length === 1 ? "" : "s"}`, icon: "billing", tone: "green" },
          { label: "Due now", value: formatMoney(openDue), sub: openDue ? "Waiting for payment" : "Nothing due", icon: "invoice", tone: "blue" },
          { label: "Care plans each month", value: formatMoney(monthly), sub: monthly ? "Active" : "None active", icon: "care", tone: "teal" },
          { label: "People in the portal", value: String(users.length), sub: invites.length ? `${invites.length} invited` : users.length ? "Can sign in" : "No one invited yet", href: "#portal", icon: "team", tone: "violet" },
        ]}
      />
      <Section title="Projects" id="projects" count={projects.length}>
        {projects.length ? (
          <div class="sheet">
            <table class="table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Stage</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr class={`s-${p.status}`}>
                    <td class="col-main">
                      <a href={`/admin/projects/${p.id}`}>{p.name}</a>
                    </td>
                    <td>
                      <Badge status={p.status} />
                    </td>
                    <td class="muted">{formatDate(p.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No projects yet.</Empty>
        )}
      </Section>
      <Panel id="contact" title="Client details">
        <form method="post" action={base} class="stack">
          <label>
            Name
            <input name="name" value={cl.name} required />
          </label>
          <label>
            Company
            <input name="company" value={cl.company ?? ""} />
          </label>
          <label>
            Email
            <input name="email" type="email" value={cl.email ?? ""} />
          </label>
          <label>
            Phone
            <input name="phone" value={cl.phone ?? ""} />
          </label>
          <label>
            Website
            <input name="website" value={cl.website ?? ""} />
          </label>
          <label>
            Notes
            <textarea name="notes" rows={5}>
              {cl.notes ?? ""}
            </textarea>
          </label>
          <p class="hint">
            {cl.source ? `Came from: ${cl.source}. ` : ""}Added {formatDate(cl.created_at)}.
          </p>
          <div>
            <button class="btn" type="submit">
              Save
            </button>
          </div>
        </form>
      </Panel>
      <div class="grid-2">
        <div class="stack">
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
                  {shown.emailed ? " We emailed it to them too." : emailConfigured(c.env) ? " The email didn't send, so send them this link yourself." : " Email isn't set up, so send them this link yourself."}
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
                        {u.name} <Badge status={u.role === "owner" ? "active" : "draft"} label={CLIENT_ROLES[u.role]} />{" "}
                        {!seesBilling(u) && <Badge status="void" label="No billing" />}
                        <div class="muted small">
                          {u.email} · {u.email_verified_at ? "email confirmed" : "email not confirmed"} ·{" "}
                          {u.last_login_at ? `last in ${formatDate(u.last_login_at)}` : "never signed in"}
                        </div>
                        <div class="inline-actions small">
                          <form method="post" action={`${base}/portal/${u.id}/link`}>
                            <button class="linklike" type="submit">
                              Sign-in link
                            </button>
                          </form>
                          <form method="post" action={`${base}/portal/${u.id}/role`}>
                            <button class="linklike" type="submit">
                              {u.role === "owner" ? "Make member" : "Make owner"}
                            </button>
                          </form>
                          {u.role === "member" && (
                            <form method="post" action={`${base}/portal/${u.id}/billing`}>
                              <button class="linklike" type="submit">
                                {u.billing ? "Hide billing" : "Show billing"}
                              </button>
                            </form>
                          )}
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
              <p class="muted small">No one at this client uses the portal. That's fine: bill them with the billing link. Invite them if they want a portal.</p>
            )}
            {invites.length > 0 && (
              <>
                <h3>Invited</h3>
                <ul class="plain-list">
                  {invites.map((i) => (
                    <li class="inline-actions">
                      <span>
                        {i.name ? `${i.name} · ` : ""}
                        {i.email} <span class="muted small">· {CLIENT_ROLES[i.role]}{i.role === "member" && !i.billing ? ", no billing" : ""} · expires {formatDate(i.expires_at)}</span>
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
              <label class="check">
                <input type="checkbox" name="billing" value="1" checked /> Can see prices, proposals and invoices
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
          <section class="card" id="billing">
            <div class="card-head">
              <h2>Billing</h2>
              <span class="muted small">{openDue ? `${formatMoney(openDue)} due` : "Nothing due"}</span>
            </div>
            <p class="hint">Their invoices, proposals and care plans on one page they can pay from. No sign-in, so it works without the portal.</p>
            <CopyField value={billingUrl} label="Billing link" />
            <div class="inline-actions small">
              <a href={billingUrl} target="_blank" rel="noopener">
                Open
              </a>
              {cl.email && <a href={billingMail}>Email it to {cl.name.split(" ")[0]}</a>}
              <form method="post" action={`${base}/billing/rotate`} data-confirm="Make a new billing link? The old one stops working.">
                <button class="linklike" type="submit">
                  New link
                </button>
              </form>
            </div>
            {(invoices.length > 0 || plans.length > 0) && (
              <table class="table">
                <tbody>
                  {invoices.map((i) => (
                    <tr>
                      <td>
                        <a href={`/admin/projects/${i.project_id}?tab=billing`}>{i.number}</a> {i.description.replace(/^.*? — /, "")}
                        <div class="muted small">{i.project_name}</div>
                      </td>
                      <td class="num">{formatMoney(i.amount_cents)}</td>
                      <td>
                        <Badge status={i.status} />
                      </td>
                    </tr>
                  ))}
                  {plans.map((m) => (
                    <tr>
                      <td>
                        <a href={`/admin/projects/${m.project_id}?tab=maintenance`}>{m.name} care plan</a>
                        <div class="muted small">{m.project_name}</div>
                      </td>
                      <td class="num">{formatMoney(m.monthly_cents)}/mo</td>
                      <td>
                        <Badge status={m.status} label={m.status === "active" ? "Active" : undefined} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <details class="sub-card">
              <summary>Add an invoice</summary>
              <form method="post" action={`${base}/invoices`} class="stack">
                <ProjectPick />
                <label>
                  Description
                  <input name="description" required placeholder="e.g. March support hours" />
                </label>
                <div class="row">
                  <label>
                    Amount ($)
                    <input name="amount" inputmode="decimal" required />
                  </label>
                  <label class="check">
                    <input type="checkbox" name="open" value="1" checked /> Due now (otherwise saved as a draft)
                  </label>
                </div>
                <div>
                  <button class="btn btn-small" type="submit">
                    Create invoice
                  </button>
                </div>
              </form>
            </details>
            <details class="sub-card">
              <summary>Offer a care plan</summary>
              <form method="post" action={`${base}/plans`} class="stack">
                <ProjectPick />
                <PlanTierFields tiers={s.maintenance_tiers} compact />
                <div>
                  <button class="btn btn-small" type="submit">
                    Create offer
                  </button>
                </div>
              </form>
            </details>
          </section>
          <section class="card">
            <h2>Payments</h2>
            {payments.length ? (
              <table class="table">
                <tbody>
                  {payments.map((pay) => (
                    <tr>
                      <td>{formatDate(pay.paid_at)}</td>
                      <td class="muted small">{pay.plan_id ? "Care plan" : "Project"}</td>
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
  const { token } = await createLink(db, { kind: "invite", clientId: id, email, name: name || null, role, billing: role === "owner" || form.billing === "1", createdBy: "admin" });
  const link = absoluteUrl(c, `/portal/invite/${token}`);
  const org = cl.company || cl.name;
  const emailed = await sendEmail(
    c.env,
    email,
    `Your ${org} client portal on Built Once`,
    `${name ? `Hi ${name.split(" ")[0]},\n\n` : ""}We've set up a client portal for ${org}. It's where you'll find your proposals, timeline, invoices and care plan, and where you can send requests to the team.\n\nJoin here (no password needed):\n${link}\n\nThe link works once, for 14 days.`,
  );
  await logActivity(db, null, "portal", `Invited ${email} to ${org}'s portal`);
  const page = await clientPage(c, id, { label: `Invite link for ${email}.`, link, emailed });
  return c.html(page!);
});

async function portalUser(c: Context<AppEnv>) {
  const u = await c.env.DB.prepare("SELECT id, client_id, name, email, role, billing FROM client_users WHERE id = ? AND client_id = ?")
    .bind(c.req.param("userId"), c.req.param("id"))
    .first<{ id: string; client_id: string; name: string; email: string; role: string; billing: number }>();
  return u ?? null;
}

// A one-time sign-in link to send by hand, for when email isn't set up or a code didn't arrive.
clientRoutes.post("/:id/portal/:userId/link", async (c) => {
  const u = await portalUser(c);
  if (!u) return c.notFound();
  const { token } = await createLink(c.env.DB, {
    kind: "login",
    clientId: u.client_id,
    userId: u.id,
    email: u.email,
    createdBy: "admin",
    payload: { next: "/portal" },
    ttlMs: ADMIN_LINK_TTL,
  });
  const link = absoluteUrl(c, `/portal/verify/${token}`);
  const emailed = await sendEmail(
    c.env,
    u.email,
    `Your ${c.get("settings").business_name} sign-in link`,
    `Sign in to your client portal with this link:\n\n${link}\n\nIt works once, for the next 3 days.`,
  );
  const page = await clientPage(c, u.client_id, { label: `Sign-in link for ${u.email}. It works once, for 3 days.`, link, emailed });
  return c.html(page!);
});

clientRoutes.post("/:id/portal/:userId/billing", async (c) => {
  const u = await portalUser(c);
  if (!u || u.role === "owner") return c.notFound();
  await c.env.DB.prepare("UPDATE client_users SET billing = 1 - billing, updated_at = ? WHERE id = ?").bind(nowIso(), u.id).run();
  return back(c, `/admin/clients/${u.client_id}#portal`, `${u.name} ${u.billing ? "can't see billing any more" : "can see billing now"}.`);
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

/* ---------------- Adding clients, and sign-ups that weren't confirmed ---------------- */

clientRoutes.post("/", async (c) => {
  const db = c.env.DB;
  const form = await c.req.parseBody();
  const val = (k: string, max: number) => String(form[k] ?? "").trim().slice(0, max);
  const name = val("name", 200);
  const email = normalizeEmail(val("email", 200));
  if (!name) return back(c, "/admin/clients", undefined, "Add the client's name.");
  if (email && !isEmail(email)) return back(c, "/admin/clients", undefined, "That email doesn't look right.");
  const existing = email ? await db.prepare("SELECT id FROM clients WHERE lower(email) = ?").bind(email).first<{ id: string }>() : null;
  if (existing) return back(c, `/admin/clients/${existing.id}`, "That email already belongs to this client.");
  const cl = await findOrCreateClient(db, { name, email: email || null, company: val("company", 200) || null, phone: val("phone", 50) || null, source: "Added manually" });
  await logActivity(db, null, "client", `Added ${name}`);
  return back(c, `/admin/clients/${cl.id}#billing`, "Client added. Bill them from here, or invite them to the portal.");
});

clientRoutes.post("/signups/:linkId/add", async (c) => {
  const db = c.env.DB;
  const link = await db.prepare("SELECT * FROM client_links WHERE id = ? AND kind = 'signup' AND used_at IS NULL").bind(c.req.param("linkId")).first<ClientLink>();
  const details = link && linkPayload<SignupDetails>(link);
  if (!link || !details || !(await claimLink(db, link.id))) return back(c, "/admin/clients", undefined, "That sign-up was already handled.");
  const { projectId } = await completeSignup(c, details, { verified: false });
  return back(c, `/admin/projects/${projectId}`, `Added ${details.name}. They can sign in to the portal with an emailed code.`);
});

clientRoutes.post("/signups/:linkId/dismiss", async (c) => {
  await c.env.DB.prepare("DELETE FROM client_links WHERE id = ? AND kind = 'signup' AND used_at IS NULL").bind(c.req.param("linkId")).run();
  return back(c, "/admin/clients", "Sign-up dismissed.");
});

/* ---------------- Billing without a project or the portal ---------------- */

/** The project a quick invoice or plan goes on: one they picked, or an "Ongoing work" project made once per client. */
async function billingProject(c: Context<AppEnv>, clientId: string, picked: unknown): Promise<string | null> {
  const db = c.env.DB;
  if (typeof picked === "string" && picked && picked !== "new") {
    const p = await db.prepare("SELECT id FROM projects WHERE id = ? AND client_id = ?").bind(picked, clientId).first<{ id: string }>();
    return p?.id ?? null;
  }
  const cl = await db.prepare("SELECT name, company FROM clients WHERE id = ?").bind(clientId).first<{ name: string; company: string | null }>();
  if (!cl) return null;
  const name = `${cl.company || cl.name} — Ongoing work`;
  const existing = await db.prepare("SELECT id FROM projects WHERE client_id = ? AND name = ?").bind(clientId, name).first<{ id: string }>();
  if (existing) return existing.id;
  const id = await createProject(db, {
    clientId,
    name,
    type: "other",
    status: "active",
    summary: "Work billed outside a fixed-price project: support hours, small jobs and care plans.",
  });
  await logActivity(db, id, "project", `Project “${name}” created for billing`);
  return id;
}

clientRoutes.post("/:id/billing/rotate", async (c) => {
  const id = c.req.param("id");
  if (!(await billingToken(c.env.DB, id, { rotate: true }))) return c.notFound();
  return back(c, `/admin/clients/${id}#billing`, "New billing link made. The old one no longer works.");
});

clientRoutes.post("/:id/invoices", async (c) => {
  const id = c.req.param("id");
  const url = `/admin/clients/${id}#billing`;
  const form = await c.req.parseBody();
  const description = String(form.description ?? "").trim().slice(0, 300);
  const amount = parseMoneyToCents(String(form.amount ?? ""));
  if (!description || !amount) return back(c, url, undefined, "Add a description and an amount.");
  const projectId = await billingProject(c, id, form.project_id);
  if (!projectId) return c.notFound();
  const invoice = await createInvoice(c.env.DB, c.get("settings"), { projectId, description, amountCents: amount, open: form.open === "1" });
  return back(
    c,
    url,
    invoice.status === "open" ? `Invoice ${invoice.number} is on their billing page now.` : `Invoice ${invoice.number} saved as a draft. Open it from the project when it's due.`,
  );
});

clientRoutes.post("/:id/plans", async (c) => {
  const id = c.req.param("id");
  const url = `/admin/clients/${id}#billing`;
  const form = await c.req.parseBody();
  const offer = planOfferFromForm(form, c.get("settings").maintenance_tiers);
  if (typeof offer === "string") return back(c, url, undefined, offer);
  const projectId = await billingProject(c, id, form.project_id);
  if (!projectId) return c.notFound();
  await createMaintenancePlan(c.env.DB, { projectId, ...offer });
  return back(c, url, `${offer.name} care plan offered. They can start it from their billing page.`);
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
