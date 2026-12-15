import { Hono } from "hono";
import type { AppEnv } from "../../env";
import type { Client, Payment, Project } from "../../lib/types";
import { formatDate, formatMoney, isEmail, nowIso } from "../../lib/util";
import { AdminLayout, Badge, Empty, back } from "../../views/admin-layout";

export const clientRoutes = new Hono<AppEnv>();

clientRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.*,
       (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count,
       (SELECT COALESCE(SUM(pay.amount_cents),0) FROM payments pay JOIN projects p ON p.id = pay.project_id WHERE p.client_id = c.id) AS lifetime_cents,
       (SELECT COUNT(*) FROM maintenance_plans m JOIN projects p ON p.id = m.project_id WHERE p.client_id = c.id AND m.status IN ('active','past_due')) AS active_plans
     FROM clients c ORDER BY c.updated_at DESC`,
  ).all<Client & { project_count: number; lifetime_cents: number; active_plans: number }>();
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
                  </td>
                  <td class="num">{cl.project_count}</td>
                  <td class="num">{cl.lifetime_cents ? formatMoney(cl.lifetime_cents) : "—"}</td>
                  <td>{cl.active_plans ? <Badge status="active" label={`${cl.active_plans} active`} /> : <span class="muted small">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Clients appear here when someone fills in the Start a project form, or when you add a project.</Empty>
        )}
      </section>
    </AdminLayout>,
  );
});

clientRoutes.get("/:id", async (c) => {
  const cl = await c.env.DB.prepare("SELECT * FROM clients WHERE id = ?").bind(c.req.param("id")).first<Client>();
  if (!cl) return c.notFound();
  const [projectsR, paymentsR] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT * FROM projects WHERE client_id = ? ORDER BY created_at DESC").bind(cl.id),
    c.env.DB.prepare("SELECT pay.* FROM payments pay JOIN projects p ON p.id = pay.project_id WHERE p.client_id = ? ORDER BY pay.paid_at DESC").bind(cl.id),
  ]);
  const projects = (projectsR.results ?? []) as Project[];
  const payments = (paymentsR.results ?? []) as Payment[];
  return c.html(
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
        <form method="post" action={`/admin/clients/${cl.id}`} class="card stack">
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
        </div>
      </div>
    </AdminLayout>,
  );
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
