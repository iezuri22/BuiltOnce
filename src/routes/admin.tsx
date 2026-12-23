import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { raw } from "hono/html";
import type { AppEnv } from "../env";
import { SESSION_COOKIE, SESSION_MAX_AGE, adminConfigured, checkPassword, createSessionValue, verifySessionValue } from "../lib/auth";
import { billingRoutes } from "./admin/billing";
import { clientRoutes } from "./admin/clients";
import { dashboardRoutes } from "./admin/dashboard";
import { marketingRoutes } from "./admin/marketing";
import { newMeetingRoutes } from "./admin/meetings";
import { projectRoutes } from "./admin/projects";
import { requestRoutes } from "./admin/requests";
import { settingsRoutes } from "./admin/settings";
import { taskRoutes } from "./admin/tasks";
import { fileResponse } from "../lib/workspace";
import { todayIso } from "../lib/util";
import { AdminHead, loadAdminNav } from "../views/admin-layout";

export const adminRoutes = new Hono<AppEnv>();

function LoginPage({ error, configured, next }: { error?: string; configured: boolean; next: string }) {
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <AdminHead title="Sign in · Built Once" />
        <body class="login-body">
          <main class="login-card">
            <p class="brand">
              <span class="brand-mark" aria-hidden="true">
                B
              </span>
              Built Once
            </p>
            {configured ? (
              <form method="post" action="/admin/login" class="stack">
                {error && (
                  <p class="flash flash-err" role="alert">
                    {error}
                  </p>
                )}
                <input type="hidden" name="next" value={next} />
                <label>
                  Password
                  <input type="password" name="password" autocomplete="current-password" required autofocus />
                </label>
                <button class="btn" type="submit">
                  Sign in
                </button>
              </form>
            ) : (
              <p class="flash flash-err">
                Admin is locked: set an <code>ADMIN_PASSWORD</code> secret (8+ characters) with <code>npx wrangler secret put ADMIN_PASSWORD</code>.
              </p>
            )}
          </main>
        </body>
      </html>
    </>
  );
}

function safeNext(next: unknown): string {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/admin") && !n.startsWith("//") ? n : "/admin";
}

adminRoutes.get("/login", (c) => c.html(<LoginPage configured={adminConfigured(c.env)} next={safeNext(c.req.query("next"))} />));

adminRoutes.post("/login", async (c) => {
  const form = await c.req.parseBody();
  const next = safeNext(form.next);
  if (!(await checkPassword(c.env, String(form.password ?? "")))) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return c.html(<LoginPage configured={adminConfigured(c.env)} error="That password didn't match." next={next} />, 401);
  }
  setCookie(c, SESSION_COOKIE, await createSessionValue(c.env), {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return c.redirect(next, 303);
});

adminRoutes.post("/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
  return c.redirect("/admin/login", 303);
});

// Everything below requires a valid session.
adminRoutes.use("*", async (c, next) => {
  const ok = await verifySessionValue(c.env, getCookie(c, SESSION_COOKIE));
  if (!ok) {
    if (c.req.method !== "GET") return c.text("Session expired. Please sign in again.", 401);
    const url = new URL(c.req.url);
    return c.redirect(`/admin/login?next=${encodeURIComponent(url.pathname + url.search)}`, 303);
  }
  // Basic CSRF defense on top of SameSite=Strict: state changes must come from our own pages.
  if (c.req.method === "POST") {
    const origin = c.req.header("origin");
    if (origin && new URL(origin).host !== new URL(c.req.url).host) return c.text("Cross-site request blocked.", 403);
  }
  c.header("Cache-Control", "no-store");
  if (c.req.method === "GET" && !c.req.path.startsWith("/admin/files/")) c.set("adminNav", await loadAdminNav(c.env.DB, todayIso()));
  await next();
});

adminRoutes.route("/", dashboardRoutes);
adminRoutes.route("/projects", projectRoutes);
adminRoutes.route("/tasks", taskRoutes);
adminRoutes.route("/meetings", newMeetingRoutes);
adminRoutes.get("/files/:fileId", async (c) => (await fileResponse(c.env.DB, c.req.param("fileId"))) ?? c.notFound());
adminRoutes.route("/clients", clientRoutes);
adminRoutes.route("/requests", requestRoutes);
adminRoutes.route("/billing", billingRoutes);
adminRoutes.route("/marketing", marketingRoutes);
adminRoutes.route("/settings", settingsRoutes);
