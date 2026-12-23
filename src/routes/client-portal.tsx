import { Hono } from "hono";
import type { Context } from "hono";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import {
  CLIENT_ROLES,
  type ClientLink,
  type ClientUser,
  type PortalUser,
  absoluteUrl,
  checkCode,
  claimLink,
  clientLabel,
  createClientUser,
  createLink,
  currentSessionId,
  emailTaken,
  endClientSession,
  endOtherSessions,
  findLink,
  findUserByEmail,
  isClientRole,
  latestOpenLink,
  linkPayload,
  listClientUsers,
  normalizeEmail,
  pendingInvites,
  safePortalNext,
  sameOrigin,
  seesBilling,
  startClientSession,
} from "../lib/accounts";
import { emailConfigured, notifyOwner, sendEmail } from "../lib/email";
import { type SendResult, type SignupDetails, completeSignup, sendSignIn, sendSignupConfirmation } from "../lib/signin";
import { cleanCode } from "../lib/tokens";
import { nextMonday } from "../lib/planning";
import { BUILD_STATUSES, HEALTH, buildProgress, builtByProject, latestUpdates, listTasks, listUpdates, openTasks } from "../lib/progress";
import { SEARCH_GROUPS, searchPortal } from "../lib/search";
import { type Upload, clientRoom, readUploads, waitingByProject } from "../lib/workspace";
import {
  CLIENT_PROJECT_STATUS,
  type ClientOverview,
  REQUEST_KINDS,
  REQUEST_STATUSES,
  type RequestRow,
  addRequestMessage,
  clientActivity,
  clientBilling,
  clientOverview,
  clientProjectView,
  confirmRequest,
  createRequest,
  firstSteps,
  getClientProject,
  getRequest,
  invoiceTitle,
  isBuilt,
  isRequestKind,
  listClientRequests,
  needsConfirm,
  needsReply,
  planUse,
  portalNav,
  projectName,
  requestMessages,
  roadmap,
  submitProjectRequest,
  todoCount,
} from "../lib/portal";
import { isProjectType, parseStoredRequirements } from "../lib/requirements";
import { logActivity } from "../lib/services";
import type { Phase, ProjectWithClient, QuoteSnapshot } from "../lib/types";
import { addDays, formatMoney, formatWeekday, isEmail, linkify, lines, nowIso, todayIso } from "../lib/util";
import { BillingLists, HoursUsed, billingTotals } from "../views/billing-lists";
import { AttachField, Attachments } from "../views/files";
import { MOTION_JS } from "../views/motion";
import { AppLayout, Avatar, Bar, ErrorAlert, Figures, History, Icon, type IconName, PORTAL_CSS, PageTop, Pill, PortalLogo, ProjectPill, TimeAxis, TimeSpan, type Tone, When, shortDate } from "../views/portal-ui";
import { TodoRows, countTodos, todoList } from "../views/portal-todo";
import { ProjectFields, formValues } from "../views/project-form";
import { Head } from "../views/site";
import { LatestUpdate, progressRoutes } from "./client-progress";
import { AskedFor, BuildMeter, People, ProjectTop, WRITE_ERRORS, clientFile, inOrder, loadFrame, messagesPage, workspaceRoutes } from "./client-workspace";
import { START_CHOICES } from "./public";

/**
 * The client portal at /portal: clients sign in to see their projects, proposals, invoices and care plans,
 * send requests, and manage who on their side has access. Everything here is also visible in admin.
 */
export const clientPortalRoutes = new Hono<AppEnv>();

const OPEN_PATHS = /^\/portal\/(login|logout|check|resend|verify(\/[^/]+)?|invite\/[^/]+|forgot|reset\/[^/]+)\/?$/;

clientPortalRoutes.use("*", async (c, next) => {
  if (c.req.method === "POST" && !sameOrigin(c)) return c.text("Cross-site request blocked.", 403);
  c.header("Cache-Control", "no-store");
  const url = new URL(c.req.url);
  if (!OPEN_PATHS.test(url.pathname) && !c.get("clientUser")) {
    const next = c.req.method === "GET" ? url.pathname + url.search : "/portal";
    return c.redirect(`/portal/login?next=${encodeURIComponent(next)}`, 303);
  }
  await next();
});

/** The signed-in person. Only call on routes behind the middleware above. */
function me(c: Context<AppEnv>): PortalUser {
  return c.get("clientUser")!;
}

const OK: Record<string, string> = {
  welcome: "Your account is ready and your project is in. We'll reply within two business days.",
  sent: "Thanks, we have it. We'll reply within two business days.",
  request: "Request sent. The team will reply here.",
  reply: "Reply sent.",
  confirmed: "Thanks. This one is closed.",
  joined: "You're in. Everything for your organization is here.",
  others: "Signed out on your other devices.",
  resent: "We sent a new code. Use the newest email.",
  limited: "We've sent several codes in the last hour. Use the newest one, or try again later.",
  profile: "Saved.",
  removed: "Removed from your team.",
  revoked: "Invite canceled.",
  role: "Role updated.",
  billing: "They can see billing now.",
  nobilling: "Billing is hidden from them now.",
  signedout: "You're signed out.",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The signed-in frame, with the message that goes with ?ok=. */
function Page({ c, title, children }: { c: Context<AppEnv>; title: string; children: any }) {
  return (
    <AppLayout c={c} title={title} ok={OK[c.req.query("ok") ?? ""]}>
      {children}
    </AppLayout>
  );
}

const WHAT_IS_HERE: [IconName, string][] = [
  ["projects", "Where every project stands, and what comes next"],
  ["update", "An update every week until launch"],
  ["mockup", "Requirements and mockups to approve"],
  ["messages", "Messages with the team"],
  ["proposal", "Proposals to approve and invoices to pay"],
  ["tutorial", "The finished product, and how to use it"],
];

function AuthLayout({ c, title, children }: { c: Context<AppEnv>; title: string; children: any }) {
  const s = c.get("settings");
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head
          meta={{ title, description: `${s.business_name} client portal`, path: new URL(c.req.url).pathname, siteUrl: c.env.SITE_URL, settings: s, noindex: true, css: PORTAL_CSS }}
        />
        <body class="auth">
          <main class="auth-main">
            <header>
              <PortalLogo href="/" label="Built Once home" />
            </header>
            <div class="auth-card">{children}</div>
            <p class="auth-foot">
              Questions? <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
            </p>
          </main>
          <aside class="auth-side">
            <canvas class="band-scene" data-scene="skyline" data-full aria-hidden="true" />
            <div>
              <h2>Client portal</h2>
              <ul>
                {WHAT_IS_HERE.map(([icon, text]) => (
                  <li>
                    <Icon name={icon} />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
          <script>{raw(MOTION_JS)}</script>
        </body>
      </html>
    </>
  );
}

function requestTone(status: string): Tone {
  return status === "done" ? "done" : status === "declined" ? "quiet" : status === "in_progress" ? "live" : "info";
}

/* ---------------- Sign in with an emailed link or code ---------------- */

function OkAlert({ c, error }: { c: Context<AppEnv>; error?: any }) {
  const ok = OK[c.req.query("ok") ?? ""];
  return ok && !error ? (
    <p class="alert alert-ok" role="status">
      {ok}
    </p>
  ) : null;
}

function LoginPage({ c, error, email = "", next = "/portal" }: { c: Context<AppEnv>; error?: any; email?: string; next?: string }) {
  const s = c.get("settings");
  return (
    <AuthLayout c={c} title="Sign in">
      <h1>Sign in</h1>
      <OkAlert c={c} error={error} />
      <ErrorAlert error={error} />
      {emailConfigured(c.env) ? (
        <>
          <p class="muted">We'll email you a code. No password needed.</p>
          <form method="post" action="/portal/login" class="stack">
            <input type="hidden" name="next" value={next} />
            <label>
              Work email
              <input type="email" name="email" autocomplete="email" required value={email} autofocus />
            </label>
            <button class="btn btn-block" type="submit">
              Email me a code
            </button>
          </form>
        </>
      ) : (
        <p class="muted">
          Sign-in links come by email. Write to <a href={`mailto:${s.contact_email}?subject=Portal%20sign-in%20link`}>{s.contact_email}</a> from the
          address you use with us and we'll send you one. You stay signed in for 30 days on each device.
        </p>
      )}
      <p class="auth-alt">
        New here? <a href="/start">Start a project</a>
      </p>
    </AuthLayout>
  );
}

clientPortalRoutes.get("/login", (c) => {
  if (c.get("clientUser")) return c.redirect(safePortalNext(c.req.query("next")), 303);
  return c.html(<LoginPage c={c} next={safePortalNext(c.req.query("next"))} email={c.req.query("email")?.slice(0, 200)} />);
});

function checkUrl(email: string, opts: { next?: string; signup?: boolean; ok?: string } = {}): string {
  const q = new URLSearchParams({ email });
  if (opts.signup) q.set("for", "signup");
  if (opts.next && opts.next !== "/portal") q.set("next", opts.next);
  if (opts.ok) q.set("ok", opts.ok);
  return `/portal/check?${q}`;
}

clientPortalRoutes.post("/login", async (c) => {
  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email ?? "").slice(0, 200));
  const next = safePortalNext(form.next);
  if (!emailConfigured(c.env)) return c.redirect("/portal/login", 303);
  if (!isEmail(email)) return c.html(<LoginPage c={c} error="Please add a valid email." email={email} next={next} />, 422);
  // The same answer whether or not there's an account, so this page can't be used to check who's a client.
  const user = await findUserByEmail(c.env.DB, email);
  if (user && (await sendSignIn(c, user, next)) === "failed") {
    return c.html(<LoginPage c={c} error={<SendFailed c={c} />} email={email} next={next} />, 503);
  }
  return c.redirect(checkUrl(email, { next }), 303);
});

function SendFailed({ c }: { c: Context<AppEnv> }) {
  const s = c.get("settings");
  return (
    <>
      We couldn't send the email just now. Try again in a minute, or write to <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>.
    </>
  );
}

function CheckEmailPage({ c, email, next, signup, error }: { c: Context<AppEnv>; email: string; next: string; signup: boolean; error?: string }) {
  return (
    <AuthLayout c={c} title="Check your email">
      <h1>Check your email</h1>
      <OkAlert c={c} error={error} />
      <p class="muted">
        {signup ? (
          <>
            We sent a 6-digit code to <strong>{email}</strong>. Enter it to confirm your email and send your project.
          </>
        ) : (
          <>
            If <strong>{email}</strong> has a portal account, we sent a 6-digit code to it.
          </>
        )}
      </p>
      <ErrorAlert error={error} />
      <form method="post" action="/portal/verify" class="stack">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="kind" value={signup ? "signup" : "login"} />
        <label>
          Code
          <input
            class="code-input"
            name="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength={8}
            placeholder="000000"
            required
            autofocus
          />
        </label>
        <button class="btn btn-block" type="submit">
          {signup ? "Confirm and send" : "Sign in"}
        </button>
      </form>
      <p class="muted small">The email also has a link you can use instead.</p>
      <div class="auth-alt auth-alt-row">
        <form method="post" action="/portal/resend">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="kind" value={signup ? "signup" : "login"} />
          <input type="hidden" name="next" value={next} />
          <button class="linklike" type="submit">
            Send a new code
          </button>
        </form>
        <a href={signup ? "/start" : "/portal/login"}>Use a different email</a>
      </div>
    </AuthLayout>
  );
}

clientPortalRoutes.get("/check", (c) => {
  const email = normalizeEmail(c.req.query("email")?.slice(0, 200) ?? "");
  if (!isEmail(email)) return c.redirect("/portal/login", 303);
  return c.html(<CheckEmailPage c={c} email={email} next={safePortalNext(c.req.query("next"))} signup={c.req.query("for") === "signup"} />);
});

clientPortalRoutes.post("/resend", async (c) => {
  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email ?? "").slice(0, 200));
  const next = safePortalNext(form.next);
  const signup = form.kind === "signup";
  if (!isEmail(email) || !emailConfigured(c.env)) return c.redirect("/portal/login", 303);
  const db = c.env.DB;
  let result: SendResult | null = null;
  if (signup) {
    const latest = await latestOpenLink(db, email, "signup");
    const details = latest && linkPayload<SignupDetails>(latest);
    if (details) result = await sendSignupConfirmation(c, details);
  } else {
    const user = await findUserByEmail(db, email);
    if (user) result = await sendSignIn(c, user, next);
  }
  if (result === "failed") return c.html(<CheckEmailPage c={c} email={email} next={next} signup={signup} error="We couldn't send the email just now. Try again in a minute." />, 503);
  return c.redirect(checkUrl(email, { next, signup, ok: result === "limited" ? "limited" : "resent" }), 303);
});

/** Finish whatever a link or code was for: sign in, or confirm a sign-up and sign in. */
async function useLink(c: Context<AppEnv>, link: ClientLink, fallbackNext: string): Promise<Response | null> {
  if (!(await claimLink(c.env.DB, link.id))) return null;
  if (link.kind === "signup") {
    const details = linkPayload<SignupDetails>(link);
    if (!details) return null;
    const { userId, projectId } = await completeSignup(c, details, { verified: true });
    await startClientSession(c, userId, { verified: true });
    return c.redirect(`/portal/projects/${projectId}?ok=welcome`, 303);
  }
  if (!link.user_id) return null;
  const user = await c.env.DB.prepare("SELECT id FROM client_users WHERE id = ?").bind(link.user_id).first<{ id: string }>();
  if (!user) return null;
  // Links made in admin are copied and sent by hand, so they don't prove the email address.
  await startClientSession(c, user.id, { verified: link.code_hash !== null });
  return c.redirect(safePortalNext(linkPayload<{ next?: string }>(link)?.next ?? fallbackNext), 303);
}

clientPortalRoutes.post("/verify", async (c) => {
  const form = await c.req.parseBody();
  const email = normalizeEmail(String(form.email ?? "").slice(0, 200));
  const next = safePortalNext(form.next);
  const code = cleanCode(form.code);
  const link = code && isEmail(email) ? await checkCode(c.env.DB, email, code) : null;
  const done = link ? await useLink(c, link, next) : null;
  if (done) return done;
  await sleep(400); // slow down guessing
  const signup = form.kind === "signup";
  return c.html(
    <CheckEmailPage c={c} email={email} next={next} signup={signup} error="That code didn't work. Use the newest email we sent, or send a new code." />,
    422,
  );
});

function LinkExpired({ c, what }: { c: Context<AppEnv>; what: "invite" | "signin" }) {
  return (
    <AuthLayout c={c} title="Link expired">
      <h1>This link has expired</h1>
      <p class="muted">
        {what === "invite" ? "Invites work once, for 14 days. Ask whoever invited you to send a new one." : "Sign-in links work once, and only for a short time."}
      </p>
      <p class="auth-alt">
        <a href="/portal/login">{what === "invite" ? "Go to sign in" : "Get a new code"}</a>
      </p>
    </AuthLayout>
  );
}

// Opening the link shows a button rather than signing in straight away: some email scanners open
// every link in a message, and that shouldn't use it up.
clientPortalRoutes.get("/verify/:token", async (c) => {
  const link = await findLink(c.env.DB, c.req.param("token"), ["login", "signup"]);
  if (!link) return c.html(<LinkExpired c={c} what="signin" />, 410);
  const current = c.get("clientUser");
  const signup = link.kind === "signup";
  return c.html(
    <AuthLayout c={c} title={signup ? "Confirm your email" : "Sign in"}>
      <h1>{signup ? "Confirm your email" : "Sign in"}</h1>
      <p class="muted">
        {signup ? "Confirm " : "Continue as "}
        <strong>{link.email}</strong>
        {signup ? " and we'll send your project to the team." : "."}
      </p>
      {current && current.email !== link.email && <p class="alert alert-info">You're signed in as {current.email} on this device. Continuing switches to {link.email}.</p>}
      <form method="post" class="stack">
        <button class="btn btn-block" type="submit">
          {signup ? "Confirm and send" : "Continue to your portal"}
        </button>
      </form>
    </AuthLayout>,
  );
});

clientPortalRoutes.post("/verify/:token", async (c) => {
  const link = await findLink(c.env.DB, c.req.param("token"), ["login", "signup"]);
  const done = link ? await useLink(c, link, "/portal") : null;
  if (done) return done;
  // Used a moment ago (a double click): if that signed this browser in, just carry on.
  if (c.get("clientUser")) return c.redirect("/portal", 303);
  return c.html(<LinkExpired c={c} what="signin" />, 410);
});

clientPortalRoutes.post("/logout", async (c) => {
  await endClientSession(c);
  return c.redirect("/portal/login?ok=signedout", 303);
});

// Passwords are gone: old bookmarks and emails land on sign-in.
clientPortalRoutes.get("/forgot", (c) => c.redirect("/portal/login", 301));
clientPortalRoutes.get("/reset/:token", (c) => c.redirect("/portal/login", 301));

/* ---------------- Accepting a team invite ---------------- */

async function inviteContext(db: D1Database, token: string) {
  const link = await findLink(db, token, ["invite"]);
  if (!link?.client_id) return null;
  const client = await db.prepare("SELECT name, company FROM clients WHERE id = ?").bind(link.client_id).first<{ name: string; company: string | null }>();
  if (!client) return null;
  return { link, clientId: link.client_id, org: client.company || client.name };
}

const invitedToBilling = (link: ClientLink) => link.role === "owner" || Boolean(link.billing);

function InvitePage({ c, org, email, name, billing, error }: { c: Context<AppEnv>; org: string; email: string; name: string; billing: boolean; error?: any }) {
  return (
    <AuthLayout c={c} title={`Join ${org}`}>
      <h1>Join {org}</h1>
      <p class="muted">
        See every {billing ? "project, proposal and invoice" : "project"} for {org}, and send requests to the Built Once team.
      </p>
      <ErrorAlert error={error} />
      <form method="post" class="stack">
        <label>
          Email
          <input type="email" value={email} disabled />
        </label>
        <label>
          Your name
          <input name="name" autocomplete="name" required value={name} autofocus />
        </label>
        <button class="btn btn-block" type="submit">
          Join and sign in
        </button>
        <p class="muted small">No password to remember. {emailConfigured(c.env) ? "Next time, sign in with a code we email you." : ""}</p>
      </form>
    </AuthLayout>
  );
}

clientPortalRoutes.get("/invite/:token", async (c) => {
  const ctx = await inviteContext(c.env.DB, c.req.param("token"));
  if (!ctx) return c.html(<LinkExpired c={c} what="invite" />, 410);
  const existing = await emailTaken(c.env.DB, ctx.link.email);
  if (existing) {
    return c.html(
      <AuthLayout c={c} title="You already have an account">
        <h1>You already have an account</h1>
        <p class="muted">
          {existing.client_id === ctx.link.client_id
            ? `${ctx.link.email} already has access to ${ctx.org}. Sign in to see it.`
            : `${ctx.link.email} already has a portal account with another organization. Ask for an invite to a different email, or email us and we'll sort it out.`}
        </p>
        <p class="auth-alt">
          <a href={`/portal/login?email=${encodeURIComponent(ctx.link.email)}`}>Go to sign in</a>
        </p>
      </AuthLayout>,
    );
  }
  return c.html(<InvitePage c={c} org={ctx.org} email={ctx.link.email} name={ctx.link.name ?? ""} billing={invitedToBilling(ctx.link)} />);
});

clientPortalRoutes.post("/invite/:token", async (c) => {
  const db = c.env.DB;
  const ctx = await inviteContext(db, c.req.param("token"));
  if (!ctx) return c.html(<LinkExpired c={c} what="invite" />, 410);
  const form = await c.req.parseBody();
  const name = String(form.name ?? "").trim().slice(0, 200);
  if (!name) return c.html(<InvitePage c={c} org={ctx.org} email={ctx.link.email} name={name} billing={invitedToBilling(ctx.link)} error="Please add your name." />, 422);
  if (await emailTaken(db, ctx.link.email)) return c.redirect(`/portal/invite/${c.req.param("token")}`, 303);
  if (!(await claimLink(db, ctx.link.id))) return c.html(<LinkExpired c={c} what="invite" />, 410);
  let userId: string;
  try {
    userId = await createClientUser(db, { clientId: ctx.clientId, name, email: ctx.link.email, role: ctx.link.role, billing: invitedToBilling(ctx.link) });
  } catch {
    // Two submits at once: the second hits the unique email.
    return c.redirect(`/portal/login?email=${encodeURIComponent(ctx.link.email)}`, 303);
  }
  await logActivity(db, null, "portal", `${name} joined ${ctx.org}'s portal`);
  await startClientSession(c, userId);
  return c.redirect("/portal?ok=joined", 303);
});

/* ---------------- Overview ---------------- */

type PlannedProject = ClientOverview["projects"][number] & {
  /** Where its phases fall, once there's a plan to show. */
  plan: ReturnType<typeof roadmap<Phase>> | null;
  start: string;
  /** The plan is a proposal the client hasn't approved yet. */
  proposed: boolean;
};

/** Each project with its phases laid out in time. */
function withPlans(ov: ClientOverview, today: string): PlannedProject[] {
  return ov.projects.map((p) => {
    const phases = ov.phases.filter((x) => x.project_id === p.id);
    const quote = ov.proposals.find((q) => q.project_id === p.id);
    const proposed = !isBuilt(p.status) && Boolean(quote);
    const start = (proposed ? (JSON.parse(quote!.snapshot_json) as QuoteSnapshot).start_date : p.start_date) ?? nextMonday(today);
    return { ...p, proposed, start, plan: phases.length && (proposed || isBuilt(p.status)) ? roadmap(phases, start, today) : null };
  });
}

/** For projects with no phases to show. */
const IN_WORDS: Record<string, string> = {
  inquiry: "Plan and price within two business days",
  discovery: "Planning the work with you",
  proposal: "Proposal on its way",
  active: "Work under way",
  complete: "Finished",
  maintenance: "Looked after every month",
  lost: "Closed",
};

/** Where a project is, in a few words. */
function stageNote(p: PlannedProject): string {
  const n = p.plan?.segments.length ?? 0;
  if (p.proposed && p.plan) return `Starts ${shortDate(p.start)} once approved`;
  if (p.plan && p.plan.segments.every((s) => s.state === "done")) return `Finished ${shortDate(p.plan.end)}`;
  if (p.plan && p.plan.current >= 0) return `Phase ${p.plan.current + 1} of ${n}, until ${shortDate(p.plan.segments[p.plan.current]!.end)}`;
  if (p.plan) return `${p.phases_done} of ${n} phases done`;
  return IN_WORDS[p.status] ?? "";
}

/** Every project on one calendar, with a line for today. */
function Schedule({ projects, org, today }: { projects: PlannedProject[]; org: string; today: string }) {
  const plans = projects.filter((p) => p.plan);
  const least = (list: string[]) => list.reduce((a, b) => (a < b ? a : b));
  const most = (list: string[]) => list.reduce((a, b) => (a > b ? a : b));
  // From two months back at most, so old work doesn't squeeze what's happening now.
  const from = plans.length ? most([least(plans.map((p) => p.start)), addDays(today, -62)]) : today;
  const to = plans.length ? most([...plans.map((p) => p.plan!.end), addDays(today, 28)]) : today;
  const span = new TimeSpan(least([from, today]).slice(0, 8) + "01", to);
  return (
    <div class={plans.length ? "road" : "road road-plain"}>
      {plans.length > 0 && <TimeAxis span={span} today={today} />}
      {projects.map((p) => {
        const seen = p.plan?.segments.filter((s) => s.end >= span.from) ?? [];
        return (
          <a class="proj-card" href={`/portal/projects/${p.id}`}>
            <span class="proj-name">
              <strong>{projectName(p.name, org)}</strong>
              <span>{stageNote(p)}</span>
            </span>
            <span class="proj-track">
              {seen.length ? (
                seen.map((s) => <Bar seg={s} span={span} label proposed={p.proposed} />)
              ) : (
                <span class="proj-idle">{p.status === "maintenance" ? "Changes and updates every month" : p.status === "complete" ? "All done" : isBuilt(p.status) ? "An update every week until launch" : "Dates come with the proposal"}</span>
              )}
            </span>
            <ProjectPill status={p.status} />
          </a>
        );
      })}
    </div>
  );
}

const NEXT_STEPS: [string, string][] = [
  ["Plan and price", "Within two business days of your request."],
  ["You approve", "A fixed price for each phase, paid as it starts."],
  ["Work begins", "An update from us every week until launch."],
];

function NextSteps() {
  return (
    <section class="app-card whats-next">
      <h2>What happens next</h2>
      <ol>
        {NEXT_STEPS.map(([title, text]) => (
          <li>
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What a new client can get done while we plan their project. Gone once it's all ticked, or work begins. */
function FirstSteps({ project, done, owner }: { project: { id: string }; done: Awaited<ReturnType<typeof firstSteps>>; owner: boolean }) {
  const steps: [done: boolean, title: string, text: string, href: string][] = [
    [done.files, "Add your files", "Logos, photos, price lists, the spreadsheet you use now", `/portal/projects/${project.id}/files`],
    ...(owner ? [[done.team, "Invite your team", "Anyone who should weigh in on the plan", "/portal/team"] as [boolean, string, string, string]] : []),
    [done.message, "Tell us more", "Anything the form didn't ask about", `/portal/projects/${project.id}/messages`],
  ];
  return steps.every(([ok]) => ok) ? null : (
    <section class="app-card app-flush">
      <h2>Help us plan it well</h2>
      <ul class="ask-list">
        {steps.map(([ok, title, text, href]) => (
          <li>
            <a class={ok ? "first-step task-done" : "first-step"} href={href}>
              <i class="task-box" aria-hidden="true">
                {ok && <Icon name="check" />}
              </i>
              <span>
                <strong>{title}</strong>
                <span>{text}</span>
              </span>
              {ok ? <span class="sr-only">Done</span> : <Icon name="next" />}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

clientPortalRoutes.get("/", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const billing = seesBilling(u);
  const [ov, requests, activity, inProjects, tasks, updates, first] = await Promise.all([
    clientOverview(db, u.client_id),
    listClientRequests(db, u.client_id),
    clientActivity(db, u.client_id, { limit: 7, billing }),
    waitingByProject(db, u),
    openTasks(db, u.client_id),
    latestUpdates(db, u.client_id),
    firstSteps(db, u.client_id),
  ]);
  const org = clientLabel(u);
  const today = todayIso();
  const projects = withPlans(ov, today).filter((p) => p.status !== "lost");
  const todos = todoList({ org, today, waiting: inProjects, tasks, requests, money: billing ? ov : undefined });
  const due = ov.invoices.reduce((sum, i) => sum + i.amount_cents, 0);
  const firstDue = ov.invoices.map((i) => i.due_date).filter((d): d is string => Boolean(d)).sort()[0];
  const now = projects.find((p) => !p.proposed && p.plan && p.plan.current >= 0);
  const next = now?.plan!.segments[now.plan!.current + 1];
  // The last two weeks of updates, for the two projects heard from most recently.
  const news = updates.filter((x) => x.posted_at! > addDays(today, -14)).slice(0, 2);
  const planning = projects.every((p) => !isBuilt(p.status)) ? projects[0] : undefined;
  return c.html(
    <Page c={c} title="Overview">
      <PageTop title="Overview" sub={formatWeekday(todayIso())}>
        {projects.length > 0 && (
          <a class="btn btn-ghost" href="/portal/requests#new">
            New request
          </a>
        )}
        <a class="btn" href="/portal/projects/new">
          New project
        </a>
      </PageTop>

      <Figures
        items={[
          ...(billing
            ? [{ label: "Due now", value: formatMoney(due), note: !due ? "Nothing to pay" : firstDue ? (firstDue < today ? `Overdue since ${shortDate(firstDue)}` : `By ${shortDate(firstDue)}`) : "Ready to pay", strong: due > 0 }]
            : []),
          { label: "Waiting on you", value: String(todos.length), note: countTodos(todos) || "All caught up" },
          now
            ? { label: "Under way", value: now.plan!.segments[now.plan!.current]!.phase.name, note: `${projectName(now.name, org)}, until ${shortDate(now.plan!.segments[now.plan!.current]!.end)}` }
            : { label: "Projects", value: String(projects.length), note: projects.length === 1 ? CLIENT_PROJECT_STATUS[projects[0]!.status] : "With us" },
          ...(next ? [{ label: "Up next", value: next.phase.name, note: `${projectName(now!.name, org)}, from ${shortDate(next.start)}` }] : []),
        ]}
      />

      {todos.length > 0 && (
        <section class="app-card app-flush">
          <h2>Waiting on you</h2>
          <TodoRows todos={todos} />
        </section>
      )}

      {planning && <FirstSteps project={planning} done={first} owner={u.role === "owner"} />}

      {projects.length ? (
        <section class="app-card app-flush">
          <div class="card-head">
            <h2>Schedule</h2>
            {projects.some((p) => p.plan) && (
              <ul class="legend" aria-hidden="true">
                <li class="key-done">Done</li>
                <li class="key-now">Under way</li>
                <li class="key-next">Planned</li>
                {projects.some((p) => p.proposed) && <li class="key-proposed">Proposed</li>}
              </ul>
            )}
          </div>
          <Schedule projects={projects} org={org} today={today} />
        </section>
      ) : (
        <section class="app-card app-empty">
          <h2>No projects yet</h2>
          <p>Tell us what you want to build or fix, and we'll turn it into a plan.</p>
          <a class="btn" href="/portal/projects/new">
            Start a project
          </a>
        </section>
      )}

      {news.length > 0 && (
        <div class={news.length > 1 ? "app-grid app-grid-even" : "app-one"}>
          {news.map((x) => (
            <LatestUpdate update={x} name={projects.length > 1 ? projectName(x.project_name, org) : undefined} />
          ))}
        </div>
      )}

      {projects.some((p) => !isBuilt(p.status)) && !projects.some((p) => p.plan) && <NextSteps />}

      <div class="app-grid app-grid-even">
        <section class="app-card app-flush">
          <div class="card-head">
            <h2>Requests</h2>
            {requests.length > 0 && <a href="/portal/requests">See all</a>}
          </div>
          {requests.length ? <RequestList rows={requests.slice(0, 4)} org={org} /> : <p class="card-none">Changes and problems you send us will show here, with our replies.</p>}
        </section>
        <section class="app-card">
          <h2>Recent activity</h2>
          {activity.length ? <History items={activity} org={org} /> : <p class="card-none">Nothing yet.</p>}
        </section>
      </div>
    </Page>,
  );
});

function RequestList({ rows, org, showProject = true }: { rows: RequestRow[]; org: string; showProject?: boolean }) {
  return (
    <ul class="req-list">
      {rows.map((r) => {
        const reply = needsReply(r);
        return (
          <li>
            <a href={`/portal/requests/${r.id}`} class={reply ? "req req-reply" : "req"}>
              <span class="req-main">
                <strong>{r.title}</strong>
                {r.last_body && (
                  <span class="req-last">
                    {r.last_author === "team" ? "Built Once: " : ""}
                    {r.last_body}
                  </span>
                )}
                <span class="req-meta">
                  {showProject && `${projectName(r.project_name, org)} · `}
                  {shortDate(r.updated_at)}
                  {r.file_count > 0 && ` · ${r.file_count} ${r.file_count === 1 ? "file" : "files"}`}
                </span>
              </span>
              <span class="req-state">
                {r.urgency === "urgent" && !["done", "declined"].includes(r.status) && <Pill tone="late">Urgent</Pill>}
                {reply ? (
                  <Pill tone="action">Team replied</Pill>
                ) : needsConfirm(r) ? (
                  <Pill tone="action">Please check</Pill>
                ) : (
                  <Pill tone={requestTone(r.status)}>{REQUEST_STATUSES[r.status] ?? r.status}</Pill>
                )}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- Projects ---------------- */

clientPortalRoutes.get("/projects", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const org = clientLabel(u);
  const today = todayIso();
  const [ov, updates, inProjects, built] = await Promise.all([clientOverview(db, u.client_id), latestUpdates(db, u.client_id), waitingByProject(db, u), builtByProject(db, u.client_id)]);
  const projects = withPlans(ov, today);
  return c.html(
    <Page c={c} title="Projects">
      <PageTop title="Projects">
        <a class="btn" href="/portal/projects/new">
          New project
        </a>
      </PageTop>
      {projects.length ? (
        <section class="app-card app-flush">
          <ul class="proj-list">
            {projects.map((p) => {
              const phases = p.proposed ? 0 : (p.plan?.segments.length ?? 0);
              const update = updates.find((x) => x.project_id === p.id);
              const w = inProjects.find((x) => x.project_id === p.id);
              const [todo, fresh] = [todoCount(w), w?.messages ?? 0];
              const features = parseStoredRequirements(p.shared_requirements_json)?.features.length ?? 0;
              return (
                <li>
                  <a href={`/portal/projects/${p.id}`} class={p.status === "lost" ? "proj-row proj-closed" : "proj-row"}>
                    <span class="proj-name">
                      <strong>{projectName(p.name, org)}</strong>
                      <span>{stageNote(p)}</span>
                    </span>
                    <span class="proj-phases">
                      {phases > 0 && (
                        <>
                          <span class="meter" role="img" aria-label={`${p.phases_done} of ${phases} phases done`}>
                            {p.plan!.segments.map((s) => (
                              <i class={`is-${s.state}`} />
                            ))}
                          </span>
                          <span>
                            {p.phases_done} of {phases} phases
                            {features > 0 && built.has(p.id) && `, ${built.get(p.id)} of ${features} features`}
                          </span>
                        </>
                      )}
                    </span>
                    <span class="proj-news">
                      {update ? (
                        <>
                          <span>{update.summary}</span>
                          <small>
                            <i class={`health health-${update.health}`} title={HEALTH[update.health]} />
                            Update, {shortDate(update.posted_at)}
                          </small>
                        </>
                      ) : (
                        <small>Updated {shortDate(p.updated_at)}</small>
                      )}
                    </span>
                    <span class="proj-end">
                      {todo + fresh > 0 && (
                        <b class="count-pill">{[todo && `${todo} to do`, fresh && `${fresh} new ${fresh === 1 ? "message" : "messages"}`].filter(Boolean).join(", ")}</b>
                      )}
                      <ProjectPill status={p.status} />
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section class="app-card app-empty">
          <h2>No projects yet</h2>
          <p>Tell us what you want to build or fix, and we'll turn it into a plan.</p>
        </section>
      )}
    </Page>,
  );
});

function NewProjectPage({ c, values, error }: { c: Context<AppEnv>; values: Record<string, string>; error?: string }) {
  const type = c.req.query("type");
  return (
    <Page c={c} title="New project">
      <PageTop title="New project" crumbs={[["/portal/projects", "Projects"]]} />
      <div class="app-grid">
        <form method="post" action="/portal/projects" class="app-card stack form-card" novalidate>
          <ErrorAlert error={error} />
          <ProjectFields values={values} choices={START_CHOICES} type={isProjectType(type) ? type : undefined} />
          <div>
            <button class="btn" type="submit">
              Send to the team
            </button>
          </div>
        </form>
        <aside class="app-side">
          <NextSteps />
        </aside>
      </div>
    </Page>
  );
}

clientPortalRoutes.get("/projects/new", (c) => c.html(<NewProjectPage c={c} values={{}} />));

clientPortalRoutes.post("/projects", async (c) => {
  const u = me(c);
  const body = await c.req.parseBody({ all: true });
  const types = [body.type ?? []].flat().filter((x) => typeof x === "string");
  const values: Record<string, string> = { ...formValues(body), type: types.join(",") };
  if (!values.details || values.details.length < 10) return c.html(<NewProjectPage c={c} values={values} error="Please tell us a little about the project." />, 422);
  const projectId = await submitProjectRequest(c, {
    clientId: u.client_id,
    company: u.client_company,
    person: { name: u.name, email: u.email },
    values,
  });
  return c.redirect(`/portal/projects/${projectId}?ok=sent`, 303);
});

const STEPS = ["Request", "Discovery", "Proposal", "Build", "Launch"];
const STEP_FOR: Record<string, number> = { inquiry: 0, discovery: 1, proposal: 2, active: 3, complete: 4, maintenance: 4 };

/** The five stages of a project, as arrows leading to launch. Each can carry a date. */
function Stepper({ status, notes }: { status: string; notes: (string | null | undefined)[] }) {
  const at = STEP_FOR[status] ?? 0;
  const finished = status === "complete" || status === "maintenance";
  return (
    <ol class="stepper" aria-label="Project progress">
      {STEPS.map((label, i) => {
        const state = i < at || (finished && i === at) ? "done" : i === at ? "now" : "next";
        return (
          <li class={`step-${state}`} aria-current={state === "now" ? "step" : undefined}>
            <span>
              <strong>{label}</strong>
              <small>{notes[i] ?? (state === "done" ? "Done" : state === "now" ? "Now" : "Later")}</small>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const KIND_CHOICES: [kind: keyof typeof REQUEST_KINDS, label: string][] = [
  ["change", "Change"],
  ["bug", "Problem"],
];

function RequestForm({ action, projects, org }: { action: string; projects?: { id: string; name: string }[]; org: string }) {
  return (
    <form method="post" action={action} enctype="multipart/form-data" class="stack">
      <fieldset class="seg seg-fill">
        <legend class="sr-only">Type</legend>
        {KIND_CHOICES.map(([k, label], i) => (
          <label>
            <input type="radio" name="kind" value={k} checked={i === 0} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {projects && (
        <label>
          Project
          <select name="project_id" required>
            {projects.map((p) => (
              <option value={p.id}>{projectName(p.name, org)}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Subject
        <input name="title" maxlength={200} required />
      </label>
      <label>
        Details
        <textarea name="body" rows={4} maxlength={10000} required />
      </label>
      <AttachField label="Attach screenshots or files" />
      <label class="check">
        <input type="checkbox" name="urgent" value="1" />
        <span>Urgent: it's holding up our work</span>
      </label>
      <div>
        <button class="btn" type="submit">
          Send request
        </button>
      </div>
    </form>
  );
}

const PLAN_STATE: Record<string, [string, Tone]> = {
  pending: ["Ready to start", "action"],
  active: ["Active", "live"],
  past_due: ["Payment issue", "late"],
  paused: ["Paused", "quiet"],
  canceled: ["Canceled", "quiet"],
};

/** A document or bill in a project's list. */
function DocRow({ href, kind, title, sub, amount, tone, state }: { href: string; kind: string; title: string; sub?: string; amount?: string; tone: Tone; state: string }) {
  return (
    <li>
      <a href={href} class="doc-row">
        <span class="doc-kind">{kind}</span>
        <span class="doc-main">
          <strong>{title}</strong>
          {sub && <span>{sub}</span>}
        </span>
        <span class="doc-amount">{amount}</span>
        <Pill tone={tone}>{state}</Pill>
      </a>
    </li>
  );
}

clientPortalRoutes.get("/projects/:id", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const org = clientLabel(u);
  const frame = await loadFrame(c);
  if (!frame) return c.notFound();
  const { project, name } = frame;
  const billing = seesBilling(u);
  const [view, team, activity, updates, tasks, progress, requests, ov, first] = await Promise.all([
    clientProjectView(db, project),
    listClientUsers(db, u.client_id),
    clientActivity(db, u.client_id, { projectId: project.id, limit: 6, billing }),
    listUpdates(db, project.id, { posted: true }),
    listTasks(db, project.id),
    buildProgress(db, project.id),
    listClientRequests(db, u.client_id),
    billing ? clientOverview(db, u.client_id) : undefined,
    firstSteps(db, u.client_id),
  ]);
  const today = todayIso();
  const care = view.plans.find((m) => m.status === "active");
  const use = care && (await planUse(db, [care.id], today)).get(care.id);
  const features = inOrder(parseStoredRequirements(project.shared_requirements_json)?.features ?? []);
  const todos = todoList({
    org,
    today,
    waiting: frame.waiting ? [frame.waiting] : [],
    tasks: tasks.filter((t) => !t.done_at).map((t) => ({ ...t, project_name: project.name })),
    requests,
    money: ov,
    inside: project.id,
  });
  const quote = view.quotes.find((q) => q.status === "sent" || q.status === "accepted");
  const proposed = !isBuilt(project.status);
  const start = project.start_date ?? (quote ? (JSON.parse(quote.snapshot_json) as QuoteSnapshot).start_date : nextMonday(today));
  const plan = view.showPlan && view.phases.length ? roadmap(view.phases, start, today) : null;
  const span = plan && new TimeSpan(start, plan.end);
  const sum = (status: string) => view.invoices.filter((i) => i.status === status).reduce((n, i) => n + i.amount_cents, 0);
  const [paid, due, later] = [sum("paid"), sum("open"), sum("draft")];
  const billed = paid + due + later;
  const docs = view.quotes.length + view.invoices.length + view.plans.length;
  const err = requestError(c, "Please add a subject and a few words of detail.");
  const done = plan?.segments.filter((s) => s.state === "done").length ?? 0;
  return c.html(
    <Page c={c} title={name}>
      <ProjectTop frame={frame} tab="">
        {quote?.status === "sent" && billing && (
          <a class="btn" href={`/p/${quote.token}`}>
            Review proposal
          </a>
        )}
        <a class="btn btn-ghost" href="#new">
          New request
        </a>
      </ProjectTop>
      {project.status === "lost" ? (
        <p class="alert alert-info">This project is closed. If anything changes, start a new project or send a request and we'll pick it back up.</p>
      ) : (
        <Stepper
          status={project.status}
          notes={[
            shortDate(project.created_at),
            null,
            quote && (quote.status === "accepted" ? `Approved ${shortDate(quote.accepted_at)}` : "Ready to approve"),
            plan && project.status === "active" ? `${done} of ${plan.segments.length} phases done` : null,
            plan && (project.status === "active" ? `Planned for ${shortDate(plan.end)}` : proposed ? null : shortDate(plan.end)),
          ]}
        />
      )}

      <div class="app-grid">
        <div class="app-col">
          {todos.length > 0 && project.status !== "lost" && (
            <section class="app-card app-flush">
              <h2>Waiting on you</h2>
              <TodoRows todos={todos} />
            </section>
          )}

          {!isBuilt(project.status) && project.status !== "lost" && <FirstSteps project={project} done={first} owner={u.role === "owner"} />}

          {updates[0] && <LatestUpdate update={updates[0]} />}

          {plan && span && (
            <section class="app-card app-flush">
              <div class="card-head">
                <h2>{proposed ? "Proposed plan" : "Plan"}</h2>
                <span class="card-note">
                  {shortDate(start)} to {shortDate(plan.end)}
                </span>
              </div>
              <div class="gantt">
                <TimeAxis span={span} today={today} />
                {plan.segments.map((s, i) => (
                  <details class={`gantt-row gantt-${s.state}`} open={!proposed && s.state === "now"}>
                    <summary>
                      <span class="gantt-name">
                        <b>{s.state === "done" ? <Icon name="check" /> : i + 1}</b>
                        {s.phase.name}
                      </span>
                      <span class="gantt-track">
                        <Bar seg={s} span={span} proposed={proposed} />
                      </span>
                      <span class="gantt-dates">{s.state === "done" ? "Done" : s.state === "now" ? "Under way" : shortDate(s.start)}</span>
                    </summary>
                    <div class="gantt-more">
                      {s.phase.description && <p>{s.phase.description}</p>}
                      {s.phase.deliverables && (
                        <ul>
                          {lines(s.phase.deliverables).map((d) => (
                            <li>{d}</li>
                          ))}
                        </ul>
                      )}
                      <p class="gantt-when">
                        {shortDate(s.start)} to {shortDate(s.end)}
                      </p>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}

          {!plan && project.status !== "lost" && !isBuilt(project.status) && <NextSteps />}

          {billing && (
            <section class="app-card app-flush">
              <h2>Proposals and billing</h2>
              {billed > 0 && (
                <div class="paid">
                  <div class="paid-bar" role="img" aria-label={`${formatMoney(paid)} of ${formatMoney(billed)} paid`}>
                    {paid > 0 && <i class="is-paid" style={`flex-grow:${paid}`} />}
                    {due > 0 && <i class="is-due" style={`flex-grow:${due}`} />}
                    {later > 0 && <i class="is-later" style={`flex-grow:${later}`} />}
                  </div>
                  <ul>
                    <li class="is-paid">
                      Paid <strong>{formatMoney(paid)}</strong>
                    </li>
                    {due > 0 && (
                      <li class="is-due">
                        Due now <strong>{formatMoney(due)}</strong>
                      </li>
                    )}
                    {later > 0 && (
                      <li class="is-later">
                        Later <strong>{formatMoney(later)}</strong>
                      </li>
                    )}
                  </ul>
                </div>
              )}
              {docs ? (
                <ul class="doc-list">
                  {view.quotes.map((q) => (
                    <DocRow
                      href={`/p/${q.token}`}
                      kind="Proposal"
                      title={q.number}
                      sub={shortDate(q.sent_at ?? q.created_at)}
                      amount={formatMoney(q.total_cents)}
                      tone={q.status === "sent" ? "action" : q.status === "accepted" ? "done" : "quiet"}
                      state={q.status === "sent" ? "Review" : q.status === "accepted" ? "Accepted" : "Declined"}
                    />
                  ))}
                  {view.invoices.map((i) => {
                    const late = i.status === "open" && i.due_date && i.due_date < today;
                    return (
                      <DocRow
                        href={`/i/${i.token}`}
                        kind="Invoice"
                        title={invoiceTitle({ description: i.description, project_name: project.name })}
                        sub={[i.number, i.status === "open" && i.due_date && `due ${shortDate(i.due_date)}`, i.status === "paid" && `paid ${shortDate(i.paid_at)}`].filter(Boolean).join(" · ")}
                        amount={formatMoney(i.amount_cents)}
                        tone={late ? "late" : i.status === "open" ? "action" : i.status === "paid" ? "done" : "quiet"}
                        state={late ? "Overdue" : i.status === "open" ? "Due" : i.status === "paid" ? "Paid" : "Scheduled"}
                      />
                    );
                  })}
                  {view.plans.map((m) => {
                    const [state, tone] = PLAN_STATE[m.status] ?? [m.status, "quiet" as Tone];
                    return <DocRow href={`/m/${m.token}`} kind="Care plan" title={m.name} sub={`${m.hours_included}h a month`} amount={`${formatMoney(m.monthly_cents)}/mo`} tone={tone} state={state} />;
                  })}
                </ul>
              ) : (
                <p class="card-none">The proposal will appear here, then an invoice as each phase starts.</p>
              )}
            </section>
          )}

          <section class="app-card app-flush" id="requests">
            <h2>Requests</h2>
            {view.requests.length > 0 ? (
              <RequestList rows={view.requests} org={org} showProject={false} />
            ) : (
              <p class="card-none">Changes and problems you send us will show here, with our replies.</p>
            )}
            <details class="req-new" id="new" open={Boolean(err)}>
              <summary>
                <Icon name="plus" />
                New request
              </summary>
              <ErrorAlert error={err} />
              <RequestForm action={`/portal/projects/${project.id}/requests`} org={org} />
            </details>
          </section>
        </div>

        <aside class="app-side">
          {/* Until the requirements are written up, this is what we're working from. */}
          {!project.requirements_shared_at && !isBuilt(project.status) && view.intake.map((n) => <AskedFor note={n} />)}
          {features.length > 0 && progress.size > 0 && (
            <section class="app-card">
              <div class="card-head">
                <h2>What we're building</h2>
                <a href={`/portal/projects/${project.id}/requirements`}>See all</a>
              </div>
              <BuildMeter ordered={features} progress={progress} />
              <ul class="built-list">
                {features
                  .filter((f) => ["building", "ready"].includes(progress.get(f.id)?.status ?? ""))
                  .slice(0, 5)
                  .map((f) => (
                    <li>
                      <a href={`/portal/projects/${project.id}/requirements/${f.id}`}>{f.title}</a>
                      <span>{BUILD_STATUSES[progress.get(f.id)!.status]}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
          {care && use && (
            <section class="app-card">
              <h2>{care.name} care plan</h2>
              <HoursUsed used={use.used} included={care.hours_included} />
              {use.recent.length > 0 && (
                <ul class="built-list">
                  {use.recent.map((l) => (
                    <li>
                      <span>{l.description}</span>
                      <span>
                        {shortDate(l.work_date)}, {l.hours}h
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {activity.length > 0 && (
            <section class="app-card">
              <div class="card-head">
                <h2>History</h2>
                <a href={`/portal/projects/${project.id}/timeline`}>Timeline</a>
              </div>
              <History items={activity} org={org} />
            </section>
          )}
          <People team={team} user={u} org={org} />
        </aside>
      </div>
    </Page>,
  );
});

clientPortalRoutes.route("/projects", workspaceRoutes);
clientPortalRoutes.route("/projects", progressRoutes);
clientPortalRoutes.get("/messages", messagesPage);
clientPortalRoutes.get("/files/:fileId", clientFile);

/* ---------------- Requests ---------------- */

/** What went wrong with a request or reply, from ?err=. */
const requestError = (c: Context<AppEnv>, missing: string) => {
  const err = c.req.query("err") ?? "";
  return err === "request" ? missing : (WRITE_ERRORS[err] ?? undefined);
};

/** Reads what a client is sending on a request: the form and its files, checked. */
async function readSent(c: Context<AppEnv>): Promise<{ form: Record<string, unknown>; uploads: Upload[] } | { error: string }> {
  const { files, ...rest } = await c.req.parseBody({ all: true });
  const uploads = await readUploads(files, { documents: true });
  return Array.isArray(uploads) ? { form: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, [v].flat()[0]])), uploads } : { error: uploads.code };
}

/** Its id, or what stopped it. */
async function sendNewRequest(c: Context<AppEnv>, project: ProjectWithClient, form: Record<string, unknown>, uploads: Upload[]): Promise<{ id: string } | { error: string }> {
  const u = me(c);
  const title = String(form.title ?? "").trim().slice(0, 200);
  const body = String(form.body ?? "").trim().slice(0, 10000);
  const kind = isRequestKind(form.kind) ? form.kind : "change";
  if (title.length < 3 || body.length < 3) return { error: "request" };
  if (!(await clientRoom(c.env.DB, project.id, uploads))) return { error: "full" };
  const urgent = form.urgent === "1";
  const id = await createRequest(c.env.DB, { projectId: project.id, user: { id: u.id, name: u.name }, kind, title, body, urgent, uploads });
  c.executionCtx.waitUntil(
    notifyOwner(
      c.env,
      `${urgent ? "Urgent" : "New"} request: ${title}`,
      `${u.name} (${clientLabel(u)}) on ${project.name}\n${REQUEST_KINDS[kind]}${uploads.length ? `, ${uploads.length} attached` : ""}\n\n${body}\n\nReply: ${absoluteUrl(c, `/admin/requests/${id}`)}`,
    ),
  );
  return { id };
}

clientPortalRoutes.post("/projects/:id/requests", async (c) => {
  const u = me(c);
  const project = await getClientProject(c.env.DB, u.client_id, c.req.param("id"));
  if (!project) return c.notFound();
  const sent = await readSent(c);
  const done = "error" in sent ? sent : await sendNewRequest(c, project, sent.form, sent.uploads);
  if ("error" in done) return c.redirect(`/portal/projects/${project.id}?err=${done.error}#requests`, 303);
  return c.redirect(`/portal/requests/${done.id}?ok=request`, 303);
});

const SHOW: Record<string, [label: string, keep: (r: RequestRow) => boolean]> = {
  open: ["Open", (r) => r.status === "open" || r.status === "in_progress"],
  closed: ["Closed", (r) => r.status === "done" || r.status === "declined"],
};

clientPortalRoutes.get("/requests", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const org = clientLabel(u);
  const [all, nav] = await Promise.all([listClientRequests(db, u.client_id), portalNav(db, u)]);
  const show = SHOW[c.req.query("show") ?? ""] ? c.req.query("show")! : "all";
  const rows = show === "all" ? all : all.filter(SHOW[show]![1]);
  const err = requestError(c, "Please pick a project and add a subject and a few words of detail.");
  return c.html(
    <Page c={c} title="Requests">
      <PageTop title="Requests" sub="Changes and problems, followed until they're done." />
      <div class="app-grid">
        <section class="app-card app-flush">
          {all.length > 0 && (
            <nav class="tabs" aria-label="Show">
              {[["all", "All", all.length] as const, ...Object.entries(SHOW).map(([k, [label, keep]]) => [k, label, all.filter(keep).length] as const)].map(([k, label, n]) => (
                <a href={k === "all" ? "/portal/requests" : `/portal/requests?show=${k}`} aria-current={show === k ? "page" : undefined}>
                  {label} <span>{n}</span>
                </a>
              ))}
            </nav>
          )}
          {rows.length ? <RequestList rows={rows} org={org} /> : <p class="card-none">{all.length ? "Nothing here." : "No requests yet. Send one whenever something needs changing."}</p>}
        </section>
        <aside class="app-side">
          <section class="app-card" id="new">
            <h2>New request</h2>
            <ErrorAlert error={err} />
            {nav.projects.length ? (
              <RequestForm action="/portal/requests" projects={nav.projects} org={org} />
            ) : (
              <p class="card-none">
                Requests belong to a project. <a href="/portal/projects/new">Start one</a> first.
              </p>
            )}
          </section>
        </aside>
      </div>
    </Page>,
  );
});

clientPortalRoutes.post("/requests", async (c) => {
  const u = me(c);
  const sent = await readSent(c);
  if ("error" in sent) return c.redirect(`/portal/requests?err=${sent.error}#new`, 303);
  const project = await getClientProject(c.env.DB, u.client_id, String(sent.form.project_id ?? ""));
  const done = project ? await sendNewRequest(c, project, sent.form, sent.uploads) : { error: "request" };
  if ("error" in done) return c.redirect(`/portal/requests?err=${done.error}#new`, 303);
  return c.redirect(`/portal/requests/${done.id}?ok=request`, 303);
});

async function loadOwnRequest(c: Context<AppEnv>) {
  const r = await getRequest(c.env.DB, c.req.param("id") ?? "");
  return r && r.client_id === me(c).client_id ? r : null;
}

clientPortalRoutes.get("/requests/:id", async (c) => {
  const r = await loadOwnRequest(c);
  if (!r) return c.notFound();
  const u = me(c);
  const org = clientLabel(u);
  const messages = await requestMessages(c.env.DB, r);
  const closed = r.status === "done" || r.status === "declined";
  const err = WRITE_ERRORS[c.req.query("err") ?? ""];
  const people = [...new Map(messages.map((m) => [m.author_name, m])).values()];
  return c.html(
    <Page c={c} title={r.title}>
      <PageTop title={r.title} crumbs={[["/portal/requests", "Requests"]]} pill={<Pill tone={requestTone(r.status)}>{REQUEST_STATUSES[r.status] ?? r.status}</Pill>} />
      <div class="app-grid">
        <section class="app-card thread">
          {messages.map((m) => (
            <article class={`msg msg-${m.author}`}>
              <Avatar name={m.author_name} team={m.author === "team"} />
              <div>
                <header>
                  <strong>{m.author_name}</strong>
                  <When at={m.created_at} />
                </header>
                {m.body && <p class="prewrap">{raw(linkify(m.body))}</p>}
                <Attachments files={m.files} base="/portal/files" />
              </div>
            </article>
          ))}
          {needsConfirm(r) && (
            <form method="post" action={`/portal/requests/${r.id}/confirm`} class="confirm">
              <p>
                <strong>{r.kind === "bug" ? "Is it fixed?" : "Is it how you wanted it?"}</strong> We've marked this as done. If something's still off, reply below and it opens again.
              </p>
              <button class="btn" type="submit">
                {r.kind === "bug" ? "Yes, it's fixed" : "Yes, all good"}
              </button>
            </form>
          )}
          <form method="post" action={`/portal/requests/${r.id}/reply`} enctype="multipart/form-data" class="msg-reply">
            <Avatar name={u.name} />
            <div class="write">
              <ErrorAlert error={err} />
              <label>
                <span class="sr-only">Reply</span>
                <textarea name="body" rows={3} maxlength={10000} required placeholder="Write a reply" data-send />
              </label>
              <div class="write-go">
                <AttachField />
                <button class="btn btn-small" type="submit">
                  Send reply
                </button>
              </div>
              {closed && <p class="hint">This request is {r.status === "done" ? "done" : "closed"}. A reply opens it again.</p>}
            </div>
          </form>
        </section>
        <aside class="app-side">
          <section class="app-card brief">
            <h2>Details</h2>
            <dl>
              <dt>Project</dt>
              <dd>
                <a href={`/portal/projects/${r.project_id}`}>{projectName(r.project_name, org)}</a>
              </dd>
              <dt>Type</dt>
              <dd>
                {REQUEST_KINDS[r.kind] ?? r.kind}
                {r.urgency === "urgent" && ", urgent"}
              </dd>
              <dt>Sent</dt>
              <dd>{shortDate(r.created_at)}</dd>
              <dt>Updated</dt>
              <dd>{shortDate(r.updated_at)}</dd>
              {r.confirmed_at && (
                <>
                  <dt>Checked</dt>
                  <dd>
                    {r.confirmed_by}, {shortDate(r.confirmed_at)}
                  </dd>
                </>
              )}
            </dl>
          </section>
          <section class="app-card">
            <h2>In this conversation</h2>
            <ul class="people">
              {people.map((m) => (
                <li>
                  <Avatar name={m.author_name} team={m.author === "team"} />
                  <span>
                    {m.author_name} <small>{m.author === "team" ? "Project team" : m.user_id === u.id ? "You" : org}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </Page>,
  );
});

clientPortalRoutes.post("/requests/:id/reply", async (c) => {
  const u = me(c);
  const r = await loadOwnRequest(c);
  if (!r) return c.notFound();
  const sent = await readSent(c);
  if ("error" in sent) return c.redirect(`/portal/requests/${r.id}?err=${sent.error}`, 303);
  const { uploads } = sent;
  const body = String(sent.form.body ?? "").trim().slice(0, 10000);
  if (!body && !uploads.length) return c.redirect(`/portal/requests/${r.id}?err=empty`, 303);
  if (!(await clientRoom(c.env.DB, r.project_id, uploads))) return c.redirect(`/portal/requests/${r.id}?err=full`, 303);
  await addRequestMessage(c.env.DB, r, { author: "client", userId: u.id, authorName: u.name, body, uploads });
  c.executionCtx.waitUntil(
    notifyOwner(
      c.env,
      `Reply on: ${r.title}`,
      `${u.name} (${clientLabel(u)}) wrote:\n\n${body || "Sent a file."}${body && uploads.length ? `\n\n${uploads.length} attached` : ""}\n\nReply: ${absoluteUrl(c, `/admin/requests/${r.id}`)}`,
    ),
  );
  return c.redirect(`/portal/requests/${r.id}?ok=reply`, 303);
});

clientPortalRoutes.post("/requests/:id/confirm", async (c) => {
  const r = await loadOwnRequest(c);
  if (!r) return c.notFound();
  const done = await confirmRequest(c.env.DB, r, me(c).name);
  return c.redirect(`/portal/requests/${r.id}${done ? "?ok=confirmed" : ""}`, 303);
});

/* ---------------- Search ---------------- */

clientPortalRoutes.get("/search", async (c) => {
  const u = me(c);
  const q = (c.req.query("q") ?? "").trim().slice(0, 100);
  const found = q.length > 1 ? await searchPortal(c.env.DB, { id: u.client_id, org: clientLabel(u), billing: seesBilling(u) }, q) : [];
  const groups = SEARCH_GROUPS.map((g) => [g, found.filter((f) => f.group === g)] as const).filter(([, rows]) => rows.length);
  return c.html(
    <Page c={c} title={q ? `Search: ${q}` : "Search"}>
      <PageTop title="Search" />
      <form action="/portal/search" class="search-form" role="search">
        <label>
          <span class="sr-only">Search the portal</span>
          <Icon name="search" />
          <input type="search" name="q" value={q} maxlength={100} placeholder="Messages, files, requirements, invoices" autofocus={!found.length} />
        </label>
        <button class="btn" type="submit">
          Search
        </button>
      </form>
      {groups.length > 0 ? (
        <div class="app-card app-flush found">
          {groups.map(([g, rows]) => (
            <section>
              <h2>{g}</h2>
              <ul>
                {rows.map((f) => (
                  <li>
                    <a href={f.href} {...(f.group === "Files" ? { target: "_blank", rel: "noopener" } : {})}>
                      <strong>{f.title}</strong>
                      {f.excerpt && <span>{f.excerpt}</span>}
                      <small>{[f.project, f.at && shortDate(f.at)].filter(Boolean).join(" · ")}</small>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <section class="app-card app-empty">
          <h2>{q.length > 1 ? `Nothing found for "${q}"` : "Search everything in one go"}</h2>
          <p>{q.length > 1 ? "Try fewer words, or part of a word." : "Projects, requirements, mockups, messages, requests and files."}</p>
        </section>
      )}
    </Page>,
  );
});

/* ---------------- Billing ---------------- */

clientPortalRoutes.get("/billing", async (c) => {
  const u = me(c);
  if (!seesBilling(u)) {
    return c.html(
      <Page c={c} title="Billing">
        <PageTop title="Billing" />
        <section class="app-card app-empty">
          <h2>Billing is off for your account</h2>
          <p>An owner on your team can turn it on, on the Team page.</p>
        </section>
      </Page>,
      403,
    );
  }
  const org = clientLabel(u);
  const today = todayIso();
  const b = await clientBilling(c.env.DB, u.client_id, { scheduled: true });
  const use = await planUse(c.env.DB, b.plans.filter((m) => m.status === "active").map((m) => m.id), today);
  const t = billingTotals(b);
  const monthly = b.plans.filter((m) => m.status === "active").reduce((n, m) => n + m.monthly_cents, 0);
  const nothing = !b.invoices.length && !b.proposals.length && !b.plans.length;
  return c.html(
    <Page c={c} title="Billing">
      <PageTop title="Billing" />
      <Figures
        items={[
          { label: "Due now", value: formatMoney(t.due), note: !t.due ? "Nothing to pay" : t.next ? (t.next < today ? `Overdue since ${shortDate(t.next)}` : `By ${shortDate(t.next)}`) : "Ready to pay", strong: t.due > 0 },
          { label: "Coming up", value: formatMoney(t.later), note: "Billed as each phase starts" },
          { label: "Paid so far", value: formatMoney(t.paid), note: "All projects" },
          ...(monthly ? [{ label: "Care plans", value: formatMoney(monthly), note: "A month" }] : []),
        ]}
      />
      <div class="app-card app-flush bills">
        {nothing ? <p class="card-none">Nothing here yet. Proposals and invoices will show up as your project gets going.</p> : <BillingLists b={b} org={org} today={today} use={use} />}
      </div>
      {!nothing && <p class="app-fine">{c.get("settings").payment_instructions}</p>}
    </Page>,
  );
});

/* ---------------- Team ---------------- */

interface InviteResult {
  email: string;
  link: string;
  emailed: boolean;
}

async function teamPage(c: Context<AppEnv>, opts: { invite?: InviteResult; error?: string; values?: Record<string, string> } = {}) {
  const u = me(c);
  const db = c.env.DB;
  const [team, invites] = await Promise.all([listClientUsers(db, u.client_id), pendingInvites(db, u.client_id)]);
  const owner = u.role === "owner";
  const v = opts.values ?? {};
  return (
    <Page c={c} title="Team">
      <PageTop title="Team" sub="Everyone here can see all projects and send requests. Owners choose who sees billing." />
      <div class="app-grid">
        <div class="app-col">
          <section class="app-card app-flush">
            <h2>
              People <span class="count">{team.length}</span>
            </h2>
            <ul class="member-list">
              {team.map((p) => (
                <MemberRow person={p} me={u} owner={owner} />
              ))}
            </ul>
          </section>
          {invites.length > 0 && (
            <section class="app-card app-flush">
              <h2>Invited</h2>
              <ul class="member-list">
                {invites.map((i) => (
                  <li class="member">
                    <Avatar name={i.name || i.email} />
                    <span class="member-main">
                      <strong>{i.name || i.email}</strong>
                      <span>{i.email}</span>
                    </span>
                    <span class="member-seen">Expires {shortDate(i.expires_at)}</span>
                    <Pill tone="quiet">{i.role === "member" && !i.billing ? "Member, no billing" : CLIENT_ROLES[i.role]}</Pill>
                    {owner && (
                      <span class="member-actions">
                        <form method="post" action={`/portal/team/invites/${i.id}/revoke`}>
                          <button class="linklike" type="submit">
                            Cancel invite
                          </button>
                        </form>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside class="app-side">
          <section class="app-card">
            <h2>Invite someone</h2>
            {opts.invite && (
              <div class="alert alert-ok" role="status">
                <p>
                  {opts.invite.emailed
                    ? `We emailed an invite to ${opts.invite.email}. You can also send them this link:`
                    : `Invite ready. Send this link to ${opts.invite.email}. It works once, for 14 days.`}
                </p>
                <div class="copy-field">
                  <input readonly value={opts.invite.link} aria-label="Invite link" />
                  <button type="button" class="btn btn-small" data-copy={opts.invite.link}>
                    Copy
                  </button>
                </div>
              </div>
            )}
            {owner ? (
              <form method="post" action="/portal/team/invite" class="stack">
                <ErrorAlert error={opts.error} />
                <label>
                  Name
                  <input name="name" autocomplete="off" value={v.name ?? ""} />
                </label>
                <label>
                  Work email
                  <input name="email" type="email" autocomplete="off" required value={v.email ?? ""} />
                </label>
                <fieldset>
                  <legend>Role</legend>
                  <div class="seg seg-fill">
                    <label>
                      <input type="radio" name="role" value="member" checked={v.role !== "owner"} />
                      <span>Member</span>
                    </label>
                    <label>
                      <input type="radio" name="role" value="owner" checked={v.role === "owner"} />
                      <span>Owner</span>
                    </label>
                  </div>
                  <p class="hint">Owners can also invite and remove people.</p>
                </fieldset>
                <label class="check">
                  <input type="checkbox" name="billing" value="1" checked={!v.email || v.billing === "1"} />
                  <span>Can see prices, proposals and invoices</span>
                </label>
                <button class="btn btn-block" type="submit">
                  Create invite
                </button>
              </form>
            ) : (
              <p class="card-none">Ask an owner on your team to invite people.</p>
            )}
          </section>
        </aside>
      </div>
    </Page>
  );
}

function MemberRow({ person, me: u, owner }: { person: ClientUser; me: PortalUser; owner: boolean }) {
  const self = person.id === u.id;
  return (
    <li class="member">
      <Avatar name={person.name} />
      <span class="member-main">
        <strong>
          {person.name}
          {self && <small> You</small>}
        </strong>
        <span>{person.email}</span>
      </span>
      <span class="member-seen">{person.last_login_at ? `Last here ${shortDate(person.last_login_at)}` : "Not signed in yet"}</span>
      <Pill tone={person.role === "owner" ? "info" : "quiet"}>{seesBilling(person) ? CLIENT_ROLES[person.role] : "Member, no billing"}</Pill>
      {owner && (
        <span class="member-actions">
          {!self && (
            <>
              {person.role === "member" && (
                <form method="post" action={`/portal/team/${person.id}/billing`}>
                  <input type="hidden" name="billing" value={person.billing ? "" : "1"} />
                  <button class="linklike" type="submit">
                    {person.billing ? "Hide billing" : "Show billing"}
                  </button>
                </form>
              )}
              <form method="post" action={`/portal/team/${person.id}/role`}>
                <input type="hidden" name="role" value={person.role === "owner" ? "member" : "owner"} />
                <button class="linklike" type="submit">
                  {person.role === "owner" ? "Make member" : "Make owner"}
                </button>
              </form>
              <form method="post" action={`/portal/team/${person.id}/remove`} data-confirm={`Remove ${person.name}? They'll lose access right away.`}>
                <button class="linklike danger" type="submit">
                  Remove
                </button>
              </form>
            </>
          )}
        </span>
      )}
    </li>
  );
}

clientPortalRoutes.get("/team", async (c) => c.html(await teamPage(c)));

clientPortalRoutes.post("/team/invite", async (c) => {
  const u = me(c);
  if (u.role !== "owner") return c.text("Only an owner can invite people.", 403);
  const db = c.env.DB;
  const values = formValues(await c.req.parseBody());
  const email = normalizeEmail(values.email ?? "");
  const role = isClientRole(values.role) ? values.role : "member";
  const billing = role === "owner" || values.billing === "1";
  if (!email || !isEmail(email)) return c.html(await teamPage(c, { error: "Please add a valid email.", values }), 422);
  const taken = await emailTaken(db, email);
  if (taken) {
    const error =
      taken.client_id === u.client_id
        ? `${email} is already on your team.`
        : `${email} already has a portal account with another organization. Use a different email, or email us and we'll sort it out.`;
    return c.html(await teamPage(c, { error, values }), 422);
  }
  const { token } = await createLink(db, { kind: "invite", clientId: u.client_id, email, name: values.name || null, role, billing, createdBy: `client:${u.id}` });
  const link = absoluteUrl(c, `/portal/invite/${token}`);
  const org = clientLabel(u);
  const emailed = await sendEmail(
    c.env,
    email,
    `${u.name} invited you to ${org} on Built Once`,
    `${u.name} invited you to the Built Once client portal for ${org}, where you can follow projects, ${billing ? "review proposals and invoices, " : "review mockups, "}and send requests to the team.\n\nAccept the invite:\n${link}\n\nThe link works once, for 14 days.`,
  );
  await logActivity(db, null, "portal", `${u.name} invited ${email} to ${org}'s portal`);
  return c.html(await teamPage(c, { invite: { email, link, emailed } }));
});

async function teammate(c: Context<AppEnv>) {
  const u = me(c);
  if (u.role !== "owner") return null;
  const person = await c.env.DB.prepare("SELECT id, client_id, role, name FROM client_users WHERE id = ?")
    .bind(c.req.param("userId") ?? "")
    .first<{ id: string; client_id: string; role: string; name: string }>();
  return person && person.client_id === u.client_id && person.id !== u.id ? person : null;
}

clientPortalRoutes.post("/team/:userId/role", async (c) => {
  const person = await teammate(c);
  if (!person) return c.notFound();
  const form = await c.req.parseBody();
  const role = isClientRole(form.role) ? form.role : "member";
  await c.env.DB.prepare("UPDATE client_users SET role = ?, updated_at = ? WHERE id = ?").bind(role, nowIso(), person.id).run();
  return c.redirect("/portal/team?ok=role", 303);
});

clientPortalRoutes.post("/team/:userId/billing", async (c) => {
  const person = await teammate(c);
  if (!person || person.role === "owner") return c.notFound();
  const on = (await c.req.parseBody()).billing === "1";
  await c.env.DB.prepare("UPDATE client_users SET billing = ?, updated_at = ? WHERE id = ?").bind(on ? 1 : 0, nowIso(), person.id).run();
  return c.redirect(`/portal/team?ok=${on ? "billing" : "nobilling"}`, 303);
});

clientPortalRoutes.post("/team/:userId/remove", async (c) => {
  const person = await teammate(c);
  if (!person) return c.notFound();
  // Sessions go with the person (ON DELETE CASCADE); their requests stay, with their name on each message.
  await c.env.DB.prepare("DELETE FROM client_users WHERE id = ?").bind(person.id).run();
  await logActivity(c.env.DB, null, "portal", `${me(c).name} removed ${person.name} from ${clientLabel(me(c))}'s portal`);
  return c.redirect("/portal/team?ok=removed", 303);
});

clientPortalRoutes.post("/team/invites/:linkId/revoke", async (c) => {
  const u = me(c);
  if (u.role !== "owner") return c.text("Only an owner can cancel invites.", 403);
  await c.env.DB.prepare("DELETE FROM client_links WHERE id = ? AND client_id = ? AND kind = 'invite' AND used_at IS NULL")
    .bind(c.req.param("linkId"), u.client_id)
    .run();
  return c.redirect("/portal/team?ok=revoked", 303);
});

/* ---------------- Account ---------------- */

async function accountPage(c: Context<AppEnv>, error?: string) {
  const u = me(c);
  const s = c.get("settings");
  const others = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM client_sessions WHERE user_id = ? AND id != ? AND expires_at > ?")
    .bind(u.id, (await currentSessionId(c)) ?? "", nowIso())
    .first<{ n: number }>();
  const otherCount = others?.n ?? 0;
  return (
    <Page c={c} title="Account">
      <PageTop title="Account" />
      <div class="app-card app-flush settings">
        <form method="post" action="/portal/account" class="setting">
          <h2>Profile</h2>
          <div class="stack">
            <ErrorAlert error={error} />
            <label>
              Name
              <input name="name" autocomplete="name" required value={u.name} />
            </label>
            <label>
              Email
              <input type="email" value={u.email} disabled />
              <span class="hint">
                To change it, email <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>.
              </span>
            </label>
            <div>
              <button class="btn" type="submit">
                Save
              </button>
            </div>
          </div>
        </form>
        <section class="setting">
          <h2>Organization</h2>
          <p>
            {clientLabel(u)}, {CLIENT_ROLES[u.role].toLowerCase()}
          </p>
        </section>
        <section class="setting">
          <h2>Signing in</h2>
          <div class="stack">
            <p>
              {emailConfigured(c.env) ? (
                <>
                  There's no password. We email a code to <strong>{u.email}</strong> each time.
                </>
              ) : (
                <>
                  There's no password. For another device, ask us for a sign-in link at{" "}
                  <a href={`mailto:${s.contact_email}?subject=Portal%20sign-in%20link`}>{s.contact_email}</a>.
                </>
              )}{" "}
              Each device stays signed in for 30 days.
            </p>
            <p class="hint">{otherCount === 0 ? "You're not signed in anywhere else." : `Also signed in on ${otherCount} other ${otherCount === 1 ? "device" : "devices"}.`}</p>
            {otherCount > 0 && (
              <form method="post" action="/portal/account/sessions">
                <button class="btn btn-ghost" type="submit">
                  Sign out other devices
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </Page>
  );
}

clientPortalRoutes.get("/account", async (c) => c.html(await accountPage(c)));

clientPortalRoutes.post("/account", async (c) => {
  const u = me(c);
  const form = await c.req.parseBody();
  const name = String(form.name ?? "").trim().slice(0, 200);
  if (!name) return c.html(await accountPage(c, "Please add your name."), 422);
  await c.env.DB.prepare("UPDATE client_users SET name = ?, updated_at = ? WHERE id = ?").bind(name, nowIso(), u.id).run();
  return c.redirect("/portal/account?ok=profile", 303);
});

clientPortalRoutes.post("/account/sessions", async (c) => {
  await endOtherSessions(c.env.DB, me(c).id, await currentSessionId(c));
  return c.redirect("/portal/account?ok=others", 303);
});
