/** What both end-to-end tests share: checks that count themselves, a Worker with its own database, and a browser. */
import { execSync, spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "../..");
export const PASSWORD = "e2e-admin-password";

let passed = 0;
export const failures = [];
export function check(cond, message) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failures.push(message);
    console.log(`  ✗ ${message}`);
  }
}
export function step(name) {
  console.log(`\n▸ ${name}`);
}

/** Prints the result and ends the process with it. */
export function finish(out, log) {
  console.log(`\n${passed} passed, ${failures.length} failed. Screenshots: ${out}`);
  if (failures.length) {
    console.log("\nFailures:\n- " + failures.join("\n- "));
    if (process.env.E2E_SHOW_LOG) console.log(log().slice(-5000));
  }
  process.exit(failures.length ? 1 : 0);
}

export async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const globalRoot = execSync("npm root -g").toString().trim();
    return createRequire(join(globalRoot, "noop.js"))(join(globalRoot, "playwright"));
  }
}

export function listen(server) {
  return new Promise((res) => server.listen(0, "127.0.0.1", () => res(server.address().port)));
}

export function readBody(req) {
  return new Promise((res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => res(data));
  });
}

/**
 * A stand-in for Resend. Every email the Worker sends lands here, so a test can read codes and links.
 * Addresses at bounce.example fail, to test what happens when email can't be sent.
 */
export function mockEmail() {
  const emails = [];
  const server = createServer(async (req, res) => {
    const body = await readBody(req);
    if (req.method !== "POST" || req.url !== "/emails" || req.headers.authorization !== "Bearer re_e2e") {
      res.writeHead(401).end();
      return;
    }
    const json = JSON.parse(body || "{}");
    if ((json.to ?? []).some((t) => t.endsWith("@bounce.example"))) {
      res.writeHead(422, { "content-type": "application/json" }).end('{"message":"mailbox unavailable"}');
      return;
    }
    emails.push(json);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: `email_${emails.length}` }));
  });
  return { server, emails, lastEmail: (to) => [...emails].reverse().find((e) => e.to?.includes(to)) };
}

/** Starts the real Worker on an empty database. `seed` is SQL to run on it first. */
export async function startWorker({ name, port, env, seed }) {
  const base = `http://127.0.0.1:${port}`;
  const state = join(ROOT, `test-results/${name}-state`);
  const out = join(ROOT, `test-results/${name}`);
  for (const dir of [state, out]) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
  }
  const envFile = join(state, "e2e.env");
  writeFileSync(envFile, [`SITE_URL=${base}`, `ADMIN_PASSWORD=${PASSWORD}`, "SESSION_SECRET=e2e-session-secret-0123456789", ...env].join("\n"));
  const options = { cwd: ROOT, env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } };
  console.log("Applying migrations to a fresh local database…");
  execSync(`npx wrangler d1 migrations apply builtonce --local --persist-to "${state}"`, { ...options, stdio: "pipe" });
  // The tests count days in UTC, so the business does too.
  const file = join(state, "seed.sql");
  writeFileSync(file, `INSERT INTO settings (key, value) VALUES ('time_zone', 'UTC');\n${seed ?? ""}`);
  execSync(`npx wrangler d1 execute builtonce --local --persist-to "${state}" --file "${file}"`, { ...options, stdio: "pipe" });

  console.log(`Starting the Worker on ${base}…`);
  const worker = spawn(
    "npx",
    ["wrangler", "dev", "--port", String(port), "--ip", "127.0.0.1", "--persist-to", state, "--env-file", envFile, "--show-interactive-dev-session=false"],
    { ...options, stdio: ["ignore", "pipe", "pipe"], detached: true },
  );
  let log = "";
  worker.stdout.on("data", (d) => (log += d));
  worker.stderr.on("data", (d) => (log += d));
  const stop = () => {
    try {
      process.kill(-worker.pid, "SIGTERM");
    } catch {}
  };
  const ready = async () => {
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(base + "/robots.txt")).ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("Worker did not start:\n" + log.slice(-3000));
  };
  return { base, out, stop, ready, log: () => log };
}

/** Fills a list a line at a time, the way a person would: the boxes that were there go, and Enter starts the next one. */
export async function fillLines(scope, name, text) {
  const list = scope.locator(".lines", { has: (scope.page?.() ?? scope).locator(`textarea[name=${name}]`) }).first();
  const rows = list.locator("li textarea");
  while ((await rows.count()) > 1) await list.locator(".lines-out").last().click();
  if (!(await rows.count())) await list.locator(".lines-add").click();
  const [first, ...others] = text.split("\n");
  await rows.first().fill(first);
  for (const line of others) {
    await rows.last().press("Enter");
    await rows.last().fill(line);
  }
}

/** Opens pages that remember every script error. */
export function pageMaker(consoleErrors) {
  return async (ctx) => {
    const page = await ctx.newPage();
    // The tests request some error pages on purpose (401, 403, 404, 422); the browser logs those loads. Real script errors still count.
    page.on("console", (m) => {
      if (m.type() !== "error" || /Failed to load resource: the server responded with a status of (401|403|404|422)/.test(m.text())) return;
      consoleErrors.push(`${page.url()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => consoleErrors.push(`${page.url()}: ${e}`));
    page.on("dialog", (d) => d.accept());
    return page;
  };
}
