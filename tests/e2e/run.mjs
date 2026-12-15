#!/usr/bin/env node
/**
 * End-to-end test: runs the real Worker locally (wrangler dev + local D1) against
 * mock Claude and Stripe servers, then drives a browser through a client's whole life:
 *
 *   intake form → admin login → meeting notes → Claude brief → Claude plan → phased quote →
 *   client accepts → pays phase 1 by card → phase 2 starts and is paid by Zelle →
 *   maintenance plan → client subscribes → Stripe webhooks → marketing case study → published
 *
 * Usage: npm run test:e2e   (screenshots land in test-results/e2e/)
 */
import { spawn, execSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
const OUT = join(ROOT, "test-results/e2e");
const STATE = join(ROOT, "test-results/e2e-state");
const PORT = Number(process.env.E2E_PORT || 8790);
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = "e2e-admin-password";
const WEBHOOK_SECRET = "whsec_e2e_secret";

/* ---------------- tiny test harness ---------------- */

let passed = 0;
const failures = [];
function check(cond, message) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failures.push(message);
    console.log(`  ✗ ${message}`);
  }
}
function step(name) {
  console.log(`\n▸ ${name}`);
}

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const globalRoot = execSync("npm root -g").toString().trim();
    return createRequire(join(globalRoot, "noop.js"))(join(globalRoot, "playwright"));
  }
}

function listen(server) {
  return new Promise((res) => server.listen(0, "127.0.0.1", () => res(server.address().port)));
}

function readBody(req) {
  return new Promise((res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => res(data));
  });
}

/* ---------------- mock Claude ---------------- */

const claudeCalls = [];
const REQUIREMENTS = {
  summary: "Online booking and a staff schedule for a home care agency, with text reminders, to cut office phone calls.",
  goals: ["Cut phone calls to the office by half", "Let families book visits any time"],
  users: ["families", "office staff", "caregivers"],
  features: [
    { title: "Online booking form", detail: "Families request a visit and pick a time window.", priority: "must" },
    { title: "Staff schedule", detail: "Staff log in to see and confirm visits.", priority: "must" },
    { title: "Text reminders", detail: "Twilio text the day before each visit.", priority: "should" },
    { title: "Client invoice portal", detail: "Families see and pay invoices.", priority: "could" },
  ],
  integrations: ["Twilio", "Google Calendar"],
  constraints: ["Budget around $8,000", "Launch by March"],
  risks: ["Data migration from the old scheduling system"],
  questions: ["Do families need Spanish translations?"],
  suggested_type: "web_app",
};
const PLAN = {
  phases: [
    { name: "Discovery", description: "Confirm scope and data model.", deliverables: ["Requirements doc", "Data model"], weeks: 1, hours: 10 },
    { name: "Design", description: "Design the booking flow and schedule.", deliverables: ["Clickable prototype"], weeks: 1.5, hours: 16 },
    { name: "Build: booking & schedule", description: "Build booking, staff schedule and reminders.", deliverables: ["Staging app", "Text reminders"], weeks: 3, hours: 48 },
    { name: "Launch", description: "Test, launch and train the office.", deliverables: ["Live app", "Training"], weeks: 1, hours: 12 },
  ],
  assumptions: ["Client provides the visit types and time windows."],
};
const CASE_STUDY = {
  title: "Online booking for a home care agency",
  body: "## The challenge\nFamilies had to call during office hours.\n\n## What I built\nAn online booking form and a staff schedule.\n\n- Text reminders\n- Calendar sync",
};

const claude = createServer(async (req, res) => {
  const body = await readBody(req);
  if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
    res.writeHead(404).end();
    return;
  }
  const json = JSON.parse(body || "{}");
  claudeCalls.push({ url: req.url, headers: req.headers, body: json });
  const system = typeof json.system === "string" ? json.system : JSON.stringify(json.system);
  const answer = /requirements brief/i.test(system) ? REQUIREMENTS : /phased project plans/i.test(system) ? PLAN : CASE_STUDY;
  res.writeHead(200, { "content-type": "application/json", "request-id": "req_e2e" });
  res.end(
    JSON.stringify({
      id: `msg_e2e_${claudeCalls.length}`,
      type: "message",
      role: "assistant",
      model: json.model,
      content: [{ type: "text", text: JSON.stringify(answer) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 100, output_tokens: 100 },
    }),
  );
});

/* ---------------- mock Stripe ---------------- */

const sessions = new Map();
const stripeCalls = [];
let stripePort = 0;
const stripe = createServer(async (req, res) => {
  const body = await readBody(req);
  const url = new URL(req.url, "http://x");
  stripeCalls.push({ method: req.method, path: url.pathname, body, headers: req.headers });
  const send = (code, obj) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  if (req.headers.authorization !== "Bearer sk_test_e2e" && !url.pathname.startsWith("/pay/")) return send(401, { error: { message: "bad key" } });

  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    const p = new URLSearchParams(body);
    const n = sessions.size + 1;
    const metadata = {};
    for (const [k, v] of p) {
      const m = /^metadata\[(.+)\]$/.exec(k);
      if (m) metadata[m[1]] = v;
    }
    const mode = p.get("mode");
    const s = {
      id: `cs_test_${n}`,
      mode,
      url: `http://127.0.0.1:${stripePort}/pay/cs_test_${n}`,
      status: "open",
      payment_status: "unpaid",
      amount_total: Number(p.get("line_items[0][price_data][unit_amount]")),
      customer: `cus_test_${n}`,
      subscription: mode === "subscription" ? `sub_test_${n}` : null,
      payment_intent: mode === "payment" ? `pi_test_${n}` : null,
      metadata,
      success_url: p.get("success_url"),
    };
    sessions.set(s.id, s);
    return send(200, s);
  }
  const get = /^\/v1\/checkout\/sessions\/(.+)$/.exec(url.pathname);
  if (req.method === "GET" && get) {
    const s = sessions.get(get[1]);
    return s ? send(200, s) : send(404, { error: { message: "No such session" } });
  }
  const pay = /^\/pay\/(.+)$/.exec(url.pathname);
  if (pay) {
    // The hosted checkout page: "pay" instantly and go back to the site.
    const s = sessions.get(pay[1]);
    s.status = "complete";
    s.payment_status = "paid";
    res.writeHead(302, { location: s.success_url.replace("{CHECKOUT_SESSION_ID}", s.id) });
    res.end();
    return;
  }
  if (req.method === "POST" && url.pathname === "/v1/billing_portal/sessions") {
    return send(200, { url: new URLSearchParams(body).get("return_url") });
  }
  send(404, { error: { message: "not mocked" } });
});

function signedWebhook(event, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return fetch(`${BASE}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` },
    body: payload,
  });
}

/* ---------------- start everything ---------------- */

const claudePort = await listen(claude);
stripePort = await listen(stripe);
rmSync(STATE, { recursive: true, force: true });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(STATE, { recursive: true });
mkdirSync(OUT, { recursive: true });
const envFile = join(STATE, "e2e.env");
writeFileSync(
  envFile,
  [
    `SITE_URL=${BASE}`,
    `ADMIN_PASSWORD=${PASSWORD}`,
    "SESSION_SECRET=e2e-session-secret-0123456789",
    "ANTHROPIC_API_KEY=sk-ant-e2e",
    `ANTHROPIC_BASE_URL=http://127.0.0.1:${claudePort}`,
    "STRIPE_SECRET_KEY=sk_test_e2e",
    `STRIPE_API_BASE=http://127.0.0.1:${stripePort}`,
    `STRIPE_WEBHOOK_SECRET=${WEBHOOK_SECRET}`,
  ].join("\n"),
);

const wranglerEnv = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
console.log("Applying migrations to a fresh local database…");
execSync(`npx wrangler d1 migrations apply builtonce --local --persist-to "${STATE}"`, { cwd: ROOT, env: wranglerEnv, stdio: "pipe" });

console.log(`Starting the Worker on ${BASE}…`);
const worker = spawn(
  "npx",
  ["wrangler", "dev", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", STATE, "--env-file", envFile, "--show-interactive-dev-session=false"],
  { cwd: ROOT, env: wranglerEnv, stdio: ["ignore", "pipe", "pipe"], detached: true },
);
let workerLog = "";
worker.stdout.on("data", (d) => (workerLog += d));
worker.stderr.on("data", (d) => (workerLog += d));

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(BASE + "/robots.txt");
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Worker did not start:\n" + workerLog.slice(-3000));
}

function shutdown() {
  try {
    process.kill(-worker.pid, "SIGTERM");
  } catch {}
  claude.close();
  stripe.close();
}
process.on("SIGINT", () => {
  shutdown();
  process.exit(130);
});

const { chromium } = await loadPlaywright();
let browser;

try {
  await waitForServer();
  browser = await chromium.launch();
  const consoleErrors = [];
  const newPage = async (ctx) => {
    const page = await ctx.newPage();
    // The test requests some error pages on purpose (404, 422, 401); the browser logs those loads. Real script errors still count.
    page.on("console", (m) => {
      if (m.type() !== "error" || /Failed to load resource: the server responded with a status of (401|404|422)/.test(m.text())) return;
      consoleErrors.push(`${page.url()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => consoleErrors.push(`${page.url()}: ${e}`));
    page.on("dialog", (d) => d.accept());
    return page;
  };
  const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true });

  /* ---------- 1. Public site + intake ---------- */
  step("Public site and intake form");
  const visitor = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pub = await newPage(visitor);
  for (const path of ["/", "/work", "/work/please-follow-up", "/services", "/process", "/insights"]) {
    const r = await pub.goto(BASE + path);
    check(r.status() === 200, `GET ${path} is 200`);
  }
  check((await pub.goto(BASE + "/work/does-not-exist")).status() === 404, "unknown case study is 404");
  await pub.goto(BASE + "/");
  await pub.click(".hs-app[data-app=ringleader]");
  check(await pub.locator("#app-sheet h2", { hasText: "Ringleader" }).isVisible(), "tapping an app opens its preview");
  check(pub.url() === BASE + "/", "the preview opens in place");
  await pub.keyboard.press("Escape");
  await pub.locator("#app-sheet").waitFor({ state: "hidden" });
  check(!(await pub.locator("#app-sheet").evaluate((d) => d.open)), "Escape closes the preview");
  check((await pub.locator("#efficiency .play").count()) === 6, "home shows six efficiency plays");
  check((await pub.locator("#process, .service-rows, .tiers").count()) === 0, "home leaves process, services and plans to their own pages");
  await pub.goto(BASE + "/process");
  check((await pub.locator(".process li").count()) === 5 && (await pub.locator(".hero-card").count()) === 1, "process page shows the steps and an example proposal");
  check((await pub.locator(".hp-price").count()) === 0 && !/\$\d/.test(await pub.locator(".hero-card").innerText()), "example proposal shows no prices");
  check((await pub.locator(".site-nav a[aria-current=page]").innerText()) === "Process", "nav marks Process as the current page");
  await pub.goto(BASE + "/");
  await pub.click("#efficiency .review-offer a");
  check((await pub.locator("select[name=type]").inputValue()) === "process_audit", "process review link preselects its type");
  await pub.goto(BASE + "/start?type=web_app");
  check((await pub.locator("select[name=type]").inputValue()) === "web_app", "service link preselects the project type");
  await pub.click("button[type=submit]");
  check(pub.url().endsWith("/start"), "empty form stays on the page");
  check(await pub.locator(".alert-error").isVisible(), "validation error is shown");
  await pub.fill("input[name=name]", "Dana Whitfield");
  await pub.fill("input[name=email]", "dana@example.com");
  await pub.fill("input[name=company]", "Bright Path Home Care");
  await pub.fill(
    "textarea[name=details]",
    "We need online booking so families can request visits. Staff must log in to see the schedule. Text reminders would be great.",
  );
  await pub.selectOption("select[name=budget]", { index: 2 });
  await pub.click("button[type=submit]");
  await pub.waitForURL("**/start/thanks");
  check(await pub.getByText("Got it, thanks").isVisible(), "thank-you page after intake");

  /* ---------- 2. Admin login ---------- */
  step("Admin login and security");
  const anon = await fetch(BASE + "/admin/projects/new", { method: "POST", redirect: "manual" });
  check(anon.status === 401, "admin POST without a session is 401");
  const adminCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const admin = await newPage(adminCtx);
  await admin.goto(BASE + "/admin");
  check(admin.url().includes("/admin/login"), "admin redirects to login");
  await admin.fill("input[name=password]", "wrong-password");
  await admin.click("button[type=submit]");
  check(await admin.locator(".flash-err").isVisible(), "wrong password is refused");
  await admin.fill("input[name=password]", PASSWORD);
  await admin.click("button[type=submit]");
  await admin.waitForURL(BASE + "/admin");
  check(await admin.getByText("New inquiry: Bright Path Home Care").isVisible(), "dashboard shows the new inquiry");
  const cookies = await adminCtx.cookies();
  const session = cookies.find((c) => c.name === "bo_session");
  check(session && session.httpOnly && session.sameSite === "Strict", "session cookie is HttpOnly and SameSite=Strict");
  const crossSite = await fetch(BASE + "/admin/projects/new", {
    method: "POST",
    headers: { cookie: `bo_session=${session?.value}`, origin: "https://evil.example", "content-type": "application/x-www-form-urlencoded" },
    body: "name=x",
    redirect: "manual",
  });
  check(crossSite.status === 403, "cross-site admin POST is blocked");

  /* ---------- 3. Notes → requirements ---------- */
  step("Meeting notes to a requirements brief (Claude)");
  await admin.getByText("New inquiry: Bright Path Home Care").click();
  await admin.waitForURL(/\/admin\/projects\/[^/?]+$/);
  const projectUrl = admin.url();
  const projectId = projectUrl.split("/").pop();
  await admin.goto(projectUrl + "?tab=requirements");
  check(await admin.getByText("Website intake form").isVisible(), "intake form became a project note");
  await admin.fill("form[action$='/notes'] input[name=title]", "Discovery call");
  await admin.fill(
    "form[action$='/notes'] textarea[name=body]",
    "Call with Dana. Families call all day to book visits. They need online booking and a staff schedule. Twilio texts the day before. Budget around $8k, launch by March.",
  );
  await admin.click("form[action$='/notes'] button[type=submit]");
  await admin.waitForLoadState();
  check(await admin.getByText("Discovery call").first().isVisible(), "meeting note saved");
  await admin.click("button[name=mode][value=ai]");
  await admin.waitForURL(/tab=requirements/);
  await admin.waitForLoadState();
  const features = await admin.locator("textarea[name=features]").inputValue();
  check(/must: Online booking form/.test(features), "Claude's features are in the brief");
  const reqCall = claudeCalls.find((c) => /requirements brief/i.test(JSON.stringify(c.body.system)));
  check(reqCall?.body.model === "claude-opus-5-5", "brief request uses claude-opus-5-5");
  check(reqCall?.body.fallbacks === "default", "brief request opts into server-side refusal fallbacks");
  check(reqCall?.body.output_config?.format?.type === "json_schema", "brief request uses structured outputs");
  check(/Discovery call/.test(JSON.stringify(reqCall?.body.messages)), "brief request includes the meeting note");
  await shot(admin, "03-requirements");

  /* ---------- 4. Plan & timeline ---------- */
  step("Plan and timeline (Claude) with live pricing");
  await admin.goto(projectUrl + "?tab=plan");
  await admin.click("form[action$='/plan/generate'] button[value=ai]");
  await admin.waitForLoadState();
  const names = await admin.locator("input[name=phase_name]").evaluateAll((els) => els.map((e) => e.value));
  check(names.length === 4 && names[2] === "Build: booking & schedule", "Claude's four phases are in the editor");
  const firstPrice = admin.locator("[data-price]").first();
  check((await firstPrice.inputValue()) === "1000", "price is computed by code from hours × rate ($100/h)");
  await admin.locator("[data-hours]").first().fill("12");
  check((await firstPrice.inputValue()) === "1200", "changing hours re-prices the phase live");
  check((await admin.locator("[data-total-price]").textContent()) === "$8,800", "plan total updates live");
  await admin.locator("[data-add-phase]").click();
  check((await admin.locator(".phase-editor .phase-row").count()) === 5, "add phase works");
  await admin.locator(".phase-editor .phase-row").last().locator("[data-remove-phase]").click();
  check((await admin.locator(".phase-editor .phase-row").count()) === 4, "remove phase works");
  await admin.click("form[data-phases] button[type=submit]");
  await admin.waitForLoadState();
  check(await admin.locator(".flash-ok").isVisible(), "plan saved");
  check((await admin.locator(".gantt-row").count()) === 4, "timeline shows four phases");
  await shot(admin, "04-plan");

  /* ---------- 5. Quote ---------- */
  step("Phased quote");
  await admin.goto(projectUrl + "?tab=quote");
  await admin.click("form[action$='/quotes'] button[type=submit]");
  await admin.waitForLoadState();
  await admin.click("text=Mark as sent & get link");
  await admin.waitForLoadState();
  const quoteLink = await admin.locator(".quote-card .copy-field input").first().inputValue();
  check(/\/p\/[A-Za-z0-9_-]{20,}$/.test(quoteLink), "quote has an unguessable client link");
  await shot(admin, "05-quote");

  /* ---------- 6. Client accepts and pays ---------- */
  step("Client accepts the proposal and pays phase 1 by card");
  const clientCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const client = await newPage(clientCtx);
  await client.goto(quoteLink);
  check(await client.getByText("$8,800").first().isVisible(), "proposal shows the total");
  check((await client.locator(".phase-item").count()) === 4, "proposal lists every phase");
  check((await client.locator(".intro p").count()) >= 3, "proposal intro keeps its paragraphs");
  check(await client.getByText(REQUIREMENTS.summary).isVisible(), "proposal uses the brief's summary");
  await shot(client, "06-proposal-mobile");
  await client.fill("input[name=name]", "Dana Whitfield");
  await client.check("input[name=agree]");
  await client.click("text=Accept and continue to payment");
  await client.waitForURL(/\/i\/.+welcome=1/);
  check(await client.getByText("Proposal accepted").isVisible(), "client lands on the first invoice");
  check(await client.getByText("$1,200").first().isVisible(), "first invoice is phase 1's price");
  await client.click("text=by card or bank");
  await client.waitForURL(/\/i\/.+paid=1/);
  check(await client.getByText("Payment received").isVisible(), "card payment confirmed on return from Stripe");
  check(await client.locator(".badge-paid").first().isVisible(), "invoice shows Paid");
  const checkoutCall = stripeCalls.find((c) => c.path === "/v1/checkout/sessions");
  check(Boolean(checkoutCall?.headers["idempotency-key"]), "checkout uses an idempotency key");
  await shot(client, "06-invoice-paid-mobile");

  /* ---------- 7. Next phase billing ---------- */
  step("Phase 2 starts, its invoice opens, paid by Zelle");
  await admin.goto(projectUrl + "?tab=plan");
  await admin.locator("button[name=status][value=in_progress]").first().click();
  await admin.waitForLoadState();
  await admin.goto(projectUrl + "?tab=billing");
  const openRow = admin.locator("tr", { hasText: "Design" });
  check(await openRow.getByText("Open").first().isVisible(), "starting a phase opens its invoice");
  await openRow.locator("details.menu summary").click();
  await openRow.locator("select[name=method]").selectOption("zelle");
  await openRow.locator("form.menu-panel button[type=submit]").click();
  await admin.waitForLoadState();
  check(await admin.locator("tr", { hasText: "Design" }).getByText("Paid").first().isVisible(), "manual Zelle payment recorded");
  await shot(admin, "07-billing");

  /* ---------- 8. Maintenance ---------- */
  step("Monthly maintenance plan");
  await admin.goto(projectUrl + "?tab=maintenance");
  await admin.click("text=Create offer");
  await admin.waitForLoadState();
  const planLink = await admin
    .locator(".copy-field input")
    .evaluateAll((els) => els.map((e) => e.value).find((v) => v.includes("/m/")));
  check(Boolean(planLink), "maintenance offer has a client link");
  await client.goto(planLink);
  check(await client.getByText("$349").first().isVisible(), "client sees the Grow plan price");
  await client.locator("form[action$='/subscribe'] button").click();
  await client.waitForURL(/\/m\/.+welcome=1/);
  check(await client.getByText("Your plan is active").isVisible(), "subscription is active after checkout");
  const sub = [...sessions.values()].find((s) => s.mode === "subscription");
  check(sub?.metadata.plan_id && sub.metadata.kind === "maintenance", "subscription checkout carries the plan id");

  /* ---------- 9. Webhooks ---------- */
  step("Stripe webhooks");
  const bad = await signedWebhook({ id: "evt_bad", type: "invoice.paid", data: { object: {} } }, "whsec_wrong");
  check(bad.status === 400, "webhook with a bad signature is rejected");
  const paidEvent = {
    id: "evt_paid_1",
    type: "invoice.paid",
    data: {
      object: {
        id: "in_test_1",
        customer: sub?.customer,
        amount_paid: 34900,
        parent: { subscription_details: { subscription: sub?.subscription, metadata: { plan_id: sub?.metadata.plan_id } } },
        lines: { data: [{ period: { end: Math.floor(Date.now() / 1000) + 30 * 86400 } }] },
        status_transitions: { paid_at: Math.floor(Date.now() / 1000) },
      },
    },
  };
  check((await signedWebhook(paidEvent)).status === 200, "signed invoice.paid accepted");
  check((await signedWebhook(paidEvent)).status === 200, "duplicate delivery accepted (idempotent)");
  await admin.goto(BASE + "/admin/billing?tab=payments");
  check((await admin.locator("tr", { hasText: "Grow maintenance" }).count()) === 1, "monthly payment recorded once");
  const failed = await signedWebhook({
    id: "evt_failed_1",
    type: "invoice.payment_failed",
    data: { object: { id: "in_test_2", parent: { subscription_details: { subscription: sub?.subscription } } } },
  });
  check(failed.status === 200, "invoice.payment_failed accepted");
  await client.goto(planLink);
  check(await client.getByText("Payment issue").isVisible(), "failed payment shows on the client's plan page");

  /* ---------- 10. Marketing ---------- */
  step("Marketing: case study drafted with Claude and published");
  await admin.goto(BASE + "/admin/marketing");
  await admin.selectOption("select[name=source]", `pr:${projectId}`);
  await admin.selectOption("select[name=kind]", "case_study");
  await admin.click("form[action='/admin/marketing/draft'] button[value=ai]");
  await admin.waitForURL(/\/admin\/marketing\/content\//);
  check((await admin.locator("input[name=title]").inputValue()) === CASE_STUDY.title, "Claude's draft opens in the editor");
  const mktCall = claudeCalls[claudeCalls.length - 1];
  check(/Bright Path/.test(JSON.stringify(mktCall.body.messages)), "marketing prompt uses the project's facts");
  await admin.click("button[name=action][value=publish]");
  await admin.waitForLoadState();
  await pub.goto(BASE + "/insights");
  check(await pub.getByText(CASE_STUDY.title).isVisible(), "published case study is listed on /insights");
  await pub.getByText(CASE_STUDY.title).click();
  check(await pub.locator(".prose h3", { hasText: "The challenge" }).isVisible(), "case study page renders its markdown");
  const sitemap = await (await fetch(BASE + "/sitemap.xml")).text();
  check(sitemap.includes("/insights/") && sitemap.includes("/work/vitaltouch-ops"), "sitemap lists work and insights");

  step("Marketing: plays and pitched outreach");
  await admin.goto(BASE + "/admin/marketing?tab=plays");
  check((await admin.locator(".play-item[id^=play-]").count()) >= 6, "plays tab lists the efficiency plays");
  await shot(admin, "10-plays");
  await admin.click("#play-intake .play-more summary");
  check(await admin.locator("#play-intake [data-copy]").isVisible(), "a play opens to its signs and a copyable pitch");
  await admin.locator("#play-intake").screenshot({ path: join(OUT, "10-play-open.png") });
  await admin.setViewportSize({ width: 390, height: 844 });
  check(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "plays tab fits a phone screen");
  await shot(admin, "10-plays-mobile");
  await admin.setViewportSize({ width: 1360, height: 900 });
  await admin.goto(BASE + "/admin/marketing?tab=prospects");
  await admin.fill("form[action='/admin/marketing/prospects'] input[name=name]", "Sam Rivera");
  await admin.fill("form[action='/admin/marketing/prospects'] input[name=company]", "Northside Clinic");
  await admin.fill("form[action='/admin/marketing/prospects'] textarea[name=notes]", "Still uses PDF forms and paper signatures for patient intake.");
  await admin.click("form[action='/admin/marketing/prospects'] button[type=submit]");
  await admin.waitForLoadState();
  check((await admin.locator("select[name=play]").first().inputValue()) === "intake", "prospect notes suggest the intake play");
  await shot(admin, "10-prospects");
  await admin.locator("form[action='/admin/marketing/draft'] button[name=mode]").first().click();
  await admin.waitForURL(/\/admin\/marketing\/content\//);
  const outreachCall = JSON.stringify(claudeCalls[claudeCalls.length - 1].body.messages);
  check(/time-saving idea/.test(outreachCall) && /intake forms could fill in your records/i.test(outreachCall), "outreach prompt leads with the play's pitch");

  /* ---------- 11. Dashboard & admin pages ---------- */
  step("Dashboard and admin pages");
  await admin.goto(BASE + "/admin");
  check((await admin.locator(".stat-value").first().textContent()) !== "$0", "collected this month is not zero");
  check((await admin.locator(".bar-group").count()) === 6, "revenue chart has six months");
  check(
    await admin.locator("section.card", { hasText: "Active projects" }).getByText("Bright Path Home Care").first().isVisible(),
    "a plan that starts mid-build keeps the project in Active projects",
  );
  await admin.locator(".bar-group").last().hover();
  check(await admin.locator(".chart-tip").isVisible(), "chart tooltip appears on hover");
  await shot(admin, "11-dashboard");
  for (const path of [
    "/admin/projects",
    "/admin/clients",
    "/admin/billing",
    "/admin/billing?tab=maintenance",
    "/admin/marketing?tab=prospects",
    "/admin/marketing?tab=library",
    "/admin/settings",
    `/admin/projects/${projectId}`,
  ]) {
    const r = await admin.goto(BASE + path);
    check(r.status() === 200, `GET ${path} is 200`);
  }
  await shot(admin, "11-project-overview");

  check(consoleErrors.length === 0, `no browser console errors${consoleErrors.length ? ":\n    " + consoleErrors.join("\n    ") : ""}`);
} catch (err) {
  failures.push(String(err?.stack || err));
  console.error(err);
} finally {
  await browser?.close();
  shutdown();
}

console.log(`\n${passed} passed, ${failures.length} failed. Screenshots: ${OUT}`);
if (failures.length) {
  console.log("\nFailures:\n- " + failures.join("\n- "));
  if (process.env.E2E_SHOW_LOG) console.log(workerLog.slice(-5000));
  process.exit(1);
}
process.exit(0);
