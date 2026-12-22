import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { AIError, aiConfigured, draftPlanAI, extractRequirementsAI } from "../../lib/ai";
import { emailConfigured, mailtoLink } from "../../lib/email";
import { draftPlanFromTemplate, nextMonday, priceFor, scheduleTimeline, templateFor } from "../../lib/planning";
import {
  PROJECT_TYPES,
  emptyRequirements,
  extractRequirementsHeuristic,
  featuresFromText,
  featuresToText,
  isProjectType,
  keepDetails,
  parseStoredRequirements,
  type ProjectType,
  type Requirements,
  countChanges,
} from "../../lib/requirements";
import {
  createInvoice,
  createMaintenancePlan,
  createProject,
  createQuote,
  effectiveRate,
  findOrCreateClient,
  getPhases,
  getProject,
  logActivity,
  markInvoicePaid,
  markQuoteSent,
  openInvoice,
  phaseInputsFromDrafts,
  recordMaintenancePayment,
  savePhases,
  setMaintenanceStatus,
  setPhaseStatus,
  activateMaintenance,
  touchProject,
  voidInvoice,
  type PhaseInput,
} from "../../lib/services";
import { stripeConfigured } from "../../lib/stripe";
import {
  PAYMENT_METHODS,
  PHASE_STATUSES,
  PROJECT_STATUSES,
  type Activity,
  type Client,
  type Invoice,
  type MaintenanceLog,
  type MaintenancePlan,
  type Note,
  type Payment,
  type PhaseStatus,
  type ProjectStatus,
  type ProjectWithClient,
  type Quote,
} from "../../lib/types";
import { addDays, formatDate, formatMoney, lines, nowIso, parseMoneyToCents, randomId, todayIso } from "../../lib/util";
import { AdminLayout, Badge, CopyField, Empty, Tabs, back } from "../../views/admin-layout";
import { type ClientUser, listClientUsers } from "../../lib/accounts";
import { type RequestRow, projectRequests } from "../../lib/portal";
import { type Progress, approval, buildProgress, listTasks, listUpdates } from "../../lib/progress";
import { type StoredFile, type TopicCount, findTopic, listItems, markTeamSeen, projectFiles, projectLibrary, projectMessages, readUploads, saveFiles, saveRequirements, shareRequirements, topicCounts } from "../../lib/workspace";
import { AttachField } from "../../views/files";
import { RequestTable } from "./requests";
import { FilesTab, UpdatesTab, progressAdminRoutes, readByTeam } from "./progress";
import { type Audience, MessagesTab, MockupsTab, NoteFiles, NotifyField, ProductTab, RequirementList, workspaceAdminRoutes } from "./workspace";
import { PlanTierFields, planOfferFromForm } from "../../views/plan-offer";
import { proposalPage } from "../portal";

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export const projectRoutes = new Hono<AppEnv>();
projectRoutes.route("/", workspaceAdminRoutes);
projectRoutes.route("/", progressAdminRoutes);

type Form = Record<string, string | File | (string | File)[]>;
const str = (form: Form, key: string, max = 20000): string => {
  const v = form[key];
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" ? s.trim().slice(0, max) : "";
};
const arr = (form: Form, key: string): string[] => {
  const v = form[key];
  if (v === undefined) return [];
  return (Array.isArray(v) ? v : [v]).map((x) => (typeof x === "string" ? x : ""));
};

function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] || "there";
}

/* ---------------- List ---------------- */

projectRoutes.get("/", async (c) => {
  const status = c.req.query("status");
  const valid = status && status in PROJECT_STATUSES;
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, c.name AS client_name, c.company AS client_company,
       (SELECT COALESCE(SUM(price_cents),0) FROM phases ph WHERE ph.project_id = p.id) AS value_cents,
       (SELECT COALESCE(SUM(amount_cents),0) FROM payments pay WHERE pay.project_id = p.id) AS paid_cents
     FROM projects p JOIN clients c ON c.id = p.client_id
     ${valid ? "WHERE p.status = ?" : "WHERE p.status != 'lost'"}
     ORDER BY CASE p.status WHEN 'inquiry' THEN 0 WHEN 'discovery' THEN 1 WHEN 'proposal' THEN 2 WHEN 'active' THEN 3 WHEN 'complete' THEN 4 WHEN 'maintenance' THEN 5 ELSE 6 END, p.updated_at DESC`,
  )
    .bind(...(valid ? [status] : []))
    .all<ProjectWithClient & { value_cents: number; paid_cents: number }>();
  const rows = results ?? [];
  return c.html(
    <AdminLayout
      c={c}
      title="Projects"
      actions={
        <a class="btn" href="/admin/projects/new">
          New project
        </a>
      }
    >
      <nav class="filters">
        <a href="/admin/projects" class={!valid ? "active" : ""}>
          All open
        </a>
        {Object.entries(PROJECT_STATUSES).map(([k, label]) => (
          <a href={`/admin/projects?status=${k}`} class={status === k ? "active" : ""}>
            {label}
          </a>
        ))}
      </nav>
      <section class="card">
        {rows.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Type</th>
                <th>Status</th>
                <th class="num">Planned value</th>
                <th class="num">Paid</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr>
                  <td>
                    <a href={`/admin/projects/${p.id}`}>{p.name}</a>
                    <div class="muted small">
                      {p.client_name}
                      {p.client_company ? ` · ${p.client_company}` : ""}
                    </div>
                  </td>
                  <td>{(PROJECT_TYPES as Record<string, string>)[p.type] ?? p.type}</td>
                  <td>
                    <Badge status={p.status} />
                  </td>
                  <td class="num">{p.value_cents ? formatMoney(p.value_cents) : "—"}</td>
                  <td class="num">{p.paid_cents ? formatMoney(p.paid_cents) : "—"}</td>
                  <td class="muted">{formatDate(p.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>
            No projects here yet. Inquiries from the <a href="/start">Start a project</a> form land here automatically, or{" "}
            <a href="/admin/projects/new">add one yourself</a> after a call.
          </Empty>
        )}
      </section>
    </AdminLayout>,
  );
});

/* ---------------- New ---------------- */

projectRoutes.get("/new", async (c) => {
  const { results: clients } = await c.env.DB.prepare("SELECT id, name, company FROM clients ORDER BY name").all<Client>();
  const preselect = c.req.query("client");
  return c.html(
    <AdminLayout c={c} title="New project">
      <form method="post" action="/admin/projects/new" class="card stack form-narrow">
        <fieldset class="stack">
          <legend>Client</legend>
          {(clients?.length ?? 0) > 0 && (
            <label>
              Existing client
              <select name="client_id">
                <option value="">— New client —</option>
                {clients!.map((cl) => (
                  <option value={cl.id} selected={preselect === cl.id}>
                    {cl.name}
                    {cl.company ? ` (${cl.company})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div class="row">
            <label>
              New client name
              <input name="client_name" />
            </label>
            <label>
              Email
              <input name="client_email" type="email" />
            </label>
          </div>
          <div class="row">
            <label>
              Company
              <input name="client_company" />
            </label>
            <label>
              Phone
              <input name="client_phone" />
            </label>
          </div>
        </fieldset>
        <fieldset class="stack">
          <legend>Project</legend>
          <label>
            Project name
            <input name="name" required placeholder="e.g. Patient intake portal" />
          </label>
          <div class="row">
            <label>
              Type
              <select name="type">
                {Object.entries(PROJECT_TYPES).map(([k, v]) => (
                  <option value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select name="status">
                <option value="discovery">Discovery</option>
                <option value="inquiry">New inquiry</option>
              </select>
            </label>
          </div>
          <label>
            Meeting notes <span class="opt">optional, paste anything</span>
            <textarea name="notes" rows={10} placeholder="Paste call notes, a transcript, an email thread…" />
          </label>
        </fieldset>
        <button class="btn" type="submit">
          Create project
        </button>
      </form>
    </AdminLayout>,
  );
});

projectRoutes.post("/new", async (c) => {
  const form = (await c.req.parseBody()) as Form;
  const db = c.env.DB;
  let clientId = str(form, "client_id");
  if (!clientId) {
    const name = str(form, "client_name", 200);
    if (!name) return back(c, "/admin/projects/new", undefined, "Pick an existing client or enter a new client's name.");
    clientId = (
      await findOrCreateClient(db, {
        name,
        email: str(form, "client_email", 200),
        company: str(form, "client_company", 200),
        phone: str(form, "client_phone", 50),
        source: "Added manually",
      })
    ).id;
  }
  const name = str(form, "name", 200);
  if (!name) return back(c, "/admin/projects/new", undefined, "Give the project a name.");
  const type = isProjectType(str(form, "type")) ? str(form, "type") : "other";
  const status = str(form, "status") === "inquiry" ? "inquiry" : "discovery";
  const id = await createProject(db, { clientId, name, type, status });
  const notes = str(form, "notes");
  if (notes) {
    await db.prepare("INSERT INTO notes (id, project_id, kind, title, body) VALUES (?, ?, 'meeting', 'Kickoff notes', ?)").bind(randomId(), id, notes).run();
  }
  await logActivity(db, id, "project", `Project “${name}” created`);
  return back(c, `/admin/projects/${id}?tab=${notes ? "requirements" : "overview"}`, "Project created.");
});

/* ---------------- Detail ---------------- */

async function loadProject(c: Context<AppEnv>) {
  return getProject(c.env.DB, c.req.param("id")!);
}

function NextStep({ p, req, phases, quotes, invoices, plans }: { p: ProjectWithClient; req: Requirements | null; phases: number; quotes: Quote[]; invoices: Invoice[]; plans: MaintenancePlan[] }) {
  const base = `/admin/projects/${p.id}`;
  let text: string;
  let href: string;
  let cta: string;
  const sentQuote = quotes.find((q) => q.status === "sent");
  const draftQuote = quotes.find((q) => q.status === "draft");
  const openInv = invoices.filter((i) => i.status === "open");
  if (p.status === "lost") return null;
  if (!req) {
    [text, href, cta] = ["Add meeting notes, then turn them into a requirements brief.", `${base}?tab=requirements`, "Add notes"];
  } else if (!phases) {
    [text, href, cta] = ["Requirements are in. Draft the plan and timeline next.", `${base}?tab=plan`, "Draft the plan"];
  } else if (!quotes.some((q) => q.status !== "void" && q.status !== "declined")) {
    [text, href, cta] = ["The plan is ready. Turn it into a phased quote.", `${base}?tab=quote`, "Create quote"];
  } else if (draftQuote) {
    [text, href, cta] = [`Quote ${draftQuote.number} is drafted. Send it to ${firstName(p.client_name)}.`, `${base}?tab=quote`, "Send quote"];
  } else if (sentQuote) {
    [text, href, cta] = [
      `Waiting on ${firstName(p.client_name)} to accept ${sentQuote.number}${sentQuote.viewed_at ? " (they've opened it)" : ""}.`,
      `${base}?tab=quote`,
      "View quote",
    ];
  } else if (openInv.length) {
    [text, href, cta] = [`${openInv.length} invoice${openInv.length > 1 ? "s" : ""} waiting for payment.`, `${base}?tab=billing`, "See billing"];
  } else if (p.status === "complete" && !plans.some((m) => ["pending", "active", "past_due"].includes(m.status))) {
    [text, href, cta] = ["Project complete. Offer a care plan for changes and new features.", `${base}?tab=maintenance`, "Offer maintenance"];
  } else if (p.status === "active") {
    [text, href, cta] = ["In progress. Start each phase from the plan to bill it.", `${base}?tab=plan`, "Open plan"];
  } else {
    return null;
  }
  return (
    <div class="next-step">
      <span>
        <strong>Next:</strong> {text}
      </span>
      <a class="btn btn-small" href={href}>
        {cta}
      </a>
    </div>
  );
}

projectRoutes.get("/:id", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const db = c.env.DB;
  const s = c.get("settings");
  const tab = c.req.query("tab") || "overview";
  const [notesR, quotesR, invoicesR, plansR, activityR, paymentsR] = await db.batch([
    db.prepare("SELECT * FROM notes WHERE project_id = ? ORDER BY created_at DESC").bind(p.id),
    db.prepare("SELECT * FROM quotes WHERE project_id = ? ORDER BY created_at DESC").bind(p.id),
    db.prepare("SELECT * FROM invoices WHERE project_id = ? ORDER BY number").bind(p.id),
    db.prepare("SELECT * FROM maintenance_plans WHERE project_id = ? ORDER BY created_at DESC").bind(p.id),
    db.prepare("SELECT * FROM activity WHERE project_id = ? ORDER BY id DESC LIMIT 15").bind(p.id),
    db.prepare("SELECT * FROM payments WHERE project_id = ? ORDER BY paid_at DESC").bind(p.id),
  ]);
  const notes = (notesR.results ?? []) as Note[];
  const quotes = (quotesR.results ?? []) as Quote[];
  const invoices = (invoicesR.results ?? []) as Invoice[];
  const plans = (plansR.results ?? []) as MaintenancePlan[];
  const activity = (activityR.results ?? []) as Activity[];
  const payments = (paymentsR.results ?? []) as Payment[];
  const [phases, requests, portalUsers, items, messages] = await Promise.all([
    getPhases(db, p.id),
    projectRequests(db, p.id),
    listClientUsers(db, p.client_id),
    listItems(db, p.id),
    projectMessages(db, p.id),
  ]);
  const unread = messages.filter((m) => m.author === "client" && m.id > p.team_seen_message).length;
  if (tab === "messages" && unread) await markTeamSeen(db, p.id, messages.at(-1)!.id);
  const audience: Audience = { users: portalUsers, clientId: p.client_id, canEmail: emailConfigured(c.env) };
  const req = parseStoredRequirements(p.requirements_json);
  const rate = effectiveRate(p, s);
  const base = `/admin/projects/${p.id}`;
  // Client links use the host the admin is on, so they work before and after the domain moves.
  const site = new URL(c.req.url).origin;
  const ai = aiConfigured(c.env);
  const paid = payments.reduce((sum, x) => sum + x.amount_cents, 0);
  const planTotal = phases.reduce((sum, x) => sum + x.price_cents, 0);

  let body: any;
  if (tab === "requirements") {
    const [counts, noteFiles, progress] = await Promise.all([topicCounts(db, p.id, "client", p.team_seen_message), projectFiles(db, p.id, "note"), buildProgress(db, p.id)]);
    body = <RequirementsTab p={p} notes={notes} req={req} ai={ai} audience={audience} counts={counts} noteFiles={noteFiles} progress={progress} />;
  } else if (tab === "updates") {
    const about = messages.filter((m) => /^(update|task):/.test(m.topic ?? ""));
    const [updates, tasks, recent] = await Promise.all([
      listUpdates(db, p.id),
      listTasks(db, p.id),
      db.prepare("SELECT * FROM activity WHERE project_id = ? ORDER BY id DESC LIMIT 60").bind(p.id).all<Activity>(),
      readByTeam(db, p, ["update:*", "task:*"]),
    ]);
    body = <UpdatesTab p={p} updates={updates} tasks={tasks} messages={about} activity={recent.results ?? []} audience={audience} />;
  } else if (tab === "files") {
    const [files] = await Promise.all([projectLibrary(db, p), readByTeam(db, p, ["files"])]);
    body = <FilesTab p={p} files={files} audience={audience} />;
  } else if (tab === "messages") body = <MessagesTab p={p} messages={messages} seen={p.team_seen_message} audience={audience} topic={await findTopic(db, p, c.req.query("topic"))} />;
  else if (tab === "mockups") body = <MockupsTab p={p} items={items} audience={audience} />;
  else if (tab === "product") body = <ProductTab p={p} items={items} audience={audience} />;
  else if (tab === "plan") body = <PlanTab p={p} phases={phases} rate={rate} ai={ai} hasReq={Boolean(req)} invoices={invoices} />;
  else if (tab === "quote") body = <QuoteTab p={p} quotes={quotes} planTotal={planTotal} phases={phases.length} site={site} ownerName={s.owner_name} />;
  else if (tab === "billing") body = <BillingTab p={p} invoices={invoices} payments={payments} site={site} ownerName={s.owner_name} />;
  else if (tab === "maintenance") body = <MaintenanceTab c={c} p={p} plans={plans} site={site} />;
  else body = <OverviewTab p={p} activity={activity} rate={rate} req={req} requests={requests} portalUsers={portalUsers} />;

  return c.html(
    <AdminLayout c={c} title={p.name}>
      <div class="project-head">
        <span>
          <Badge status={p.status} />
        </span>
        <span>
          <a href={`/admin/clients/${p.client_id}`}>{p.client_name}</a>
          {p.client_company ? ` · ${p.client_company}` : ""}
        </span>
        <span class="muted">{(PROJECT_TYPES as Record<string, string>)[p.type] ?? p.type}</span>
        {planTotal > 0 && <span class="muted">Plan {formatMoney(planTotal)}</span>}
        {paid > 0 && <span class="muted">Paid {formatMoney(paid)}</span>}
      </div>
      <NextStep p={p} req={req} phases={phases.length} quotes={quotes} invoices={invoices} plans={plans} />
      <Tabs
        base={base}
        current={tab}
        tabs={[
          ["overview", "Overview"],
          ["messages", unread && tab !== "messages" ? `Messages · ${unread} new` : "Messages", messages.length],
          ["updates", "Updates"],
          ["requirements", "Requirements"],
          ["mockups", "Mockups", items.filter((i) => i.kind === "mockup").length],
          ["files", "Files"],
          ["product", "Product", items.filter((i) => i.kind !== "mockup").length],
          ["plan", "Plan", phases.length],
          ["quote", "Quote", quotes.filter((q) => q.status !== "void").length],
          ["billing", "Billing", invoices.filter((i) => i.status !== "void").length],
          ["maintenance", "Maintenance", plans.length],
        ]}
      />
      {body}
    </AdminLayout>,
  );
});

/* ---------------- Overview ---------------- */

function OverviewTab({
  p,
  activity,
  rate,
  req,
  requests,
  portalUsers,
}: {
  p: ProjectWithClient;
  activity: Activity[];
  rate: number;
  req: Requirements | null;
  requests: RequestRow[];
  portalUsers: ClientUser[];
}) {
  return (
    <>
    <section class="card">
      <div class="card-head">
        <h2>Client requests</h2>
        <span class="muted small">
          {portalUsers.length ? (
            <>
              {portalUsers.map((u) => u.name).join(", ")} can sign in ·{" "}
            </>
          ) : (
            "No one can sign in yet · "
          )}
          <a href={`/admin/clients/${p.client_id}#portal`}>Portal access</a>
        </span>
      </div>
      {requests.length ? <RequestTable rows={requests} showClient={false} /> : <Empty>Changes, bugs and questions the client sends from their portal show up here.</Empty>}
    </section>
    <div class="grid-2">
      <form method="post" action={`/admin/projects/${p.id}`} class="card stack">
        <h2>Details</h2>
        <label>
          Name
          <input name="name" value={p.name} required />
        </label>
        <div class="row">
          <label>
            Type
            <select name="type">
              {Object.entries(PROJECT_TYPES).map(([k, v]) => (
                <option value={k} selected={p.type === k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status">
              {Object.entries(PROJECT_STATUSES).map(([k, v]) => (
                <option value={k} selected={p.status === k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Summary
          <textarea name="summary" rows={3}>
            {p.summary ?? req?.summary ?? ""}
          </textarea>
        </label>
        <div class="row">
          <label>
            Start date
            <input type="date" name="start_date" value={p.start_date ?? ""} />
          </label>
          <label>
            Hourly rate (this project)
            <input name="rate" inputmode="decimal" value={(rate / 100).toString()} />
          </label>
        </div>
        <div class="row">
          <label>
            Budget (client said)
            <input name="budget" value={p.budget ?? ""} />
          </label>
          <label>
            Timeline (client said)
            <input name="desired_timeline" value={p.desired_timeline ?? ""} />
          </label>
        </div>
        <button class="btn" type="submit">
          Save
        </button>
      </form>
      <section class="card">
        <h2>Activity</h2>
        {activity.length ? (
          <ul class="activity">
            {activity.map((a) => (
              <li>
                <span>{a.message}</span>
                <span class="muted small">{formatDate(a.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No activity yet.</Empty>
        )}
      </section>
    </div>
    </>
  );
}

projectRoutes.post("/:id", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const type = isProjectType(str(form, "type")) ? str(form, "type") : p.type;
  const status = (Object.hasOwn(PROJECT_STATUSES, str(form, "status")) ? str(form, "status") : p.status) as ProjectStatus;
  const rate = parseMoneyToCents(str(form, "rate"));
  const start = /^\d{4}-\d{2}-\d{2}$/.test(str(form, "start_date")) ? str(form, "start_date") : null;
  await c.env.DB.prepare(
    "UPDATE projects SET name = ?, type = ?, status = ?, summary = ?, start_date = ?, hourly_rate_cents = ?, budget = ?, desired_timeline = ?, updated_at = ? WHERE id = ?",
  )
    .bind(
      str(form, "name", 200) || p.name,
      type,
      status,
      str(form, "summary", 2000) || null,
      start,
      rate,
      str(form, "budget", 200) || null,
      str(form, "desired_timeline", 200) || null,
      nowIso(),
      p.id,
    )
    .run();
  if (status !== p.status) await logActivity(c.env.DB, p.id, "project", `Status changed to ${PROJECT_STATUSES[status]}`);
  return back(c, `/admin/projects/${p.id}`, "Saved.");
});

/* ---------------- Notes & requirements ---------------- */

function ListEdit({ name, label, items, rows = 4, hint }: { name: string; label: string; items: string[]; rows?: number; hint?: string }) {
  return (
    <label>
      {label}
      {hint && <span class="hint">{hint}</span>}
      <textarea name={name} rows={rows}>
        {items.join("\n")}
      </textarea>
    </label>
  );
}

/** Whether the client can read the brief, and whether what they read is up to date. */
function BriefSharing({ p, audience }: { p: ProjectWithClient; audience: Audience }) {
  const action = `/admin/projects/${p.id}/requirements/share`;
  const current = p.shared_requirements_json === p.requirements_json;
  const ok = approval(p);
  return (
    <div class="sharing">
      <p>
        {!p.requirements_shared_at ? (
          <>
            <strong>Private.</strong> The client can't see this brief yet.
          </>
        ) : current ? (
          <>
            <strong>Shared</strong> with the client {formatDate(p.requirements_shared_at)}.
          </>
        ) : (
          <>
            <strong>Changed since you shared it.</strong> The client still sees the version from {formatDate(p.requirements_shared_at)}.
          </>
        )}{" "}
        Constraints and risks are never shown to them.
      </p>
      {p.requirements_shared_at && (ok.waiting || ok.at) && (
        <p>
          {!ok.waiting ? (
            <>
              <strong>Approved</strong> by {ok.by} {formatDate(ok.at!)}.
            </>
          ) : ok.changes ? (
            <>
              <strong>Waiting for a new approval.</strong> {ok.by} approved an earlier version {formatDate(ok.at!)}, and{" "}
              {countChanges(ok.changes) === 1 ? "1 thing has" : `${countChanges(ok.changes)} things have`} changed since.
            </>
          ) : (
            <>
              <strong>Not approved yet.</strong> The client is asked to approve it in the portal.
            </>
          )}
        </p>
      )}
      <div class="inline-actions">
        {!(p.requirements_shared_at && current) && (
          <form method="post" action={action} class="stack">
            <input type="hidden" name="share" value="1" />
            <NotifyField {...audience} />
            <button class="btn btn-small" type="submit">
              {p.requirements_shared_at ? "Share the new version" : "Share with client"}
            </button>
          </form>
        )}
        {p.requirements_shared_at && (
          <form method="post" action={action}>
            <button class="linklike" type="submit">
              Stop sharing
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function RequirementsTab({
  p,
  notes,
  req,
  ai,
  audience,
  counts,
  noteFiles,
  progress,
}: {
  p: ProjectWithClient;
  notes: Note[];
  req: Requirements | null;
  ai: boolean;
  audience: Audience;
  counts: Map<string, TopicCount>;
  noteFiles: StoredFile[];
  progress: Map<string, Progress>;
}) {
  const r = req ?? emptyRequirements();
  return (
    <div class="grid-2 grid-wide-right">
      <section class="stack">
        <form method="post" action={`/admin/projects/${p.id}/notes`} enctype="multipart/form-data" class="card stack" data-busy="Saving…">
          <h2>Add notes</h2>
          <div class="row">
            <label>
              Kind
              <select name="kind">
                <option value="meeting">Meeting</option>
                <option value="call">Call</option>
                <option value="email">Email</option>
                <option value="note">Note</option>
              </select>
            </label>
            <label>
              Title <span class="opt">optional</span>
              <input name="title" placeholder="Discovery call" />
            </label>
          </div>
          <label>
            Notes or transcript
            <textarea name="body" rows={10} required placeholder="Paste anything: bullet notes, a call transcript, an email thread." />
          </label>
          <AttachField />
          <label class="check">
            <input type="checkbox" name="share" value="1" /> Let the client read this note
          </label>
          <button class="btn" type="submit">
            Save notes
          </button>
        </form>
        <section class="card" id="notes">
          <h2>Notes ({notes.length})</h2>
          {notes.length ? (
            notes.map((n) => (
              <details class="note" id={`note-${n.id}`} open={notes.length <= 2}>
                <summary>
                  <Badge status={n.kind} label={n.kind} /> {n.title || "Untitled"} {n.shared_at && <Badge status="active" label="Shared" />}{" "}
                  {(counts.get(`note:${n.id}`)?.fresh ?? 0) > 0 && <Badge status="open" label="New comment" />}{" "}
                  <span class="muted small">{formatDate(n.created_at)}</span>
                </summary>
                <div class="note-body">{n.body.trim()}</div>
                <NoteFiles p={p} noteId={n.id} files={noteFiles.filter((f) => f.note_id === n.id)} />
                <div class="note-actions">
                  {n.kind === "intake" ? (
                    <span class="muted small">The client wrote this and can always see it.</span>
                  ) : (
                    <form method="post" action={`/admin/projects/${p.id}/notes/${n.id}/share`}>
                      <input type="hidden" name="share" value={n.shared_at ? "" : "1"} />
                      <button class="linklike" type="submit">
                        {n.shared_at ? "Stop sharing" : "Share with client"}
                      </button>
                    </form>
                  )}
                  {n.shared_at && n.kind !== "intake" && (
                    <a class="small" href={`/admin/projects/${p.id}?tab=messages&topic=note:${n.id}#write`}>
                      Comment
                    </a>
                  )}
                  <form method="post" action={`/admin/projects/${p.id}/notes/${n.id}/delete`} data-confirm="Delete this note?">
                    <button class="linklike danger" type="submit">
                      Delete note
                    </button>
                  </form>
                </div>
              </details>
            ))
          ) : (
            <Empty>No notes yet. Paste your meeting notes on the left.</Empty>
          )}
        </section>
      </section>

      <section class="card stack">
        <div class="card-head">
          <h2>Requirements brief</h2>
          {p.requirements_updated_at && (
            <span class="muted small">
              {p.requirements_source === "ai" ? "Drafted by Claude" : p.requirements_source === "heuristic" ? "Auto-extracted" : "Edited"} ·{" "}
              {formatDate(p.requirements_updated_at)}
            </span>
          )}
        </div>
        {req && <BriefSharing p={p} audience={audience} />}
        <RequirementList p={p} req={req} counts={counts} progress={progress} audience={audience} />
        <form method="post" action={`/admin/projects/${p.id}/requirements/extract`} class="inline-actions" data-busy="Reading your notes…">
          {ai ? (
            <button class="btn" name="mode" value="ai" type="submit" disabled={!notes.length}>
              ✦ Extract with Claude
            </button>
          ) : (
            <span class="muted small">Add an ANTHROPIC_API_KEY to extract with Claude.</span>
          )}
          <button class={ai ? "btn btn-ghost" : "btn"} name="mode" value="basic" type="submit" disabled={!notes.length}>
            Quick extract
          </button>
          {req && <span class="muted small">Replaces the brief. Requirements that keep their name keep their write-up and files.</span>}
        </form>
        <form method="post" action={`/admin/projects/${p.id}/requirements`} class="stack">
          <label>
            Summary
            <textarea name="summary" rows={3}>
              {r.summary}
            </textarea>
          </label>
          <ListEdit name="goals" label="Goals" items={r.goals} />
          <label>
            Quick list
            <span class="hint">One requirement per line: “must: Title — detail”. Use must / should / could. Removing a line deletes its write-up and files.</span>
            <textarea name="features" rows={9}>
              {featuresToText(r.features)}
            </textarea>
          </label>
          <div class="row">
            <ListEdit name="users" label="Users" items={r.users} rows={3} />
            <ListEdit name="integrations" label="Integrations" items={r.integrations} rows={3} />
          </div>
          <ListEdit name="constraints" label="Constraints" items={r.constraints} rows={3} />
          <ListEdit name="risks" label="Risks" items={r.risks} rows={3} />
          <ListEdit name="questions" label="Open questions" items={r.questions} rows={4} hint="The client can answer these in their portal once the brief is shared." />
          <label>
            Best fit
            <select name="suggested_type">
              {Object.entries(PROJECT_TYPES).map(([k, v]) => (
                <option value={k} selected={r.suggested_type === k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div class="inline-actions">
            <button class="btn" type="submit">
              Save brief
            </button>
            <button class="btn btn-ghost" type="submit" name="share" value="1">
              Save and share
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

projectRoutes.post("/:id/notes", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const parsed = await c.req.parseBody({ all: true });
  const form = parsed as Form;
  const body = str(form, "body", 200000);
  if (!body) return back(c, `/admin/projects/${p.id}?tab=requirements`, undefined, "The note was empty.");
  const uploads = await readUploads(parsed.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, `/admin/projects/${p.id}?tab=requirements`, undefined, uploads.text);
  const noteId = randomId();
  const kind = ["meeting", "call", "email", "note"].includes(str(form, "kind")) ? str(form, "kind") : "note";
  await c.env.DB.prepare("INSERT INTO notes (id, project_id, kind, title, body, shared_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(noteId, p.id, kind, str(form, "title", 200) || null, body, form.share === "1" ? nowIso() : null)
    .run();
  await saveFiles(c.env.DB, p.id, { note: noteId }, uploads);
  if (p.status === "inquiry") await c.env.DB.prepare("UPDATE projects SET status = 'discovery' WHERE id = ?").bind(p.id).run();
  await touchProject(c.env.DB, p.id);
  await logActivity(c.env.DB, p.id, "note", `Notes added${str(form, "title") ? `: ${str(form, "title", 100)}` : ""}`);
  return back(c, `/admin/projects/${p.id}?tab=requirements`, "Notes saved. Extract requirements when you're ready.");
});

projectRoutes.post("/:id/notes/:noteId/delete", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  await c.env.DB.prepare("DELETE FROM notes WHERE id = ? AND project_id = ?").bind(c.req.param("noteId"), p.id).run();
  return back(c, `/admin/projects/${p.id}?tab=requirements`, "Note deleted.");
});

projectRoutes.post("/:id/requirements/extract", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const { results } = await c.env.DB.prepare("SELECT * FROM notes WHERE project_id = ? ORDER BY created_at").bind(p.id).all<Note>();
  const notes = results ?? [];
  if (!notes.length) return back(c, `/admin/projects/${p.id}?tab=requirements`, undefined, "Add some notes first.");
  const combined = notes.map((n) => `### ${n.title || n.kind} (${formatDate(n.created_at)})\n${n.body}`).join("\n\n");
  const url = `/admin/projects/${p.id}?tab=requirements`;
  const before = parseStoredRequirements(p.requirements_json)?.features ?? [];
  const save = (req: Requirements, source: string) => saveRequirements(c.env.DB, p.id, { ...req, features: keepDetails(req.features, before) }, source);
  if (str(form, "mode") === "ai" && aiConfigured(c.env)) {
    try {
      const req = await extractRequirementsAI(c.env, c.get("settings"), { projectName: p.name, clientName: p.client_name, notes: combined });
      await save(req, "ai");
      await logActivity(c.env.DB, p.id, "requirements", "Requirements drafted with Claude");
      return back(c, url, `Claude drafted the brief: ${plural(req.features.length, "feature")}, ${plural(req.questions.length, "open question")}. Review and edit below.`);
    } catch (err) {
      const req = extractRequirementsHeuristic(combined);
      await save(req, "heuristic");
      return back(c, url, undefined, `${err instanceof AIError ? err.message : "Claude was unavailable."} Used quick extract instead.`);
    }
  }
  const req = extractRequirementsHeuristic(combined);
  await save(req, "heuristic");
  await logActivity(c.env.DB, p.id, "requirements", "Requirements extracted from notes");
  return back(c, url, `Extracted ${plural(req.features.length, "feature")} and ${plural(req.questions.length, "question")}. Clean it up below.`);
});

projectRoutes.post("/:id/requirements", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const type = str(form, "suggested_type");
  const req: Requirements = {
    summary: str(form, "summary", 2000),
    goals: lines(str(form, "goals")),
    users: lines(str(form, "users")),
    features: keepDetails(featuresFromText(str(form, "features")), parseStoredRequirements(p.requirements_json)?.features ?? [], true),
    integrations: lines(str(form, "integrations")),
    constraints: lines(str(form, "constraints")),
    risks: lines(str(form, "risks")),
    questions: lines(str(form, "questions")),
    suggested_type: isProjectType(type) ? type : "other",
  };
  if (!(await saveRequirements(c.env.DB, p.id, req, "manual"))) return back(c, `/admin/projects/${p.id}?tab=requirements`, undefined, "The brief is too long to save. Attach some of it as a file instead.");
  const share = form.share === "1";
  if (share) await shareRequirements(c.env.DB, p.id, true);
  return back(c, `/admin/projects/${p.id}?tab=requirements`, share ? "Brief saved. The client sees this version now." : "Brief saved.");
});

/* ---------------- Plan & timeline ---------------- */

function PlanTab({ p, phases, rate, ai, hasReq, invoices }: { p: ProjectWithClient; phases: Awaited<ReturnType<typeof getPhases>>; rate: number; ai: boolean; hasReq: boolean; invoices: Invoice[] }) {
  const start = p.start_date || nextMonday(addDays(todayIso(), 7));
  const sched = phases.length ? scheduleTimeline(phases, start) : null;
  const total = phases.reduce((s, x) => s + x.price_cents, 0);
  const hours = phases.reduce((s, x) => s + x.hours, 0);
  const invoiceFor = (phaseId: string) => invoices.find((i) => i.phase_id === phaseId && i.status !== "void");
  return (
    <div class="stack">
      <section class="card">
        <div class="card-head">
          <h2>Timeline</h2>
          {sched && (
            <span class="muted small">
              {formatDate(start, "long")} → {formatDate(sched.end, "long")} {!p.start_date && "· tentative start (set it in Overview)"}
            </span>
          )}
        </div>
        {sched ? (
          <div class="gantt">
            {sched.phases.map((t, i) => (
              <div class="gantt-row">
                <span class="gantt-label">
                  {i + 1}. {t.phase.name}
                </span>
                <span class="gantt-track">
                  <span class={`gantt-bar g-${t.phase.status}`} style={`left:${(t.offset * 100).toFixed(2)}%;width:${(t.width * 100).toFixed(2)}%`} />
                </span>
                <span class="gantt-dates muted small">
                  {formatDate(t.start)} – {formatDate(t.end)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty>Draft a plan below to see the timeline.</Empty>
        )}
      </section>

      {phases.length > 0 && (
        <section class="card">
          <h2>Progress</h2>
          <table class="table">
            <thead>
              <tr>
                <th>Phase</th>
                <th>Status</th>
                <th>Invoice</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {phases.map((ph) => {
                const inv = invoiceFor(ph.id);
                return (
                  <tr>
                    <td>{ph.name}</td>
                    <td>
                      <Badge status={ph.status} />
                    </td>
                    <td>{inv ? <Badge status={inv.status} label={`${inv.number} · ${inv.status === "draft" ? "scheduled" : inv.status}`} /> : <span class="muted small">—</span>}</td>
                    <td class="actions">
                      <form method="post" action={`/admin/projects/${p.id}/phases/${ph.id}/status`} class="inline-actions">
                        {ph.status !== "in_progress" && ph.status !== "done" && (
                          <button class="btn btn-small" name="status" value="in_progress" type="submit">
                            Start{inv?.status === "draft" ? " & bill" : ""}
                          </button>
                        )}
                        {ph.status !== "done" && (
                          <button class="btn btn-small btn-ghost" name="status" value="done" type="submit">
                            Mark done
                          </button>
                        )}
                        {ph.status !== "planned" && (
                          <button class="linklike small" name="status" value="planned" type="submit">
                            Reset
                          </button>
                        )}
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section class="card">
        <div class="card-head">
          <h2>Phases & pricing</h2>
          <form method="post" action={`/admin/projects/${p.id}/plan/generate`} class="inline-actions" data-busy="Drafting the plan…" data-confirm={phases.length ? "Replace the current phases with a new draft?" : undefined}>
            {ai && (
              <button class="btn btn-small" name="mode" value="ai" type="submit" disabled={!hasReq}>
                ✦ Draft with Claude
              </button>
            )}
            <button class="btn btn-small btn-ghost" name="mode" value="template" type="submit">
              {hasReq ? "Draft from template" : "Start from template"}
            </button>
          </form>
        </div>
        <form method="post" action={`/admin/projects/${p.id}/phases`} class="stack" data-phases data-rate={rate}>
          <div class="phase-editor">
            {(phases.length ? phases : []).map((ph) => (
              <PhaseRow
                ph={{
                  id: ph.id,
                  name: ph.name,
                  description: ph.description ?? "",
                  deliverables: ph.deliverables ?? "",
                  weeks: ph.weeks,
                  hours: ph.hours,
                  price_cents: ph.price_cents,
                }}
              />
            ))}
          </div>
          <template id="phase-template">
            <PhaseRow ph={{ name: "", description: "", deliverables: "", weeks: 1, hours: 8, price_cents: priceFor(8, rate) }} />
          </template>
          <div class="phase-footer">
            <button type="button" class="btn btn-small btn-ghost" data-add-phase>
              + Add phase
            </button>
            <span class="totals">
              <span data-total-hours>{hours}</span> h · <strong data-total-price>{formatMoney(total)}</strong>
              <span class="muted small"> at {formatMoney(rate)}/h</span>
            </span>
          </div>
          <button class="btn" type="submit">
            Save plan
          </button>
        </form>
      </section>
    </div>
  );
}

function PhaseRow({ ph }: { ph: PhaseInput }) {
  return (
    <div class="phase-row">
      <input type="hidden" name="phase_id" value={ph.id ?? ""} />
      <div class="phase-main">
        <input name="phase_name" value={ph.name} placeholder="Phase name" aria-label="Phase name" class="phase-name" />
        <textarea name="phase_description" rows={2} placeholder="What happens in this phase (the client reads this)" aria-label="Description">
          {ph.description}
        </textarea>
        <textarea name="phase_deliverables" rows={3} placeholder="Deliverables, one per line" aria-label="Deliverables">
          {ph.deliverables}
        </textarea>
      </div>
      <div class="phase-nums">
        <label>
          Weeks
          <input name="phase_weeks" type="number" step="0.5" min="0.5" value={String(ph.weeks)} />
        </label>
        <label>
          Hours
          <input name="phase_hours" type="number" step="1" min="0" value={String(ph.hours)} data-hours />
        </label>
        <label>
          Price ($)
          <input name="phase_price" inputmode="decimal" value={String(ph.price_cents / 100)} data-price />
        </label>
        <div class="phase-move">
          <button type="button" class="icon-btn" data-move="up" aria-label="Move up">
            ↑
          </button>
          <button type="button" class="icon-btn" data-move="down" aria-label="Move down">
            ↓
          </button>
          <button type="button" class="icon-btn danger" data-remove-phase aria-label="Remove phase">
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}

projectRoutes.post("/:id/plan/generate", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const settings = c.get("settings");
  const rate = effectiveRate(p, settings);
  const req = parseStoredRequirements(p.requirements_json);
  const type: ProjectType = isProjectType(p.type) ? p.type : req?.suggested_type ?? "other";
  const url = `/admin/projects/${p.id}?tab=plan`;
  if (str(form, "mode") === "ai" && aiConfigured(c.env) && req) {
    try {
      const plan = await draftPlanAI(c.env, settings, { projectName: p.name, type, requirements: req, template: templateFor(type) });
      if (!plan.phases.length) throw new AIError("Claude returned an empty plan.");
      await savePhases(c.env.DB, p.id, phaseInputsFromDrafts(plan.phases, rate));
      if (plan.assumptions.length) {
        await c.env.DB.prepare("INSERT INTO notes (id, project_id, kind, title, body) VALUES (?, ?, 'note', 'Plan assumptions (Claude)', ?)")
          .bind(randomId(), p.id, plan.assumptions.map((a) => `- ${a}`).join("\n"))
          .run();
      }
      await logActivity(c.env.DB, p.id, "plan", "Plan drafted with Claude");
      return back(c, url, `Claude drafted ${plural(plan.phases.length, "phase")}. Prices use ${formatMoney(rate)}/h; adjust anything before quoting.`);
    } catch (err) {
      return back(c, url, undefined, `${err instanceof AIError ? err.message : "Claude was unavailable."} Try the template instead.`);
    }
  }
  const drafts = draftPlanFromTemplate(type, req);
  await savePhases(c.env.DB, p.id, phaseInputsFromDrafts(drafts, rate));
  await logActivity(c.env.DB, p.id, "plan", "Plan drafted from template");
  return back(c, url, `Drafted ${plural(drafts.length, "phase")} from the ${PROJECT_TYPES[type]} template${req ? ", sized to the requirements" : ""}.`);
});

projectRoutes.post("/:id/phases", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody({ all: true })) as Form;
  const rate = effectiveRate(p, c.get("settings"));
  const names = arr(form, "phase_name");
  const ids = arr(form, "phase_id");
  const descs = arr(form, "phase_description");
  const dels = arr(form, "phase_deliverables");
  const weeks = arr(form, "phase_weeks");
  const hours = arr(form, "phase_hours");
  const prices = arr(form, "phase_price");
  const inputs: PhaseInput[] = [];
  names.forEach((name, i) => {
    if (!name.trim()) return;
    const h = Math.max(0, Number(hours[i]) || 0);
    const price = parseMoneyToCents(prices[i]);
    inputs.push({
      id: ids[i] || undefined,
      name: name.trim().slice(0, 120),
      description: (descs[i] ?? "").trim().slice(0, 2000),
      deliverables: lines(dels[i]).join("\n"),
      weeks: Math.max(0.5, Math.round((Number(weeks[i]) || 1) * 2) / 2),
      hours: h,
      price_cents: price ?? priceFor(h, rate),
    });
  });
  await savePhases(c.env.DB, p.id, inputs);
  return back(c, `/admin/projects/${p.id}?tab=plan`, `Plan saved (${plural(inputs.length, "phase")}).`);
});

projectRoutes.post("/:id/phases/:phaseId/status", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const phase = (await getPhases(c.env.DB, p.id)).find((x) => x.id === c.req.param("phaseId"));
  if (!phase) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const status = str(form, "status") as PhaseStatus;
  if (!(status in PHASE_STATUSES)) return back(c, `/admin/projects/${p.id}?tab=plan`, undefined, "Unknown status.");
  await setPhaseStatus(c.env.DB, c.get("settings"), phase, status);
  const opened = status === "in_progress" ? " Its invoice is open; send the link from Billing." : "";
  return back(c, `/admin/projects/${p.id}?tab=plan`, `“${phase.name}” is ${PHASE_STATUSES[status].toLowerCase()}.${opened}`);
});

/* ---------------- Quote ---------------- */

function defaultIntro(p: ProjectWithClient, ownerName: string): string {
  return `Hi ${firstName(p.client_name)},\n\nThanks for walking us through ${p.name}. Below is what we heard, how we'd build it, and what each phase costs. You pay for each phase as it starts, so you're never far ahead of the work.\n\nIf anything looks off, tell us and we'll revise it.\n\n${ownerName.split(" ")[0]}`;
}

function QuoteTab({ p, quotes, planTotal, phases, site, ownerName }: { p: ProjectWithClient; quotes: Quote[]; planTotal: number; phases: number; site: string; ownerName: string }) {
  return (
    <div class="stack">
      {quotes.map((q) => {
        const link = `${site}/p/${q.token}`;
        const mail = mailtoLink(
          p.client_email,
          `Proposal: ${p.name}`,
          `Hi ${firstName(p.client_name)},\n\nHere's the proposal for ${p.name}: the requirements, a timeline and a fixed price for each phase.\n\n${link}\n\nYou can accept right on the page, and the first phase invoice comes up right after. Happy to adjust anything.\n\n${ownerName.split(" ")[0]}`,
        );
        return (
          <section class={`card quote-card ${q.status === "void" ? "faded" : ""}`}>
            <div class="card-head">
              <h2>
                {q.number} <Badge status={q.status} />
              </h2>
              <strong class="num">{formatMoney(q.total_cents)}</strong>
            </div>
            <p class="muted small">
              Created {formatDate(q.created_at)}
              {q.sent_at && ` · sent ${formatDate(q.sent_at)}`}
              {q.viewed_at && ` · opened ${formatDate(q.viewed_at)}`}
              {q.accepted_at && ` · accepted ${formatDate(q.accepted_at)} by ${q.accepted_name}`}
              {q.declined_at && ` · declined ${formatDate(q.declined_at)}`}
              {q.valid_until && q.status === "sent" && ` · valid until ${formatDate(q.valid_until)}`}
            </p>
            {q.decline_reason && <p class="flash flash-err">Client said: “{q.decline_reason}”</p>}
            {q.status !== "void" && q.status !== "draft" && <CopyField value={link} label="Client link" />}
            <div class="inline-actions">
              {q.status === "draft" && (
                <>
                  <a class="btn btn-small btn-ghost" href={`/admin/projects/${p.id}/quotes/${q.id}/preview`} target="_blank">
                    Preview
                  </a>
                  <form method="post" action={`/admin/projects/${p.id}/quotes/${q.id}/send`}>
                    <button class="btn btn-small" type="submit">
                      Mark as sent & get link
                    </button>
                  </form>
                </>
              )}
              {q.status === "sent" && (
                <>
                  <a class="btn btn-small" href={mail}>
                    Email to client
                  </a>
                  <a class="btn btn-small btn-ghost" href={link} target="_blank">
                    Open
                  </a>
                </>
              )}
              {q.status === "accepted" && (
                <a class="btn btn-small btn-ghost" href={`/admin/projects/${p.id}?tab=billing`}>
                  See invoices
                </a>
              )}
              {(q.status === "draft" || q.status === "sent") && (
                <form method="post" action={`/admin/projects/${p.id}/quotes/${q.id}/void`} data-confirm="Withdraw this quote? The client link will stop accepting.">
                  <button class="linklike danger small" type="submit">
                    Withdraw
                  </button>
                </form>
              )}
            </div>
          </section>
        );
      })}

      <form method="post" action={`/admin/projects/${p.id}/quotes`} class="card stack">
        <h2>{quotes.length ? "New version" : "Create a quote"}</h2>
        {phases ? (
          <>
            <p class="muted">
              Takes a snapshot of the current plan: {phases} phases, {formatMoney(planTotal)}. Later plan edits won't change a quote you've sent.
            </p>
            <label>
              Intro for the client
              <textarea name="intro" rows={7}>
                {defaultIntro(p, ownerName)}
              </textarea>
            </label>
            <button class="btn" type="submit">
              Create quote
            </button>
          </>
        ) : (
          <Empty>
            Add phases on the <a href={`/admin/projects/${p.id}?tab=plan`}>Plan</a> tab first.
          </Empty>
        )}
      </form>
    </div>
  );
}

projectRoutes.post("/:id/quotes", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  try {
    const q = await createQuote(c.env.DB, c.get("settings"), p, str(form, "intro", 5000));
    return back(c, `/admin/projects/${p.id}?tab=quote`, `Quote ${q.number} drafted. Preview it, then mark it sent to get the client link.`);
  } catch (err) {
    return back(c, `/admin/projects/${p.id}?tab=quote`, undefined, err instanceof Error ? err.message : "Couldn't create the quote.");
  }
});

projectRoutes.get("/:id/quotes/:quoteId/preview", async (c) => {
  const q = await c.env.DB.prepare("SELECT * FROM quotes WHERE id = ? AND project_id = ?").bind(c.req.param("quoteId"), c.req.param("id")).first<Quote>();
  if (!q) return c.notFound();
  return c.html(await proposalPage(c, q, true));
});

projectRoutes.post("/:id/quotes/:quoteId/send", async (c) => {
  const q = await c.env.DB.prepare("SELECT * FROM quotes WHERE id = ? AND project_id = ?").bind(c.req.param("quoteId"), c.req.param("id")).first<Quote>();
  if (!q) return c.notFound();
  await markQuoteSent(c.env.DB, q);
  return back(c, `/admin/projects/${q.project_id}?tab=quote`, `${q.number} is live. Copy the link or use “Email to client”.`);
});

projectRoutes.post("/:id/quotes/:quoteId/void", async (c) => {
  const q = await c.env.DB.prepare("SELECT * FROM quotes WHERE id = ? AND project_id = ?").bind(c.req.param("quoteId"), c.req.param("id")).first<Quote>();
  if (!q) return c.notFound();
  await c.env.DB.prepare("UPDATE quotes SET status = 'void' WHERE id = ? AND status IN ('draft','sent')").bind(q.id).run();
  await logActivity(c.env.DB, q.project_id, "quote", `Quote ${q.number} withdrawn`);
  return back(c, `/admin/projects/${q.project_id}?tab=quote`, `${q.number} withdrawn.`);
});

/* ---------------- Billing ---------------- */

function BillingTab({ p, invoices, payments, site, ownerName }: { p: ProjectWithClient; invoices: Invoice[]; payments: Payment[]; site: string; ownerName: string }) {
  return (
    <div class="stack">
      <section class="card">
        <h2>Invoices</h2>
        {invoices.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th class="num">Amount</th>
                <th>Status</th>
                <th>Due / paid</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const link = `${site}/i/${inv.token}`;
                const mail = mailtoLink(
                  p.client_email,
                  `Invoice ${inv.number}: ${inv.description}`,
                  `Hi ${firstName(p.client_name)},\n\nHere's invoice ${inv.number} for ${formatMoney(inv.amount_cents)} (${inv.description}).\n\nYou can pay online here: ${link}\n\nThank you!\n${ownerName.split(" ")[0]}`,
                );
                const overdue = inv.status === "open" && inv.due_date && inv.due_date < todayIso();
                return (
                  <tr class={inv.status === "void" ? "faded" : ""}>
                    <td>
                      <strong>{inv.number}</strong>
                      <div class="muted small">{inv.description}</div>
                    </td>
                    <td class="num">{formatMoney(inv.amount_cents)}</td>
                    <td>
                      <Badge status={overdue ? "past_due" : inv.status} label={overdue ? "Overdue" : inv.status === "draft" ? "Scheduled" : undefined} />
                    </td>
                    <td class="small">{inv.status === "paid" ? `${formatDate(inv.paid_at)} · ${inv.paid_method}` : formatDate(inv.due_date)}</td>
                    <td class="actions">
                      <div class="inline-actions">
                        {inv.status === "draft" && (
                          <form method="post" action={`/admin/projects/${p.id}/invoices/${inv.id}/open`}>
                            <button class="btn btn-small" type="submit">
                              Open now
                            </button>
                          </form>
                        )}
                        {inv.status === "open" && (
                          <>
                            <a class="btn btn-small" href={mail}>
                              Email
                            </a>
                            <button type="button" class="btn btn-small btn-ghost" data-copy={link}>
                              Copy link
                            </button>
                            <details class="menu">
                              <summary class="btn btn-small btn-ghost">Mark paid</summary>
                              <form method="post" action={`/admin/projects/${p.id}/invoices/${inv.id}/paid`} class="menu-panel stack">
                                <label>
                                  Method
                                  <select name="method">
                                    {Object.entries(PAYMENT_METHODS)
                                      .filter(([k]) => k !== "card")
                                      .map(([k, v]) => (
                                        <option value={k}>{v}</option>
                                      ))}
                                  </select>
                                </label>
                                <label>
                                  Reference <span class="opt">optional</span>
                                  <input name="reference" placeholder="Check # / confirmation" />
                                </label>
                                <button class="btn btn-small" type="submit">
                                  Record payment
                                </button>
                              </form>
                            </details>
                          </>
                        )}
                        {inv.status !== "paid" && inv.status !== "void" && (
                          <form method="post" action={`/admin/projects/${p.id}/invoices/${inv.id}/void`} data-confirm={`Void ${inv.number}?`}>
                            <button class="linklike danger small" type="submit">
                              Void
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>Invoices are created automatically when the client accepts a quote: one per phase. You can also add one below.</Empty>
        )}
      </section>
      <div class="grid-2">
        <form method="post" action={`/admin/projects/${p.id}/invoices`} class="card stack">
          <h2>Add an invoice</h2>
          <label>
            Description
            <input name="description" required placeholder="Extra: newsletter signup integration" />
          </label>
          <label>
            Amount ($)
            <input name="amount" inputmode="decimal" required />
          </label>
          <label class="check">
            <input type="checkbox" name="open" value="yes" checked /> Open now (client can pay)
          </label>
          <button class="btn" type="submit">
            Create invoice
          </button>
        </form>
        <section class="card">
          <h2>Payments received</h2>
          {payments.length ? (
            <table class="table">
              <tbody>
                {payments.map((pay) => (
                  <tr>
                    <td>{formatDate(pay.paid_at)}</td>
                    <td>{(PAYMENT_METHODS as Record<string, string>)[pay.method] ?? pay.method}</td>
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
  );
}

async function loadInvoice(c: Context<AppEnv>) {
  return c.env.DB.prepare("SELECT * FROM invoices WHERE id = ? AND project_id = ?").bind(c.req.param("invId"), c.req.param("id")).first<Invoice>();
}

projectRoutes.post("/:id/invoices", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const amount = parseMoneyToCents(str(form, "amount"));
  const description = str(form, "description", 300);
  if (!amount || !description) return back(c, `/admin/projects/${p.id}?tab=billing`, undefined, "Add a description and an amount.");
  const inv = await createInvoice(c.env.DB, c.get("settings"), { projectId: p.id, description, amountCents: amount, open: str(form, "open") === "yes" });
  return back(c, `/admin/projects/${p.id}?tab=billing`, `${inv.number} created.`);
});

projectRoutes.post("/:id/invoices/:invId/open", async (c) => {
  const inv = await loadInvoice(c);
  if (!inv) return c.notFound();
  await openInvoice(c.env.DB, c.get("settings"), inv);
  return back(c, `/admin/projects/${inv.project_id}?tab=billing`, `${inv.number} is open. Email the link to the client.`);
});

projectRoutes.post("/:id/invoices/:invId/paid", async (c) => {
  const inv = await loadInvoice(c);
  if (!inv) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const method = str(form, "method") in PAYMENT_METHODS ? str(form, "method") : "other";
  await markInvoicePaid(c.env.DB, inv, { method, reference: str(form, "reference", 200) || `manual-${inv.id}` });
  return back(c, `/admin/projects/${inv.project_id}?tab=billing`, `${inv.number} marked paid.`);
});

projectRoutes.post("/:id/invoices/:invId/void", async (c) => {
  const inv = await loadInvoice(c);
  if (!inv) return c.notFound();
  await voidInvoice(c.env.DB, inv);
  return back(c, `/admin/projects/${inv.project_id}?tab=billing`, `${inv.number} voided.`);
});

/* ---------------- Maintenance ---------------- */

function MaintenanceTab({ c, p, plans, site }: { c: Context<AppEnv>; p: ProjectWithClient; plans: MaintenancePlan[]; site: string }) {
  const s = c.get("settings");
  const stripe = stripeConfigured(c.env);
  return (
    <div class="stack">
      {plans.map((m) => (
        <MaintenancePlanCard p={p} m={m} site={site} stripe={stripe} ownerName={s.owner_name} />
      ))}
      <form method="post" action={`/admin/projects/${p.id}/maintenance`} class="card stack">
        <h2>{plans.length ? "Offer another plan" : "Offer a maintenance plan"}</h2>
        <p class="muted">The client gets a link to start the plan. With Stripe connected, they're billed monthly automatically.</p>
        <PlanTierFields tiers={s.maintenance_tiers} />
        <button class="btn" type="submit">
          Create offer
        </button>
      </form>
    </div>
  );
}

function MaintenancePlanCard({ p, m, site, stripe, ownerName }: { p: ProjectWithClient; m: MaintenancePlan; site: string; stripe: boolean; ownerName: string }) {
  const link = `${site}/m/${m.token}`;
  const mail = mailtoLink(
    p.client_email,
    `${p.name}: after launch`,
    `Hi ${firstName(p.client_name)},\n\n${p.name} is live and it's yours. If you'd like us on call for changes and new features from here, the ${m.name} plan is ${formatMoney(m.monthly_cents)}/month and includes ${m.hours_included} hour(s) of work each month:\n\n${lines(m.scope).map((x) => `- ${x}`).join("\n")}\n\nYou can start it here: ${link}\n\nCancel anytime.\n${ownerName.split(" ")[0]}`,
  );
  const base = `/admin/projects/${p.id}/maintenance/${m.id}`;
  return (
    <section class={`card ${m.status === "canceled" ? "faded" : ""}`}>
      <div class="card-head">
        <h2>
          {m.name} · {formatMoney(m.monthly_cents)}/mo <Badge status={m.status} />
        </h2>
        <span class="muted small">
          {m.started_at ? `Active since ${formatDate(m.started_at)}` : `Offered ${formatDate(m.created_at)}`}
          {m.current_period_end ? ` · renews ${formatDate(m.current_period_end)}` : ""}
        </span>
      </div>
      <CopyField value={link} label="Client link" />
      <div class="inline-actions">
        {m.status === "pending" && (
          <a class="btn btn-small" href={mail}>
            Email offer
          </a>
        )}
        {(m.status === "pending" || m.status === "paused") && (
          <form method="post" action={`${base}/status`}>
            <button class="btn btn-small btn-ghost" name="status" value="active" type="submit" title={stripe ? "Use if billing is handled outside Stripe" : "Billing handled outside Stripe"}>
              Mark active (manual billing)
            </button>
          </form>
        )}
        {m.status === "active" && !m.stripe_subscription_id && (
          <form method="post" action={`${base}/status`}>
            <button class="btn btn-small btn-ghost" name="status" value="paused" type="submit">
              Pause
            </button>
          </form>
        )}
        {m.status !== "canceled" && (
          <form method="post" action={`${base}/status`} data-confirm={m.stripe_subscription_id ? "This marks it canceled here. Also cancel the subscription in Stripe (or the client can from their billing page)." : "Cancel this plan?"}>
            <button class="linklike danger small" name="status" value="canceled" type="submit">
              Cancel plan
            </button>
          </form>
        )}
      </div>
      {(m.status === "active" || m.status === "past_due" || m.status === "paused") && (
        <div class="grid-2 tight">
          <form method="post" action={`${base}/log`} class="stack sub-card">
            <h3>Log work</h3>
            <div class="row">
              <label>
                Date
                <input type="date" name="work_date" value={todayIso()} />
              </label>
              <label>
                Hours
                <input type="number" name="hours" step="0.25" min="0" value="0.5" />
              </label>
            </div>
            <label>
              What you did <span class="opt">the client sees this</span>
              <input name="description" required placeholder="Updated plugins, fixed contact form spam" />
            </label>
            <button class="btn btn-small" type="submit">
              Add to log
            </button>
          </form>
          {!m.stripe_subscription_id && (
            <form method="post" action={`${base}/payment`} class="stack sub-card">
              <h3>Record a monthly payment</h3>
              <div class="row">
                <label>
                  Amount ($)
                  <input name="amount" inputmode="decimal" value={String(m.monthly_cents / 100)} />
                </label>
                <label>
                  Method
                  <select name="method">
                    {Object.entries(PAYMENT_METHODS)
                      .filter(([k]) => k !== "card")
                      .map(([k, v]) => (
                        <option value={k}>{v}</option>
                      ))}
                  </select>
                </label>
              </div>
              <button class="btn btn-small" type="submit">
                Record payment
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

async function loadPlan(c: Context<AppEnv>) {
  return c.env.DB.prepare("SELECT * FROM maintenance_plans WHERE id = ? AND project_id = ?").bind(c.req.param("planId"), c.req.param("id")).first<MaintenancePlan>();
}

projectRoutes.post("/:id/maintenance", async (c) => {
  const p = await loadProject(c);
  if (!p) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const url = `/admin/projects/${p.id}?tab=maintenance`;
  const offer = planOfferFromForm(form, c.get("settings").maintenance_tiers);
  if (typeof offer === "string") return back(c, url, undefined, offer);
  const input = { projectId: p.id, ...offer };
  await createMaintenancePlan(c.env.DB, input);
  return back(c, url, "Plan offer created. Email it to the client.");
});

projectRoutes.post("/:id/maintenance/:planId/status", async (c) => {
  const m = await loadPlan(c);
  if (!m) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const status = str(form, "status") as MaintenancePlan["status"];
  if (status === "active") await activateMaintenance(c.env.DB, m, {});
  else if (["paused", "canceled"].includes(status)) await setMaintenanceStatus(c.env.DB, m, status);
  return back(c, `/admin/projects/${m.project_id}?tab=maintenance`, `Plan ${status === "active" ? "is active" : status}.`);
});

projectRoutes.post("/:id/maintenance/:planId/log", async (c) => {
  const m = await loadPlan(c);
  if (!m) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const description = str(form, "description", 500);
  if (!description) return back(c, `/admin/projects/${m.project_id}?tab=maintenance`, undefined, "Describe the work.");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(form, "work_date")) ? str(form, "work_date") : todayIso();
  await c.env.DB.prepare("INSERT INTO maintenance_logs (id, plan_id, work_date, hours, description) VALUES (?, ?, ?, ?, ?)")
    .bind(randomId(), m.id, date, Math.max(0, Number(str(form, "hours")) || 0), description)
    .run();
  return back(c, `/admin/projects/${m.project_id}?tab=maintenance`, "Logged. The client sees it on their plan page.");
});

projectRoutes.post("/:id/maintenance/:planId/payment", async (c) => {
  const m = await loadPlan(c);
  if (!m) return c.notFound();
  const form = (await c.req.parseBody()) as Form;
  const amount = parseMoneyToCents(str(form, "amount")) ?? m.monthly_cents;
  const method = str(form, "method") in PAYMENT_METHODS ? str(form, "method") : "other";
  await recordMaintenancePayment(c.env.DB, m, { amountCents: amount, method, reference: `manual-${m.id}-${Date.now()}` });
  return back(c, `/admin/projects/${m.project_id}?tab=maintenance`, `Recorded ${formatMoney(amount)}.`);
});
