import { Hono } from "hono";
import type { AppEnv } from "./env";
import { DEFAULT_SETTINGS, loadSettings } from "./lib/settings";
import { adminRoutes } from "./routes/admin";
import { portalRoutes } from "./routes/portal";
import { publicRoutes } from "./routes/public";
import { SiteLayout } from "./views/site";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  try {
    c.set("settings", await loadSettings(c.env.DB));
  } catch (err) {
    // A missing table (migrations not applied yet) shouldn't take the public site down.
    console.error("settings load failed", err);
    c.set("settings", structuredClone(DEFAULT_SETTINGS));
  }
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Frame-Options", "DENY");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
});

app.route("/admin", adminRoutes);
app.route("/", portalRoutes);
app.route("/", publicRoutes);

app.notFound((c) =>
  c.html(
    <SiteLayout
      meta={{
        title: "Page not found",
        description: "This page doesn't exist.",
        path: new URL(c.req.url).pathname,
        siteUrl: c.env.SITE_URL,
        settings: c.get("settings") ?? DEFAULT_SETTINGS,
        noindex: true,
      }}
    >
      <section class="page-head">
        <div class="wrap narrow center">
          <p class="eyebrow">404</p>
          <h1>That page doesn't exist.</h1>
          <p class="lead muted">The link may be old, or mistyped.</p>
          <a class="btn" href="/">
            Go home
          </a>
        </div>
      </section>
    </SiteLayout>,
    404,
  ),
);

app.onError((err, c) => {
  console.error("Unhandled error", err);
  return c.html(
    `<!doctype html><meta charset="utf-8"><title>Something went wrong</title><link rel="stylesheet" href="/css/site.css"><main class="wrap narrow center page-head"><h1>Something went wrong.</h1><p class="muted">Please try again in a moment.</p><p><a class="btn" href="/">Go home</a></p></main>`,
    500,
  );
});

export default app;
