import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { AIError, aiConfigured, draftPlanAI, extractRequirementsAI } from "../../lib/ai";
import { projectDetails } from "../../lib/details";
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
import { projectTimeline } from "../../lib/timeline";
import { MAX_TRANSCRIPT } from "../../lib/transcript";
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
  type Phase,
  type PhaseStatus,
  type ProjectStatus,
  type ProjectWithClient,
  type Quote,
} from "../../lib/types";
import { addDays, formatDate, formatMoney, lines, nowIso, parseMoneyToCents, randomId, shortDate, todayIso } from "../../lib/util";
import { ActivityList, AdminLayout, Badge, CopyField, Empty, LinesField, Mark, Panel, Section, Stats, Tabs, back } from "../../views/admin-layout";
import { ADD } from "../../views/meeting";
import { TimelineTab } from "../../views/timeline";
import { AddTaskButton, AddTaskPanel, TaskTable } from "../../views/tasks";
import { CalendarKey, MoneyBar, PhaseCalendar, ProjectCalendar, ProjectTable, StageFilter, StageTrack } from "../../views/pipeline";
import { Icon } from "../../views/portal-ui";
import { STAGES, nextStep, pipeline } from "../../lib/pipeline";
import { type ClientUser, listClientUsers } from "../../lib/accounts";
import { type RequestRow, projectName, projectRequests, roadmap } from "../../lib/portal";
import { type Progress, type WorkTask, allTasks, approval, buildProgress, listUpdates } from "../../lib/progress";
import { finishedSince } from "./tasks";
import { type StoredFile, type TopicCount, findTopic, listItems, markTeamSeen, projectFiles, projectLibrary, projectMessages, saveRequirements, shareRequirements, topicCounts } from "../../lib/workspace";
import { RequestTable } from "./requests";
import { meetingRoutes, meetingUrl, readMeeting, saveMeeting } from "./meetings";
import { FilesTab, TasksTab, UpdatesTab, progressAdminRoutes, readByTeam } from "./progress";
import { type Audience, MessagesTab, MockupsTab, NoteFiles, NotifyField, ProductTab, RequirementList, workspaceAdminRoutes } from "./workspace";
import { PlanTierFields, planOfferFromForm } from "../../views/plan-offer";
import { proposalPage } from "../portal";

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export const projectRoutes = new Hono<AppEnv>();
projectRoutes.route("/", workspaceAdminRoutes);
projectRoutes.route("/", progressAdminRoutes);
projectRoutes.route("/", meetingRoutes);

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
  const today = todayIso();
  const all = await pipeline(c.env.DB, today);
  const asked = c.req.query("status");
  const status = asked && Object.hasOwn(PROJECT_STATUSES, asked) ? asked : undefined;
  const open = all.filter((p) => p.status !== "lost");
  const closed = all.length - open.length;
  const order = STAGES.map(([key]) => key as string);
  const rows = status ? all.filter((p) => p.status === status) : open.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const name = status === "lost" ? "Closed" : STAGES.find(([key]) => key === status)?.[1];
  const value = open.reduce((sum, p) => sum + p.value_cents, 0);
  const calendar = ProjectCalendar({ projects: rows, today });
  return c.html(
    <AdminLayout
      c={c}
      title="Projects"
      sub={open.length ? `${plural(open.length, "project")}${value ? ` worth ${formatMoney(value)}` : ""}` : undefined}
      actions={
        <a class="btn" href="/admin/projects/new">
          <Icon name="plus" />
          New project
        </a>
      }
    >
      <StageFilter projects={open} current={status} />
      <Section
        title={name ?? "All projects"}
        count={rows.length}
        actions={
          status ? (
            <a href="/admin/projects">Show all projects</a>
          ) : (
            closed > 0 && <a href="/admin/projects?status=lost">Closed ({closed})</a>
          )
        }
      >
        {rows.length ? (
          <ProjectTable projects={rows} today={today} />
        ) : (
          <Empty>
            {status ? "No projects at this stage." : "No projects yet. Inquiries from the Start a project form land here, and you can add one yourself after a call."}
          </Empty>
        )}
      </Section>
      {calendar && (
        <Section title="Calendar" note={<CalendarKey />}>
          {calendar}
        </Section>
      )}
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
            Meeting transcript or notes <span class="opt">optional</span>
            <textarea name="notes" rows={10} data-transcript placeholder="Paste a transcript, call notes or an email thread. You'll check the requirements and next steps found in it." />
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
  await logActivity(db, id, "project", `Project “${name}” created`);
  const notes = str(form, "notes", Infinity);
  if (!notes) return back(c, `/admin/projects/${id}?tab=overview`, "Project created.");
  if (notes.length > MAX_TRANSCRIPT) return back(c, `/admin/projects/${id}?tab=requirements`, "Project created.", "The transcript was too long to keep. Paste it here in two parts.");
  const p = (await getProject(db, id))!;
  const noteId = await saveMeeting(db, p, { body: notes, title: "First meeting", kind: "meeting", met: todayIso(), share: false, uploads: [] });
  await readMeeting(c, p, (await db.prepare("SELECT * FROM notes WHERE id = ?").bind(noteId).first<Note>())!);
  return back(c, meetingUrl(id, noteId), "Project created. Check what was found in the meeting.");
});

/* ---------------- Detail ---------------- */

async function loadProject(c: Context<AppEnv>) {
  return getProject(c.env.DB, c.req.param("id")!);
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
  const today = todayIso();
  const [tasks, phases, requests, portalUsers, items, messages] = await Promise.all([
    allTasks(db, { project: p.id, since: finishedSince(today) }),
    getPhases(db, p.id),
    projectRequests(db, p.id),
    listClientUsers(db, p.client_id),
    listItems(db, p.id),
    projectMessages(db, p.id),
  ]);
  const openTasks = tasks.filter((t) => !t.done_at);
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
    const [updates, recent] = await Promise.all([
      listUpdates(db, p.id),
      db.prepare("SELECT * FROM activity WHERE project_id = ? ORDER BY id DESC LIMIT 60").bind(p.id).all<Activity>(),
      readByTeam(db, p, ["update:*"]),
    ]);
    body = <UpdatesTab p={p} updates={updates} messages={messages.filter((m) => m.topic?.startsWith("update:"))} activity={recent.results ?? []} audience={audience} />;
  } else if (tab === "timeline") {
    const [timeline, details] = await Promise.all([projectTimeline(db, p), projectDetails(db, p)]);
    body = <TimelineTab t={timeline} details={details} by={c.req.query("by") === "phase" ? "phase" : "week"} />;
  } else if (tab === "tasks") {
    await readByTeam(db, p, ["task:*"]);
    body = <TasksTab p={p} tasks={tasks} messages={messages.filter((m) => m.topic?.startsWith("task:"))} audience={audience} />;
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
  else {
    const built = await buildProgress(db, p.id);
    body = <OverviewTab p={p} activity={activity} req={req} requests={requests} portalUsers={portalUsers} phases={phases} tasks={openTasks} built={[...built.values()].filter((x) => x.status === "done").length} money={{ total: planTotal, paid, due: invoices.filter((i) => i.status === "open").reduce((sum, x) => sum + x.amount_cents, 0) }} />;
  }

  const org = p.client_company || p.client_name;
  const quote = quotes.find((q) => q.status === "draft") ?? quotes.find((q) => q.status === "sent") ?? quotes.find((q) => q.status === "accepted");
  const next = nextStep({
    status: p.status,
    client_name: p.client_name,
    hasRequirements: Boolean(req),
    phases: phases.length,
    quote: quote?.status ?? null,
    quote_number: quote?.number ?? null,
    quote_viewed: quote?.viewed_at ?? null,
    open_invoices: invoices.filter((i) => i.status === "open").length,
    care: plans.some((m) => ["pending", "active", "past_due"].includes(m.status)),
  });
  const donePhases = phases.filter((x) => x.status === "done").length;
  return c.html(
    <AdminLayout
      c={c}
      title={p.name}
      crumbs={["/admin/projects", "Projects"]}
      heading={
        <div class="page-heading">
          <Mark name={org} />
          <h1>{projectName(p.name, org)}</h1>
          <Badge status={p.status} />
        </div>
      }
      sub={
        <span class="project-head">
          <a href={`/admin/clients/${p.client_id}`}>{p.client_name}</a>
          {p.client_company && <span>{p.client_company}</span>}
          <span>{(PROJECT_TYPES as Record<string, string>)[p.type] ?? p.type}</span>
        </span>
      }
      actions={
        <>
          <button type="button" class="btn btn-ghost" popovertarget="details">
            Edit details
          </button>
          <a class="btn btn-ghost" href={`/admin/meetings/new?project=${p.id}`}>
            Add a meeting
          </a>
          <AddTaskButton />
        </>
      }
    >
      <StageTrack status={p.status} note={{ [p.status]: p.status === "active" && phases.length ? `${donePhases} of ${phases.length} phases done` : "Now" }} />
      {next && (
        <div class={next.waiting ? "next-step is-waiting" : "next-step"}>
          <Icon name={next.waiting ? "calendar" : "flag"} />
          <span>
            <strong>{next.waiting ? "Waiting" : "Next step"}</strong>
            {next.text}
          </span>
          {next.tab !== tab && (
            <a class="btn btn-small" href={`${base}?tab=${next.tab}`}>
              {next.cta}
            </a>
          )}
        </div>
      )}
      <Tabs
        base={base}
        current={tab}
        tabs={[
          ["overview", "Overview"],
          ["timeline", "Timeline"],
          ["tasks", "Tasks", openTasks.length],
          ["messages", "Messages", unread && tab !== "messages" ? `${unread} new` : messages.length],
          ["updates", "Updates"],
          ["requirements", "Requirements"],
          ["mockups", "Mockups", items.filter((i) => i.kind === "mockup").length],
          ["files", "Files"],
          ["product", "Product", items.filter((i) => i.kind !== "mockup").length],
          ["plan", "Plan", phases.length],
          ["quote", "Quote", quotes.filter((q) => q.status !== "void").length],
          ["billing", "Billing", invoices.filter((i) => i.status !== "void").length],
          ["maintenance", "Care plan", plans.length],
        ]}
      />
      {body}
      <DetailsPanel p={p} rate={rate} req={req} />
      <AddTaskPanel from={`${base}?tab=tasks`} side="team" project={p.id} notify={<NotifyField {...audience} />} />
    </AdminLayout>,
  );
});

/* ---------------- Overview ---------------- */

function OverviewTab({
  p,
  activity,
  req,
  requests,
  portalUsers,
  phases,
  tasks,
  built,
  money,
}: {
  p: ProjectWithClient;
  activity: Activity[];
  req: Requirements | null;
  requests: RequestRow[];
  portalUsers: ClientUser[];
  phases: Phase[];
  tasks: WorkTask[];
  built: number;
  money: { total: number; paid: number; due: number };
}) {
  const today = todayIso();
  const base = `/admin/projects/${p.id}`;
  const end = phases.length && p.start_date ? roadmap(phases, p.start_date, today).end : null;
  const late = tasks.filter((t) => t.due_on && t.due_on < today).length;
  const features = req?.features.length ?? 0;
  const waiting = requests.filter((r) => r.last_author === "client" && (r.status === "open" || r.status === "in_progress")).length;
  return (
    <>
      <Stats
        items={[
          {
            label: "Paid",
            value: formatMoney(money.paid),
            sub: (
              <>
                <MoneyBar {...money} />
                {money.total ? `of ${formatMoney(money.total)}` : "No price yet"}
                {money.due > 0 && `, ${formatMoney(money.due)} due`}
              </>
            ),
            href: `${base}?tab=billing`,
            icon: "billing",
            tone: "green",
          },
          { label: "Finishes", value: end ? shortDate(end) : "Not set", sub: end ? `Started ${shortDate(p.start_date)}` : phases.length ? "Add a start date" : "No plan yet", href: `${base}?tab=plan`, icon: "calendar", tone: "blue" },
          { label: "Open tasks", value: String(tasks.length), sub: late ? <span class="is-late">{late} late</span> : "None late", href: `${base}?tab=tasks`, icon: "todo", tone: late ? "red" : "teal" },
          { label: "Requirements", value: String(features), sub: features ? `${built} finished` : "None yet", href: `${base}?tab=requirements`, icon: "requests", tone: "violet" },
        ]}
      />
      {tasks.length > 0 && (
        <Section title="Tasks" count={tasks.length} actions={<a href={`${base}?tab=tasks`}>All tasks</a>}>
          <TaskTable tasks={tasks.slice(0, 6)} today={today} from={base} />
        </Section>
      )}
      {phases.length > 0 && p.start_date && (
        <Section title="Schedule" note={<CalendarKey />} actions={<a href={`${base}?tab=plan`}>Open the plan</a>}>
          <PhaseCalendar phases={phases} start={p.start_date} today={today} />
        </Section>
      )}
      <Section
        title="Client requests"
        count={requests.length}
        note={waiting ? <span class="is-late">{waiting === 1 ? "1 needs a reply" : `${waiting} need a reply`}</span> : undefined}
        actions={<a href={`/admin/clients/${p.client_id}#portal`}>{!portalUsers.length ? "Invite the client" : portalUsers.length === 1 ? "1 person can sign in" : `${portalUsers.length} people can sign in`}</a>}
      >
        {requests.length ? <RequestTable rows={requests} showClient={false} /> : <Empty>Changes, bugs and questions the client sends from their portal show up here.</Empty>}
      </Section>
      <Section title="Recent activity">
        <ActivityList items={activity} />
      </Section>
    </>
  );
}

function DetailsPanel({ p, rate, req }: { p: ProjectWithClient; rate: number; req: Requirements | null }) {
  return (
    <Panel id="details" title="Project details">
      <form method="post" action={`/admin/projects/${p.id}`} class="stack">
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
            Stage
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
          <textarea name="summary" rows={5}>
            {p.summary ?? req?.summary ?? ""}
          </textarea>
        </label>
        <div class="row">
          <label>
            Start date
            <input type="date" name="start_date" value={p.start_date ?? ""} />
          </label>
          <label>
            Hourly rate
            <input name="rate" inputmode="decimal" value={(rate / 100).toString()} />
          </label>
        </div>
        <div class="row">
          <label>
            Budget they gave
            <input name="budget" value={p.budget ?? ""} />
          </label>
          <label>
            Timeline they gave
            <input name="desired_timeline" value={p.desired_timeline ?? ""} />
          </label>
        </div>
        <div>
          <button class="btn" type="submit">
            Save
          </button>
        </div>
      </form>
    </Panel>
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
    <>
      <RequirementList p={p} req={req} counts={counts} progress={progress} audience={audience} />
      <div class="grid-wide-left">
        <section class="card stack">
          <div class="card-head">
            <h2>The brief</h2>
            {p.requirements_updated_at && (
              <span class="muted small">
                {p.requirements_source === "ai" ? "Drafted by Claude" : p.requirements_source === "heuristic" ? "Taken from your notes" : "Edited"} {formatDate(p.requirements_updated_at)}
              </span>
            )}
          </div>
          {req && <BriefSharing p={p} audience={audience} />}
          {notes.length > 0 && (
            <details class="item-edit rewrite" open={!req}>
              <summary>{req ? "Rewrite the whole brief from every note" : "Write the brief from every note"}</summary>
              <form method="post" action={`/admin/projects/${p.id}/requirements/extract`} class="inline-actions" data-busy="Reading your notes…" data-confirm={req ? "Replace the whole brief with a new one?" : undefined}>
                {ai && (
                  <button class="btn" name="mode" value="ai" type="submit">
                    Write it with Claude
                  </button>
                )}
                <button class="btn btn-ghost" name="mode" value="basic" type="submit">
                  Quick extract
                </button>
                {req && <span class="muted small">Replaces what's here. Requirements that keep their name keep their write-up and files.</span>}
              </form>
            </details>
          )}
          <form method="post" action={`/admin/projects/${p.id}/requirements`} class="stack">
            <label>
              Summary
              <textarea name="summary" rows={3}>
                {r.summary}
              </textarea>
            </label>
            <LinesField name="goals" label="Goals" items={r.goals} add={ADD.goals} />
            <label>
              Quick list
              <span class="hint">One requirement per line: “must: Title — detail”. Use must / should / could. Removing a line deletes its write-up and files.</span>
              <textarea name="features" rows={9}>
                {featuresToText(r.features)}
              </textarea>
            </label>
            <div class="row">
              <LinesField name="users" label="Users" items={r.users} add={ADD.users} />
              <LinesField name="integrations" label="Integrations" items={r.integrations} add={ADD.integrations} />
            </div>
            <LinesField name="constraints" label="Constraints" items={r.constraints} add={ADD.constraints} />
            <LinesField name="risks" label="Risks" items={r.risks} add={ADD.risks} />
            <LinesField name="questions" label="Open questions" items={r.questions} add={ADD.questions} hint="The client can answer these in their portal once the brief is shared." />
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
        <section class="card" id="notes">
          <div class="card-head">
            <h2>Meetings and notes</h2>
            <a class="btn btn-ghost btn-small" href={`/admin/meetings/new?project=${p.id}`}>
              <Icon name="plus" />
              Add one
            </a>
          </div>
          {notes.length ? (
            notes.map((n) => (
              <details class="note" id={`note-${n.id}`} open={notes.length === 1}>
                <summary>
                  <Badge status={n.kind} label={n.kind === "intake" ? "Request" : n.kind.charAt(0).toUpperCase() + n.kind.slice(1)} /> {n.title || "Untitled"} {n.shared_at && <Badge status="active" label="Shared" />}{" "}
                  {n.applied_at ? <Badge status="done" label="Added" /> : n.found_json && <Badge status="open" label="To check" />}{" "}
                  {(counts.get(`note:${n.id}`)?.fresh ?? 0) > 0 && <Badge status="open" label="New comment" />}{" "}
                  <span class="muted small">{formatDate(n.met_on ?? n.created_at)}</span>
                </summary>
                <div class="note-body">{n.body.trim()}</div>
                <NoteFiles p={p} noteId={n.id} files={noteFiles.filter((f) => f.note_id === n.id)} />
                <div class="note-actions">
                  {n.found_json ? (
                    <a class="small" href={meetingUrl(p.id, n.id)}>
                      {n.applied_at ? "See what was added" : "Check what was found"}
                    </a>
                  ) : (
                    <form method="post" action={`${meetingUrl(p.id, n.id)}/read`} data-busy="Reading it…">
                      <button class="linklike" type="submit">
                        Find requirements and next steps
                      </button>
                    </form>
                  )}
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
            <Empty>Transcripts and notes you add are kept here.</Empty>
          )}
        </section>
      </div>
    </>
  );
}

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
      {sched && (
        <Section title="Schedule" note={`${formatDate(start)} to ${formatDate(sched.end)}${p.start_date ? "" : ". A guess until there's a start date in Edit details"}`} actions={<CalendarKey />}>
          <PhaseCalendar
            phases={phases}
            start={start}
            today={todayIso()}
            actions={(ph) => {
              const inv = invoiceFor(ph.id);
              return (
                <form method="post" action={`/admin/projects/${p.id}/phases/${ph.id}/status`} class="phase-acts">
                  {inv && <Badge status={inv.status} label={`${inv.number} ${inv.status === "draft" ? "scheduled" : inv.status}`} />}
                  {ph.status !== "planned" && <Badge status={ph.status} />}
                  {ph.status === "planned" && (
                    <button class="act act-go" name="status" value="in_progress" type="submit">
                      Start{inv?.status === "draft" ? " and bill" : ""}
                    </button>
                  )}
                  {ph.status !== "done" && (
                    <button class="act" name="status" value="done" type="submit">
                      Done
                    </button>
                  )}
                  {ph.status !== "planned" && (
                    <button class="act act-undo" name="status" value="planned" type="submit">
                      Reset
                    </button>
                  )}
                </form>
              );
            }}
          />
        </Section>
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
        <LinesField name="phase_deliverables" label="Deliverables" items={lines(ph.deliverables)} add="Add a deliverable" />
      </div>
      <div class="phase-nums">
        <label>
          Weeks
          <input name="phase_weeks" type="number" step="any" min="0.1" value={String(ph.weeks)} />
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
      weeks: Math.max(0.1, Math.round((Number(weeks[i]) || 1) * 100) / 100),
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
                            <button type="button" class="btn btn-small btn-ghost" popovertarget={`paid-${inv.id}`}>
                              Mark paid
                            </button>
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
        {invoices
          .filter((inv) => inv.status === "open")
          .map((inv) => (
            <Panel id={`paid-${inv.id}`} title={`Mark ${inv.number} paid`} sub={`${formatMoney(inv.amount_cents)}, ${inv.description}`}>
              <form method="post" action={`/admin/projects/${p.id}/invoices/${inv.id}/paid`} class="stack">
                <label>
                  How they paid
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
                <div class="panel-foot">
                  <button class="btn" type="submit">
                    Record payment
                  </button>
                </div>
              </form>
            </Panel>
          ))}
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
