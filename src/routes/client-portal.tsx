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
  startClientSession,
} from "../lib/accounts";
import { emailConfigured, notifyOwner, sendEmail } from "../lib/email";
import { type SendResult, type SignupDetails, completeSignup, sendSignIn, sendSignupConfirmation } from "../lib/signin";
import { cleanCode } from "../lib/tokens";
import { nextMonday, scheduleTimeline } from "../lib/planning";
import {
  CLIENT_PROJECT_STATUS,
  REQUEST_KINDS,
  REQUEST_STATUSES,
  type RequestRow,
  addRequestMessage,
  clientOverview,
  clientProjectView,
  createRequest,
  getClientProject,
  getRequest,
  isRequestKind,
  listClientRequests,
  requestMessages,
  submitProjectRequest,
} from "../lib/portal";
import { PROJECT_TYPES, isProjectType } from "../lib/requirements";
import { logActivity } from "../lib/services";
import type { ProjectWithClient } from "../lib/types";
import { formatDate, formatMoney, isEmail, nowIso, todayIso } from "../lib/util";
import { ProjectFields, formValues } from "../views/project-form";
import { Head, Logo } from "../views/site";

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
  joined: "You're in. Everything for your organization is here.",
  others: "Signed out on your other devices.",
  resent: "We sent a new code. Use the newest email.",
  limited: "We've sent several codes in the last hour. Use the newest one, or try again later.",
  profile: "Saved.",
  removed: "Removed from your team.",
  revoked: "Invite canceled.",
  role: "Role updated.",
  signedout: "You're signed out.",
};

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d) + " UTC";
}

function typeLabel(type: string): string {
  return isProjectType(type) ? PROJECT_TYPES[type].replace(/ \/.*$/, "") : "Project";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Layouts ---------------- */

const NAV: [string, string][] = [
  ["/portal", "Overview"],
  ["/portal/requests", "Requests"],
  ["/portal/team", "Team"],
  ["/portal/account", "Account"],
];

function AppLayout({ c, title, children }: { c: Context<AppEnv>; title: string; children: any }) {
  const s = c.get("settings");
  const u = me(c);
  const path = new URL(c.req.url).pathname.replace(/\/$/, "") || "/";
  const ok = OK[c.req.query("ok") ?? ""];
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head meta={{ title, description: `${s.business_name} client portal`, path, siteUrl: c.env.SITE_URL, settings: s, noindex: true }} />
        <body class="app">
          <a class="skip" href="#main">
            Skip to content
          </a>
          <header class="app-header">
            <div class="wrap app-bar">
              <a href="/portal" class="logo" aria-label="Client portal home">
                <span class="logo-mark" aria-hidden="true">
                  B
                </span>
                Built Once
              </a>
              <span class="app-tag">Client portal</span>
              <div class="app-user">
                <span class="avatar" aria-hidden="true">
                  {initials(u.name)}
                </span>
                <span class="app-user-text">
                  <strong>{u.name}</strong>
                  <span>{clientLabel(u)}</span>
                </span>
                <form method="post" action="/portal/logout">
                  <button type="submit" class="linklike">
                    Sign out
                  </button>
                </form>
              </div>
            </div>
            <nav class="wrap app-nav" aria-label="Portal">
              {NAV.map(([href, label]) => {
                const active = href === "/portal" ? path === "/portal" || path.startsWith("/portal/projects") : path.startsWith(href);
                return (
                  <a href={href} aria-current={active ? "page" : undefined}>
                    {label}
                  </a>
                );
              })}
            </nav>
          </header>
          <main class="wrap app-main" id="main">
            {ok && (
              <p class="alert alert-ok" role="status">
                {ok}
              </p>
            )}
            {children}
          </main>
          <footer class="wrap app-footer">
            <span>{s.business_name} · a dedicated team on every project</span>
            <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
          </footer>
          <script src="/js/portal.js" defer />
        </body>
      </html>
    </>
  );
}

function AuthLayout({ c, title, children }: { c: Context<AppEnv>; title: string; children: any }) {
  const s = c.get("settings");
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head
          meta={{ title, description: `${s.business_name} client portal`, path: new URL(c.req.url).pathname, siteUrl: c.env.SITE_URL, settings: s, noindex: true }}
        />
        <body class="auth">
          <main class="auth-main">
            <div class="auth-top">
              <Logo />
              <span class="app-tag">Client portal</span>
            </div>
            <div class="auth-card">{children}</div>
            <p class="auth-foot">
              Questions? <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
            </p>
          </main>
        </body>
      </html>
    </>
  );
}

function ErrorAlert({ error }: { error?: any }) {
  return error ? (
    <p class="alert alert-error" role="alert">
      {error}
    </p>
  ) : null;
}

function Pill({ tone, children }: { tone: string; children: any }) {
  return <span class={`pill pill-${tone}`}>{children}</span>;
}

/** Tone for a project status pill. */
function projectTone(status: string): string {
  if (status === "active" || status === "maintenance") return "live";
  if (status === "complete") return "done";
  if (status === "proposal") return "action";
  if (status === "lost") return "quiet";
  return "info";
}

function requestTone(status: string): string {
  return status === "done" ? "done" : status === "declined" ? "quiet" : status === "in_progress" ? "live" : "info";
}

function Avatar({ name, team = false }: { name: string; team?: boolean }) {
  return (
    <span class={team ? "avatar avatar-team" : "avatar"} aria-hidden="true">
      {team ? "B" : initials(name)}
    </span>
  );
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

function InvitePage({ c, org, email, name, error }: { c: Context<AppEnv>; org: string; email: string; name: string; error?: any }) {
  return (
    <AuthLayout c={c} title={`Join ${org}`}>
      <p class="eyebrow">You're invited</p>
      <h1>Join {org}</h1>
      <p class="muted">See every project, proposal and invoice for {org}, and send requests to the Built Once team.</p>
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
  return c.html(<InvitePage c={c} org={ctx.org} email={ctx.link.email} name={ctx.link.name ?? ""} />);
});

clientPortalRoutes.post("/invite/:token", async (c) => {
  const db = c.env.DB;
  const ctx = await inviteContext(db, c.req.param("token"));
  if (!ctx) return c.html(<LinkExpired c={c} what="invite" />, 410);
  const form = await c.req.parseBody();
  const name = String(form.name ?? "").trim().slice(0, 200);
  if (!name) return c.html(<InvitePage c={c} org={ctx.org} email={ctx.link.email} name={name} error="Please add your name." />, 422);
  if (await emailTaken(db, ctx.link.email)) return c.redirect(`/portal/invite/${c.req.param("token")}`, 303);
  if (!(await claimLink(db, ctx.link.id))) return c.html(<LinkExpired c={c} what="invite" />, 410);
  let userId: string;
  try {
    userId = await createClientUser(db, { clientId: ctx.clientId, name, email: ctx.link.email, role: ctx.link.role });
  } catch {
    // Two submits at once: the second hits the unique email.
    return c.redirect(`/portal/login?email=${encodeURIComponent(ctx.link.email)}`, 303);
  }
  await logActivity(db, null, "portal", `${name} joined ${ctx.org}'s portal`);
  await startClientSession(c, userId);
  return c.redirect("/portal?ok=joined", 303);
});

/* ---------------- Overview ---------------- */

clientPortalRoutes.get("/", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const [ov, team] = await Promise.all([clientOverview(db, u.client_id), listClientUsers(db, u.client_id)]);
  const org = clientLabel(u);
  const todos = [
    ...ov.proposals.map((q) => ({ href: `/p/${q.token}`, title: `Proposal ${q.number} is ready`, sub: q.project_name, action: "Review" })),
    ...ov.invoices.map((i) => ({
      href: `/i/${i.token}`,
      title: `Invoice ${i.number} · ${formatMoney(i.amount_cents)}`,
      sub: `${i.project_name}${i.due_date ? ` · due ${formatDate(i.due_date)}` : ""}`,
      action: "Pay",
    })),
    ...ov.plans.map((m) => ({
      href: `/m/${m.token}`,
      title: m.status === "past_due" ? `Update the card for your ${m.name} plan` : `Your ${m.name} care plan is ready`,
      sub: m.project_name,
      action: m.status === "past_due" ? "Update" : "Start",
    })),
  ];
  return c.html(
    <AppLayout c={c} title="Overview">
      <section class="app-head">
        <div>
          <p class="eyebrow">{org}</p>
          <h1>Hi, {firstName(u.name)}</h1>
        </div>
        <a class="btn" href="/portal/projects/new">
          New project
        </a>
      </section>

      {todos.length > 0 && (
        <section class="app-section">
          <h2 class="app-h2">
            Needs you <span class="count count-alert">{todos.length}</span>
          </h2>
          <ul class="todo-list">
            {todos.map((t) => (
              <li>
                <a href={t.href} class="todo">
                  <span class="todo-dot" aria-hidden="true" />
                  <span class="todo-text">
                    <strong>{t.title}</strong>
                    <span>{t.sub}</span>
                  </span>
                  <span class="btn btn-small">{t.action}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div class="app-grid">
        <section class="app-section">
          <h2 class="app-h2">Projects</h2>
          {ov.projects.length ? (
            <div class="proj-cards">
              {ov.projects.map((p) => {
                const building = ["active", "complete", "maintenance"].includes(p.status) && p.phase_count > 0;
                const pct = building ? Math.round((p.phases_done / p.phase_count) * 100) : 0;
                return (
                  <a class="proj-card" href={`/portal/projects/${p.id}`}>
                    <span class="proj-type">{typeLabel(p.type)}</span>
                    <h3>{p.name}</h3>
                    <Pill tone={projectTone(p.status)}>{CLIENT_PROJECT_STATUS[p.status] ?? p.status}</Pill>
                    {building ? (
                      <span class="progress-wrap">
                        <span class="progress" role="img" aria-label={`${p.phases_done} of ${p.phase_count} phases done`}>
                          <span style={`width:${pct}%`} />
                        </span>
                        <span class="small muted">
                          {p.phases_done} of {p.phase_count} phases done
                        </span>
                      </span>
                    ) : (
                      <span class="small muted">Updated {formatDate(p.updated_at)}</span>
                    )}
                  </a>
                );
              })}
            </div>
          ) : (
            <div class="app-card app-empty">
              <h3>No projects yet</h3>
              <p class="muted">Tell us what you want to build or fix, and we'll turn it into a plan.</p>
              <a class="btn" href="/portal/projects/new">
                Start a project
              </a>
            </div>
          )}
        </section>

        <aside class="app-side">
          <section class="app-card">
            <div class="card-head">
              <h3>Recent requests</h3>
              <a href="/portal/requests" class="small">
                All
              </a>
            </div>
            {ov.requests.length ? <RequestList rows={ov.requests} compact /> : <p class="muted small">Ask for a change, report a bug or ask a question from any project.</p>}
          </section>
          <section class="app-card">
            <div class="card-head">
              <h3>Your team</h3>
              <a href="/portal/team" class="small">
                {u.role === "owner" ? "Invite" : "View"}
              </a>
            </div>
            <ul class="people">
              {team.map((p) => (
                <li>
                  <Avatar name={p.name} />
                  <span>
                    {p.name}
                    {p.id === u.id && <span class="muted"> (you)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section class="app-card app-card-brand">
            <h3>A dedicated team</h3>
            <p>Every project has a team behind it. Send a request from any project and we'll reply here.</p>
            <a href={`mailto:${c.get("settings").contact_email}`}>{c.get("settings").contact_email}</a>
          </section>
        </aside>
      </div>
    </AppLayout>,
  );
});

function RequestList({ rows, compact = false, showProject = true }: { rows: RequestRow[]; compact?: boolean; showProject?: boolean }) {
  return (
    <ul class={compact ? "req-list req-list-compact" : "req-list"}>
      {rows.map((r) => {
        const reply = r.last_author === "team" && (r.status === "open" || r.status === "in_progress");
        return (
          <li>
            <a href={`/portal/requests/${r.id}`} class="req">
              <span class="req-main">
                <strong>{r.title}</strong>
                <span class="muted small">
                  {REQUEST_KINDS[r.kind] ?? r.kind}
                  {showProject && ` · ${r.project_name}`}
                  {!compact && ` · ${formatDate(r.updated_at)}`}
                </span>
              </span>
              {reply ? <Pill tone="action">Team replied</Pill> : <Pill tone={requestTone(r.status)}>{REQUEST_STATUSES[r.status] ?? r.status}</Pill>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- Projects ---------------- */

function NewProjectPage({ c, values, error }: { c: Context<AppEnv>; values: Record<string, string>; error?: string }) {
  const type = c.req.query("type");
  return (
    <AppLayout c={c} title="New project">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="/portal">Overview</a> / New project
      </nav>
      <section class="app-head">
        <div>
          <h1>New project</h1>
          <p class="muted">No spec needed. Describe it in your own words and we'll turn it into a plan.</p>
        </div>
      </section>
      <form method="post" action="/portal/projects" class="app-card stack form-card" novalidate>
        <ErrorAlert error={error} />
        <ProjectFields values={values} type={isProjectType(type) ? type : undefined} />
        <div>
          <button class="btn" type="submit">
            Send to the team
          </button>
        </div>
      </form>
    </AppLayout>
  );
}

clientPortalRoutes.get("/projects/new", (c) => c.html(<NewProjectPage c={c} values={{}} />));

clientPortalRoutes.post("/projects", async (c) => {
  const u = me(c);
  const values = formValues(await c.req.parseBody());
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

function Stepper({ status }: { status: string }) {
  const at = STEP_FOR[status] ?? 0;
  const finished = status === "complete" || status === "maintenance";
  return (
    <ol class="stepper" aria-label="Project progress">
      {STEPS.map((label, i) => {
        const state = i < at || (finished && i === at) ? "done" : i === at ? "now" : "next";
        return (
          <li class={`step-${state}`} aria-current={state === "now" ? "step" : undefined}>
            <span class="step-dot" aria-hidden="true" />
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function RequestForm({ action, projects }: { action: string; projects?: ProjectWithClient[] }) {
  return (
    <form method="post" action={action} class="stack">
      {projects && (
        <label>
          Project
          <select name="project_id" required>
            {projects.map((p) => (
              <option value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      <div class="field-row">
        <label>
          Type
          <select name="kind">
            {Object.entries(REQUEST_KINDS).map(([k, label]) => (
              <option value={k}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Subject
          <input name="title" maxlength={200} required placeholder="e.g. Add an export button to reports" />
        </label>
      </div>
      <label>
        Details
        <textarea name="body" rows={4} required placeholder="What should change, where, and why it matters." />
      </label>
      <div>
        <button class="btn" type="submit">
          Send request
        </button>
      </div>
    </form>
  );
}

clientPortalRoutes.get("/projects/:id", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const project = await getClientProject(db, u.client_id, c.req.param("id"));
  if (!project) return c.notFound();
  const [view, team] = await Promise.all([clientProjectView(db, project), listClientUsers(db, u.client_id)]);
  const start = project.start_date ?? nextMonday(todayIso());
  const timeline = view.showPlan && view.phases.length ? scheduleTimeline(view.phases, start) : null;
  const docs = view.quotes.length + view.invoices.length + view.plans.length;
  const err = c.req.query("err") === "request" ? "Please add a subject and a few words of detail." : undefined;
  return c.html(
    <AppLayout c={c} title={project.name}>
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="/portal">Overview</a> / {project.name}
      </nav>
      <section class="app-head">
        <div>
          <p class="eyebrow">{typeLabel(project.type)}</p>
          <h1>{project.name}</h1>
          <p class="muted">Started {formatDate(project.created_at, "long")}</p>
        </div>
        <Pill tone={projectTone(project.status)}>{CLIENT_PROJECT_STATUS[project.status] ?? project.status}</Pill>
      </section>
      {project.status === "lost" ? (
        <p class="alert alert-info">This project is closed. If anything changes, start a new project or send a request and we'll pick it back up.</p>
      ) : (
        <Stepper status={project.status} />
      )}

      <div class="app-grid">
        <div class="app-col">
          {timeline && (
            <section class="app-card">
              <div class="card-head">
                <h2 class="app-h2">Timeline</h2>
                <span class="muted small">
                  {formatDate(start)} → {formatDate(timeline.end)}
                </span>
              </div>
              <div class="gantt" role="img" aria-label="Project timeline">
                {timeline.phases.map((t, i) => (
                  <div class={`gantt-row gantt-${t.phase.status}`}>
                    <span class="gantt-label">
                      {i + 1}. {t.phase.name}
                    </span>
                    <span class="gantt-track">
                      <span class="gantt-bar" style={`left:${(t.offset * 100).toFixed(2)}%;width:${(t.width * 100).toFixed(2)}%`} />
                    </span>
                    <span class="gantt-dates muted">{t.phase.status === "done" ? "Done" : t.phase.status === "in_progress" ? "In progress" : formatDate(t.start)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section class="app-card">
            <h2 class="app-h2">Proposals &amp; billing</h2>
            {docs ? (
              <ul class="doc-list">
                {view.quotes.map((q) => (
                  <li>
                    <a href={`/p/${q.token}`} class="doc-row">
                      <span class="doc-kind">Proposal</span>
                      <span class="doc-main">
                        <strong>{q.number}</strong>
                        <span class="muted small">{formatDate(q.sent_at ?? q.created_at)}</span>
                      </span>
                      <Pill tone={q.status === "sent" ? "action" : q.status === "accepted" ? "done" : "quiet"}>
                        {q.status === "sent" ? "Review" : q.status === "accepted" ? "Accepted" : "Declined"}
                      </Pill>
                    </a>
                  </li>
                ))}
                {view.invoices.map((i) => (
                  <li>
                    <a href={`/i/${i.token}`} class="doc-row">
                      <span class="doc-kind">Invoice</span>
                      <span class="doc-main">
                        <strong>
                          {i.number} · {formatMoney(i.amount_cents)}
                        </strong>
                        <span class="muted small">{i.description}</span>
                      </span>
                      <Pill tone={i.status === "open" ? "action" : i.status === "paid" ? "done" : "quiet"}>
                        {i.status === "open" ? "Due" : i.status === "paid" ? "Paid" : "Scheduled"}
                      </Pill>
                    </a>
                  </li>
                ))}
                {view.plans.map((m) => (
                  <li>
                    <a href={`/m/${m.token}`} class="doc-row">
                      <span class="doc-kind">Care plan</span>
                      <span class="doc-main">
                        <strong>{m.name}</strong>
                        <span class="muted small">{formatMoney(m.monthly_cents)} a month</span>
                      </span>
                      <Pill tone={m.status === "active" ? "live" : m.status === "pending" || m.status === "past_due" ? "action" : "quiet"}>
                        {{ pending: "Ready to start", active: "Active", past_due: "Payment issue", paused: "Paused", canceled: "Canceled" }[m.status as string] ?? m.status}
                      </Pill>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p class="muted">Your proposal will appear here once it's ready, then invoices as each phase starts.</p>
            )}
          </section>

          <section class="app-card" id="requests">
            <h2 class="app-h2">Requests</h2>
            {view.requests.length > 0 && <RequestList rows={view.requests} showProject={false} />}
            <details class="req-new" open={view.requests.length === 0 || Boolean(err)}>
              <summary>Ask for something</summary>
              <ErrorAlert error={err} />
              <RequestForm action={`/portal/projects/${project.id}/requests`} />
            </details>
          </section>
        </div>

        <aside class="app-side">
          {view.intake.length > 0 && (
            <section class="app-card">
              <h3>What you asked for</h3>
              {view.intake.map((n) => (
                <div class="intake-note">
                  <p class="muted small">
                    {n.title} · {formatDate(n.created_at)}
                  </p>
                  <p class="prewrap">{n.body}</p>
                </div>
              ))}
            </section>
          )}
          <section class="app-card">
            <h3>People on this project</h3>
            <ul class="people">
              <li>
                <Avatar name="Built Once" team />
                <span>
                  Built Once team <span class="muted">· building it</span>
                </span>
              </li>
              {team.map((p) => (
                <li>
                  <Avatar name={p.name} />
                  <span>
                    {p.name}
                    {p.id === u.id && <span class="muted"> (you)</span>}
                  </span>
                </li>
              ))}
            </ul>
            <a href="/portal/team" class="small">
              {u.role === "owner" ? "Invite someone" : "See your team"}
            </a>
          </section>
        </aside>
      </div>
    </AppLayout>,
  );
});

/* ---------------- Requests ---------------- */

async function sendNewRequest(c: Context<AppEnv>, project: ProjectWithClient, form: Record<string, unknown>) {
  const u = me(c);
  const title = String(form.title ?? "").trim().slice(0, 200);
  const body = String(form.body ?? "").trim().slice(0, 10000);
  const kind = isRequestKind(form.kind) ? form.kind : "change";
  if (title.length < 3 || body.length < 3) return null;
  const id = await createRequest(c.env.DB, { projectId: project.id, user: { id: u.id, name: u.name }, kind, title, body });
  c.executionCtx.waitUntil(
    notifyOwner(
      c.env,
      `New request: ${title}`,
      `${u.name} (${clientLabel(u)}) on ${project.name}\n${REQUEST_KINDS[kind]}\n\n${body}\n\nReply: ${absoluteUrl(c, `/admin/requests/${id}`)}`,
    ),
  );
  return id;
}

clientPortalRoutes.post("/projects/:id/requests", async (c) => {
  const u = me(c);
  const project = await getClientProject(c.env.DB, u.client_id, c.req.param("id"));
  if (!project) return c.notFound();
  const id = await sendNewRequest(c, project, await c.req.parseBody());
  if (!id) return c.redirect(`/portal/projects/${project.id}?err=request#requests`, 303);
  return c.redirect(`/portal/requests/${id}?ok=request`, 303);
});

clientPortalRoutes.get("/requests", async (c) => {
  const u = me(c);
  const db = c.env.DB;
  const [rows, ov] = await Promise.all([listClientRequests(db, u.client_id), clientOverview(db, u.client_id)]);
  const projects = ov.projects.filter((p) => p.status !== "lost");
  const err = c.req.query("err") === "request" ? "Please pick a project and add a subject and a few words of detail." : undefined;
  return c.html(
    <AppLayout c={c} title="Requests">
      <section class="app-head">
        <div>
          <h1>Requests</h1>
          <p class="muted">Changes, bugs and questions for the team. Everyone on your team can see these.</p>
        </div>
      </section>
      <div class="app-grid">
        <section class="app-card">
          {rows.length ? <RequestList rows={rows} /> : <p class="muted">No requests yet.</p>}
        </section>
        <aside class="app-side">
          <section class="app-card">
            <h3>New request</h3>
            <ErrorAlert error={err} />
            {projects.length ? (
              <RequestForm action="/portal/requests" projects={projects} />
            ) : (
              <p class="muted small">
                Requests belong to a project. <a href="/portal/projects/new">Start one</a> first.
              </p>
            )}
          </section>
        </aside>
      </div>
    </AppLayout>,
  );
});

clientPortalRoutes.post("/requests", async (c) => {
  const u = me(c);
  const form = await c.req.parseBody();
  const project = await getClientProject(c.env.DB, u.client_id, String(form.project_id ?? ""));
  if (!project) return c.redirect("/portal/requests?err=request", 303);
  const id = await sendNewRequest(c, project, form);
  if (!id) return c.redirect("/portal/requests?err=request", 303);
  return c.redirect(`/portal/requests/${id}?ok=request`, 303);
});

async function loadOwnRequest(c: Context<AppEnv>) {
  const r = await getRequest(c.env.DB, c.req.param("id") ?? "");
  return r && r.client_id === me(c).client_id ? r : null;
}

clientPortalRoutes.get("/requests/:id", async (c) => {
  const r = await loadOwnRequest(c);
  if (!r) return c.notFound();
  const messages = await requestMessages(c.env.DB, r.id);
  const closed = r.status === "done" || r.status === "declined";
  const err = c.req.query("err") === "empty" ? "Write a few words before sending." : undefined;
  return c.html(
    <AppLayout c={c} title={r.title}>
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="/portal/requests">Requests</a> / {r.title}
      </nav>
      <section class="app-head">
        <div>
          <p class="eyebrow">
            {REQUEST_KINDS[r.kind] ?? r.kind} · <a href={`/portal/projects/${r.project_id}`}>{r.project_name}</a>
          </p>
          <h1 class="h1-sm">{r.title}</h1>
        </div>
        <Pill tone={requestTone(r.status)}>{REQUEST_STATUSES[r.status] ?? r.status}</Pill>
      </section>
      <div class="thread">
        {messages.map((m) => (
          <article class={`msg msg-${m.author}`}>
            <header>
              <Avatar name={m.author_name} team={m.author === "team"} />
              <strong>{m.author_name}</strong>
              <span class="muted small">{formatWhen(m.created_at)}</span>
            </header>
            <p class="prewrap">{m.body}</p>
          </article>
        ))}
        <form method="post" action={`/portal/requests/${r.id}/reply`} class="app-card stack reply">
          <ErrorAlert error={err} />
          <label>
            Reply
            {closed && <span class="hint">This request is {r.status === "done" ? "done" : "closed"}. Replying opens it again.</span>}
            <textarea name="body" rows={4} required />
          </label>
          <div>
            <button class="btn" type="submit">
              Send reply
            </button>
          </div>
        </form>
      </div>
    </AppLayout>,
  );
});

clientPortalRoutes.post("/requests/:id/reply", async (c) => {
  const u = me(c);
  const r = await loadOwnRequest(c);
  if (!r) return c.notFound();
  const form = await c.req.parseBody();
  const body = String(form.body ?? "").trim().slice(0, 10000);
  if (!body) return c.redirect(`/portal/requests/${r.id}?err=empty`, 303);
  await addRequestMessage(c.env.DB, r, { author: "client", userId: u.id, authorName: u.name, body });
  c.executionCtx.waitUntil(
    notifyOwner(c.env, `Reply on: ${r.title}`, `${u.name} (${clientLabel(u)}) wrote:\n\n${body}\n\nReply: ${absoluteUrl(c, `/admin/requests/${r.id}`)}`),
  );
  return c.redirect(`/portal/requests/${r.id}?ok=reply`, 303);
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
  const org = clientLabel(u);
  const v = opts.values ?? {};
  return (
    <AppLayout c={c} title="Team">
      <section class="app-head">
        <div>
          <p class="eyebrow">{org}</p>
          <h1>Team</h1>
          <p class="muted">Everyone here can see every project, proposal and invoice for {org}, and send requests.</p>
        </div>
      </section>
      <div class="app-grid">
        <div class="app-col">
          <section class="app-card">
            <h2 class="app-h2">
              People <span class="count">{team.length}</span>
            </h2>
            <ul class="member-list">
              {team.map((p) => (
                <MemberRow person={p} me={u} owner={owner} />
              ))}
            </ul>
          </section>
          {invites.length > 0 && (
            <section class="app-card">
              <h2 class="app-h2">Invited</h2>
              <ul class="member-list">
                {invites.map((i) => (
                  <li class="member">
                    <Avatar name={i.name || i.email} />
                    <span class="member-main">
                      <strong>{i.name || i.email}</strong>
                      <span class="muted small">
                        {i.email} · {CLIENT_ROLES[i.role]} · invite expires {formatDate(i.expires_at)}
                      </span>
                    </span>
                    {owner && (
                      <form method="post" action={`/portal/team/invites/${i.id}/revoke`}>
                        <button class="linklike" type="submit">
                          Cancel invite
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside class="app-side">
          <section class="app-card">
            <h3>Invite someone</h3>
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
                <label>
                  Role
                  <select name="role">
                    <option value="member" selected={v.role !== "owner"}>
                      Member
                    </option>
                    <option value="owner" selected={v.role === "owner"}>
                      Owner
                    </option>
                  </select>
                  <span class="hint">Members see everything and send requests. Owners can also invite and remove people.</span>
                </label>
                <button class="btn btn-block" type="submit">
                  Create invite
                </button>
              </form>
            ) : (
              <p class="muted small">Ask an owner on your team to invite people.</p>
            )}
          </section>
        </aside>
      </div>
    </AppLayout>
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
          {self && <span class="muted"> (you)</span>}
        </strong>
        <span class="muted small">
          {person.email} · {person.last_login_at ? `last signed in ${formatDate(person.last_login_at)}` : "hasn't signed in yet"}
        </span>
      </span>
      {owner && !self ? (
        <span class="member-actions">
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
        </span>
      ) : null}
      <Pill tone={person.role === "owner" ? "info" : "quiet"}>{CLIENT_ROLES[person.role]}</Pill>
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
  if (!email || !isEmail(email)) return c.html(await teamPage(c, { error: "Please add a valid email.", values }), 422);
  const taken = await emailTaken(db, email);
  if (taken) {
    const error =
      taken.client_id === u.client_id
        ? `${email} is already on your team.`
        : `${email} already has a portal account with another organization. Use a different email, or email us and we'll sort it out.`;
    return c.html(await teamPage(c, { error, values }), 422);
  }
  const { token } = await createLink(db, { kind: "invite", clientId: u.client_id, email, name: values.name || null, role, createdBy: `client:${u.id}` });
  const link = absoluteUrl(c, `/portal/invite/${token}`);
  const org = clientLabel(u);
  const emailed = await sendEmail(
    c.env,
    email,
    `${u.name} invited you to ${org} on Built Once`,
    `${u.name} invited you to the Built Once client portal for ${org}, where you can follow projects, review proposals and invoices, and send requests to the team.\n\nAccept the invite:\n${link}\n\nThe link works once, for 14 days.`,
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
    <AppLayout c={c} title="Account">
      <section class="app-head">
        <div>
          <h1>Account</h1>
        </div>
      </section>
      <div class="app-grid app-grid-even">
        <form method="post" action="/portal/account" class="app-card stack">
          <h2 class="app-h2">Profile</h2>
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
          <p class="muted small">
            {CLIENT_ROLES[u.role]} at {clientLabel(u)}
          </p>
          <div>
            <button class="btn" type="submit">
              Save
            </button>
          </div>
        </form>
        <section class="app-card stack">
          <h2 class="app-h2">Signing in</h2>
          <p class="muted">
            {emailConfigured(c.env) ? (
              <>
                There's no password. Each time you sign in, we email a code to <strong>{u.email}</strong>.
              </>
            ) : (
              <>
                There's no password. To sign in on another device, ask us for a sign-in link at{" "}
                <a href={`mailto:${s.contact_email}?subject=Portal%20sign-in%20link`}>{s.contact_email}</a>.
              </>
            )}{" "}
            You stay signed in for 30 days on each device.
          </p>
          <p class="muted small">
            {otherCount === 0 ? "You're not signed in anywhere else." : `Also signed in on ${otherCount} other ${otherCount === 1 ? "device" : "devices"}.`}
          </p>
          {otherCount > 0 && (
            <form method="post" action="/portal/account/sessions">
              <button class="btn btn-ghost" type="submit">
                Sign out other devices
              </button>
            </form>
          )}
        </section>
      </div>
    </AppLayout>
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
