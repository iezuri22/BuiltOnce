#!/usr/bin/env node
/**
 * End-to-end test of the client portal in depth, on a project that's already under way: weekly updates, to-dos,
 * approving and trying requirements, comments pinned to a mockup and its versions, files, urgent requests, search,
 * who sees billing, messages that arrive on their own, what another client can't reach, and meetings read against
 * where the project stands.
 *
 * Usage: npm run test:e2e -- portal   (screenshots land in test-results/portal/)
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { PASSWORD, check, failures, fillLines, finish, listen, loadPlaywright, mockEmail, pageMaker, startWorker, step } from "./harness.mjs";

const PORT = Number(process.env.E2E_PORTAL_PORT || 8791);

/* ---------------- a client with a project under way ---------------- */

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const at = (n) => `${day(n)}T09:00:00Z`;
const sql = (v) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const insert = (table, row) => `INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(sql).join(", ")});`;
const feature = (title, priority, detail = "") => ({ id: title.toLowerCase().replaceAll(" ", "-"), title, detail, priority, description: "", done: [], files: [] });
const REQUIREMENTS = {
  summary: "Online booking for three offices.",
  goals: ["Fewer calls to the front desk"],
  users: ["Patients", "Front desk"],
  features: [feature("Online booking", "must", "Patients pick a time."), feature("Text reminders", "should", "The day before."), feature("Waiting list", "could")],
  integrations: ["Google Calendar"],
  constraints: [],
  risks: [],
  questions: ["Which days are you open?"],
  suggested_type: "web_app",
};
const person = (id, client_id, name, role) => insert("client_users", { id, client_id, name, email: `${id}@example.com`, role, email_verified_at: at(-40), created_at: at(-40) });
const session = (id) => insert("client_sessions", { id: createHash("sha256").update(`${id}-session`).digest("hex"), user_id: id, expires_at: at(20) });
const brief = JSON.stringify(REQUIREMENTS);
const seed = [
  insert("clients", { id: "c1", name: "Dana Reed", company: "Harbor Dental", email: "dana@example.com", created_at: at(-40) }),
  insert("clients", { id: "c2", name: "Lee Park", company: "Other Co", email: "lee@example.com", created_at: at(-40) }),
  person("dana", "c1", "Dana Reed", "owner"),
  person("sam", "c1", "Sam Ortiz", "member"),
  person("lee", "c2", "Lee Park", "owner"),
  ...["dana", "sam", "lee"].map(session),
  insert("projects", { id: "p1", client_id: "c1", name: "Harbor Dental — Booking", type: "web_app", status: "active", start_date: day(-9), requirements_json: brief, shared_requirements_json: brief, requirements_shared_at: at(-8), requirements_updated_at: at(-8), created_at: at(-30) }),
  insert("projects", { id: "p2", client_id: "c2", name: "Other Co — Website", type: "website", status: "active", start_date: day(-2), created_at: at(-3) }),
  insert("invoices", { id: "i1", project_id: "p1", number: "INV-7", description: "Harbor Dental — Booking — Phase 2: Build", amount_cents: 240000, status: "open", due_date: day(5), token: "invoicetokenharbor0001", created_at: at(-1) }),
].join("\n");

const { server: resend, lastEmail } = mockEmail();
const resendPort = await listen(resend);
const worker = await startWorker({ name: "portal", port: PORT, seed, env: ["RESEND_API_KEY=re_e2e", `RESEND_API_BASE=http://127.0.0.1:${resendPort}`, "NOTIFY_EMAIL=owner@builtonce.example"] });
const { base: BASE, out: OUT } = worker;
const shutdown = () => {
  worker.stop();
  resend.close();
};
process.on("SIGINT", () => {
  shutdown();
  process.exit(130);
});

/** A Word file with these paragraphs, zipped the way Word does it. */
function docx(paragraphs) {
  const xml = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.map((p) => `<w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr>${p && `<w:r><w:t xml:space="preserve">${p}</w:t></w:r>`}</w:p>`).join("")}</w:body></w:document>`;
  const [name, data] = [Buffer.from("word/document.xml"), deflateRawSync(xml)];
  const sizes = Buffer.alloc(12);
  sizes.writeUInt32LE(crc32(xml), 0);
  sizes.writeUInt32LE(data.length, 4);
  sizes.writeUInt32LE(Buffer.byteLength(xml), 8);
  const u16 = (...n) => Buffer.concat(n.map((x) => (((b) => (b.writeUInt16LE(x), b))(Buffer.alloc(2)))));
  const u32 = (...n) => Buffer.concat(n.map((x) => (((b) => (b.writeUInt32LE(x), b))(Buffer.alloc(4)))));
  const local = Buffer.concat([u32(0x04034b50), u16(20, 0, 8, 0, 0), sizes, u16(name.length, 0), name, data]);
  const central = Buffer.concat([u32(0x02014b50), u16(20, 20, 0, 8, 0, 0), sizes, u16(name.length, 0, 0, 0, 0), u32(0, 0), name]);
  return Buffer.concat([local, central, u32(0x06054b50), u16(0, 0, 1, 1), u32(central.length, local.length), u16(0)]);
}

const { chromium } = await loadPlaywright();
let browser;

try {
  await worker.ready();
  browser = await chromium.launch();
  const consoleErrors = [];
  const newPage = pageMaker(consoleErrors);
  const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true });
  const signedIn = async (who, viewport = { width: 1280, height: 900 }) => {
    const ctx = await browser.newContext({ viewport });
    await ctx.addCookies([{ name: "bo_client", value: `${who}-session`, domain: "127.0.0.1", path: "/" }]);
    return newPage(ctx);
  };
  /** A request as one person, without following where it leads. */
  const as = (who, path, form) => {
    const headers = { cookie: `bo_client=${who}-session`, ...(form ? { origin: BASE } : {}) };
    const body = form && Object.entries(form).reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
    return fetch(BASE + path, { method: form ? "POST" : "GET", headers, body, redirect: "manual" });
  };
  const PROJECT = "/portal/projects/p1";
  const send = (page, button) => Promise.all([page.waitForNavigation(), button.click()]);
  const text = (page) => page.locator("main").innerText();

  const [dana, sam, admin] = await Promise.all([signedIn("dana"), signedIn("sam", { width: 390, height: 844 }), browser.newContext({ viewport: { width: 1360, height: 900 } }).then(newPage)]);
  await admin.goto(BASE + "/admin/login");
  await admin.fill("input[name=password]", PASSWORD);
  await send(admin, admin.locator("button[type=submit]"));
  const tab = (name) => admin.goto(`${BASE}/admin/projects/p1?tab=${name}`);
  const flash = (words) => admin.locator(".flash", { hasText: words }).isVisible();
  const png = (page) => page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 700 } });

  /* ---------- 1. Updates ---------- */
  step("Weekly updates");
  await admin.goto(BASE + "/admin");
  const updateDue = admin.locator(".attention tr", { hasText: "Post an update" });
  check(await updateDue.filter({ hasText: "Harbor Dental" }).isVisible(), "a project that's gone a week without an update is on the dashboard");
  check((await updateDue.filter({ hasText: "Other Co" }).count()) === 0, "a newer one isn't");
  await tab("updates");
  const write = admin.locator("#add-update");
  await write.locator("[name=summary]").fill("The booking screens are done.");
  await fillLines(write, "done", "Booking screens\nOpening hours for each office");
  await fillLines(write, "next", "Text reminders");
  await write.locator("[name=body]").fill("Try it on **your phone** too.");
  await send(admin, write.getByRole("button", { name: "Save as draft" }));
  await dana.goto(BASE + PROJECT + "/updates");
  check((await flash("Saved as a draft")) && /No updates yet/.test(await text(dana)), "a draft stays private");
  await admin.locator(".item", { hasText: "The booking screens are done." }).getByRole("button", { name: "Finish and post" }).click();
  await send(admin, admin.locator(".panel:popover-open").getByRole("button", { name: "Post to the client" }));
  check((await flash("Update posted")) && lastEmail("dana@example.com")?.text.includes(`${PROJECT}/updates`), "posting it emails the client a link");
  await dana.goto(BASE + "/portal");
  check(await dana.locator(".update", { hasText: "The booking screens are done." }).getByText("On track").isVisible(), "the newest update is on their home page, and says how it's going");
  check(!/Plan and price|Dates come with the proposal/.test(await text(dana)), "and nothing there still talks about planning");
  await shot(dana, "01-home");
  await dana.goto(BASE + PROJECT);
  check((await dana.locator(".project-tabs a", { hasText: "Updates" }).innerText()).includes("1"), "the project counts it as new");
  await dana.goto(BASE + PROJECT + "/updates");
  const update = dana.locator(".update").first();
  check((await update.locator(".is-done li").count()) === 2 && (await update.locator(".is-next li").count()) === 1 && (await update.locator(".rich strong").innerText()) === "your phone", "what's done, what's next and the detail read clearly");
  await update.locator(".update-talk > summary").click();
  await update.locator("textarea").fill("It works on mine.");
  await send(dana, update.locator(".update-talk button[type=submit]"));
  check(await dana.locator(".update .comments", { hasText: "It works on mine." }).isVisible(), "the client comments on it");
  check(!/\d/.test(await dana.locator(".project-tabs a", { hasText: "Updates" }).innerText()), "and it's no longer new");
  await shot(dana, "01-updates");
  await tab("updates");
  check(await admin.locator(".item .thread-msg", { hasText: "It works on mine." }).isVisible(), "the team reads the comment beside the update");
  await admin.goto(BASE + "/admin");
  check((await updateDue.filter({ hasText: "Harbor Dental" }).count()) === 0, "the reminder is gone");

  /* ---------- 2. To-dos ---------- */
  step("What the team needs from the client");
  await tab("tasks");
  const askFor = async (title, due, detail = "", side = "client") => {
    await admin.locator(`button[popovertarget=add-${side}]`).first().click();
    const form = admin.locator(`#add-${side} form`);
    await form.locator("[name=title]").fill(title);
    await form.locator("[name=due_on]").fill(due);
    await form.locator("[name=detail]").fill(detail);
    await send(admin, form.locator("button[type=submit]"));
  };
  await askFor("Send your logo", day(-1), "A PNG or an SVG.");
  await askFor("Choose who tests it", day(6));
  check(lastEmail("dana@example.com")?.text.includes(`${PROJECT}/todo`), "asking for something emails the client");
  await dana.goto(BASE + "/portal");
  check(await dana.locator(".todo-late", { hasText: "Send your logo" }).isVisible(), "it's on their home page, marked late once the date has passed");
  await dana.goto(BASE + PROJECT + "/todo");
  const task = (title) => dana.locator("details.task", { hasText: title });
  check((await task("Send your logo").getByText(/Was due/).isVisible()) && (await task("Send your logo").evaluate((d) => d.open)), "the most pressing one is open");
  await task("Send your logo").getByRole("button", { name: "Send", exact: true }).click();
  await dana.waitForURL(/err=empty/);
  check(await dana.locator(".alert-error").isVisible(), "an empty reply says what's missing");
  await task("Send your logo").locator("input[type=file]").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await png(dana) });
  await task("Send your logo").locator(".attach-list li").waitFor();
  await send(dana, task("Send your logo").getByRole("button", { name: "Mark as done" }));
  check(await dana.locator(".task-done", { hasText: "Send your logo" }).getByText("Dana Reed").isVisible(), "they send it, and it moves to Done with their name");
  await shot(dana, "02-todo");
  await tab("tasks");
  const logo = admin.locator("#tasks tr", { hasText: "Send your logo" });
  check((await logo.getByText(/^Dana/).first().isVisible()) && (await logo.locator(".row-said").isVisible()), "the team sees who did it, and that they sent something");
  await logo.locator(".row-open").click();
  check(await admin.locator(".panel:popover-open .attached-images img").isVisible(), "opening it shows the file");
  await admin.keyboard.press("Escape");
  await send(admin, logo.getByRole("button", { name: "Put back" }));
  await dana.reload();
  check((await dana.locator(".task-done").count()) === 0 && (await task("Send your logo").isVisible()), "the team can ask again");
  const taskId = (await task("Choose who tests it").getAttribute("id")).slice(5);
  await send(admin, admin.locator("#tasks tr", { hasText: "Choose who tests it" }).getByRole("button", { name: "Done:" }));
  await dana.reload();
  await dana.locator(".task-done > summary").click();
  await send(dana, dana.locator(".task-done").getByRole("button", { name: "Not done yet" }));
  check((await dana.locator(".task-done").count()) === 0, "and the client can say something isn't done after all");

  /* ---------- 3. Requirements ---------- */
  step("Requirements: approve, follow and try");
  await dana.goto(BASE + PROJECT + "/requirements");
  const firstShared = await dana.locator("#approve input[name=at]").inputValue();
  await send(dana, dana.getByRole("button", { name: "Approve requirements" }));
  check(/Approved by Dana Reed/.test(await text(dana)) && (await dana.locator("#approve").count()) === 0, "the client approves the requirements");
  check(/approved the requirements/i.test(lastEmail("owner@builtonce.example")?.text ?? ""), "and the team is told");
  const share = async (change) => {
    await tab("requirements");
    await change();
    await send(admin, admin.getByRole("button", { name: "Save and share" }));
  };
  const features = admin.locator("textarea[name=features]");
  await share(async () => {
    await fillLines(admin, "questions", "Which days are you open?\nWho answers the phone?");
    await fillLines(admin, "risks", "Two offices share one phone line\nThe front desk is short a person\nHoliday closures");
    const risks = admin.locator(".lines", { has: admin.locator("textarea[name=risks]") });
    await risks.locator(".lines-out").nth(1).click();
    check((await risks.locator("li").count()) === 2 && (await admin.locator("textarea[name=risks]").inputValue()) === "Two offices share one phone line\nHoliday closures", "a list in the brief has a line for each thing, to add or take out");
  });
  await dana.reload();
  check((await dana.locator("#questions li").count()) === 2 && (await dana.locator("#approve").count()) === 0, "a new question doesn't undo the approval");
  await share(async () => features.fill((await features.inputValue()).replace("The day before.", "Two days before.").replace(/\n?could: Waiting list.*/, "") + "\nshould: Pay online — Card or bank"));
  await dana.reload();
  const changed = await dana.locator("#approve").innerText();
  check(/Changed since you approved/.test(changed) && /New\s+Pay online/.test(changed) && /Changed\s+Text reminders/.test(changed) && /Removed\s+Waiting list/.test(changed), "after a change they see exactly what's new, different and gone");
  await shot(dana, "03-approve-changes");
  const stale = await as("dana", `${PROJECT}/requirements/approve`, { at: firstShared });
  check(/err=newer/.test(stale.headers.get("location")), "approving a copy that's been replaced doesn't count");
  await send(dana, dana.getByRole("button", { name: "Approve changes" }));
  check((await dana.locator("#approve").count()) === 0, "they approve the changes");

  await tab("requirements");
  await admin.selectOption("select[name=status-online-booking]", "ready");
  await admin.selectOption("select[name=status-text-reminders]", "building");
  await send(admin, admin.getByRole("button", { name: "Save progress" }));
  check((await flash("Progress saved")) && /Ready to try: Online booking/.test(lastEmail("dana@example.com")?.subject ?? ""), "the team marks what's ready to try, and the client gets an email");
  await dana.goto(BASE + "/portal");
  check(await dana.locator(".todo", { hasText: "A finished feature is ready to try" }).isVisible(), "it's on their to-do list");
  await dana.goto(BASE + PROJECT + "/requirements");
  check((await dana.locator(".reqm", { hasText: "Online booking" }).getByText("Ready to try").isVisible()) && (await dana.locator(".reqm", { hasText: "Text reminders" }).getByText("Being built").isVisible()), "every requirement says how far along it is");
  await dana.click(".reqm:has-text('Online booking')");
  await dana.locator("#try").getByRole("button", { name: "Needs work" }).click();
  await dana.waitForURL(/err=words/);
  check(await dana.locator("#try .alert-error").isVisible(), "saying it needs work needs a few words");
  await dana.locator("#try textarea").fill("Saturday is missing.");
  await send(dana, dana.locator("#try").getByRole("button", { name: "Needs work" }));
  check((await dana.locator("#try").count()) === 0 && (await dana.locator("#comments", { hasText: "Saturday is missing." }).isVisible()), "what's wrong goes to the team, and it's being built again");
  await tab("requirements");
  check((await admin.locator("select[name=status-online-booking]").inputValue()) === "building", "the team sees that too");
  await admin.selectOption("select[name=status-online-booking]", "ready");
  await send(admin, admin.getByRole("button", { name: "Save progress" }));
  await dana.reload();
  await send(dana, dana.locator("#try").getByRole("button", { name: "It works" }));
  await dana.goto(BASE + PROJECT + "/requirements");
  check(await dana.locator(".reqm", { hasText: "Online booking" }).getByText("Done").isVisible(), "once it works for them, it's done");
  await shot(dana, "03-requirements");

  /* ---------- 4. Mockups ---------- */
  step("Mockups: comments on the screen, and earlier versions");
  await tab("mockups");
  const add = admin.locator("#add-mockup");
  await add.locator("[name=title]").fill("Booking page");
  await add.locator("input[type=file]").setInputFiles([{ name: "one.png", mimeType: "image/png", buffer: await png(dana) }, { name: "two.png", mimeType: "image/png", buffer: await png(admin) }]);
  await add.locator(".hint", { hasText: /^2 files, / }).waitFor();
  await send(admin, add.locator("button[value='1']"));
  await dana.goto(BASE + PROJECT + "/mockups");
  await dana.click(".mock");
  await dana.waitForURL(/\/mockups\/[^/]+$/);
  const mockup = new URL(dana.url()).pathname;
  const mockupId = mockup.split("/").at(-1);
  const screen = dana.locator(".shot-on img").first();
  await screen.evaluate((i) => i.decode());
  await screen.click({ position: { x: 90, y: 120 } });
  check(await dana.locator(".pin-form textarea").evaluate((t) => t === document.activeElement), "a click on a screen opens a comment on that spot");
  await dana.keyboard.press("Escape");
  check((await dana.locator(".pin-form, .pin-new").count()) === 0, "Escape puts it away");
  const box = await screen.boundingBox();
  await screen.click({ position: { x: box.width / 4, y: box.height / 2 } });
  await dana.locator(".pin-form textarea").fill("Make this button bigger");
  await Promise.all([dana.waitForNavigation(), dana.keyboard.press("Control+Enter")]);
  const pin = dana.locator(".shot-on .pin");
  const where = await pin.evaluate((p) => [parseFloat(p.style.left), parseFloat(p.style.top)]);
  check((await pin.innerText()) === "1" && Math.abs(where[0] - 25) < 1 && Math.abs(where[1] - 50) < 1, "it's numbered, on the spot they chose");
  check(await dana.locator(".comments > li", { hasText: "Make this button bigger" }).locator(".pin-no").isVisible(), "and listed with its number");
  await dana.getByText("Full size").first().click();
  check((await dana.locator("dialog.viewer[open] span").first().innerText()) === "Booking page, screen 1 of 2", "a screen opens full size over the page");
  await dana.keyboard.press("ArrowRight");
  check((await dana.locator("dialog.viewer span").first().innerText()) === "Booking page, screen 2 of 2", "with the next one a key press away");
  await dana.keyboard.press("Escape");
  await shot(dana, "04-mockup");
  const file = await dana.locator("[data-pin-file]").first().getAttribute("data-pin-file");
  await as("dana", `${PROJECT}/comments`, { topic: `item:${mockupId}`, body: "Out of range", pin_file: file, pin_x: "4", pin_y: "0.1" });
  await dana.reload();
  check((await pin.count()) === 1 && (await dana.getByText("Out of range").isVisible()), "a spot that isn't on the screen is kept as an ordinary comment");
  await send(dana, dana.getByRole("button", { name: "Ask for changes" }));
  check(await dana.locator(".review-changes").isVisible(), "comments on the screen are enough to ask for changes");

  await tab("mockups");
  await send(admin, admin.locator(".item", { hasText: "Booking page" }).getByRole("link", { name: "Read what they said" }));
  check(await admin.locator(".shot-on .pin").isVisible(), "the team sees the same spot");
  await send(admin, admin.getByRole("button", { name: "Mark as changed" }).first());
  await shot(admin, "04-admin-mockup");
  await dana.reload();
  check(await dana.locator(".shot-on .pin-done").isVisible(), "once it's changed, the client sees that it's done");
  await tab("mockups");
  const card = admin.locator(".item", { hasText: "Booking page" });
  await card.getByRole("button", { name: "Edit or add a version" }).click();
  await card.locator("input[type=file]").setInputFiles({ name: "three.png", mimeType: "image/png", buffer: await png(admin) });
  await send(admin, card.getByRole("button", { name: "Save" }));
  await dana.reload();
  check((await dana.locator(".shot-on img").count()) === 1 && (await pin.count()) === 0 && (await dana.locator(".versions a").count()) === 2, "a new version starts clean, with the earlier one a click away");
  await dana.click(".versions a:has-text('Version 1')");
  await dana.waitForURL(/v=1/);
  await dana.locator(".shot-on img").first().click();
  check((await dana.locator(".shot-on img").count()) === 2 && (await pin.count()) === 1 && (await dana.locator(".pin-form").count()) === 0 && (await dana.getByRole("button", { name: "Approve" }).count()) === 0, "the earlier version keeps its comments, and can only be looked at");

  /* ---------- 5. Files ---------- */
  step("Files");
  await dana.goto(BASE + PROJECT + "/files");
  await dana.locator(".drop-form input[type=file]").setInputFiles({ name: "prices.csv", mimeType: "text/csv", buffer: Buffer.from("cleaning,90\n") });
  await send(dana, dana.getByRole("button", { name: "Add to the project" }));
  const files = dana.locator(".file-rows > li");
  const names = async () => (await files.locator("strong").allInnerTexts()).join();
  check(/prices\.csv/.test(await names()) && /logo\.png/.test(await names()) && /three\.png/.test(await names()), "every file is in one place, wherever it was shared");
  await shot(dana, "05-files");
  await dana.click(".tabs a:has-text('From you')");
  await dana.waitForURL(/show=client/);
  check((await names()) === "prices.csv,logo.png", "with the client's own a click away");
  check((await files.filter({ hasText: "logo.png" }).getByRole("button", { name: "Remove" }).count()) === 0, "a file that's part of a message stays with it");
  await tab("files");
  await admin.locator("form[action$='/files'] input[type=file]").setInputFiles({ name: "contract.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n") });
  await send(admin, admin.getByRole("button", { name: "Share with client" }));
  await dana.goto(BASE + PROJECT + "/files?show=team");
  check(/contract\.pdf/.test(await names()) && /contract\.pdf/.test(lastEmail("dana@example.com")?.text ?? ""), "the team shares a file on its own, and the client gets an email");
  const contract = (await files.filter({ hasText: "contract.pdf" }).locator(".file-open").getAttribute("href")).split("/").at(-1);
  check((await as("dana", `${PROJECT}/files/${contract}/delete`, {})).status === 404, "the client can't remove what the team shared");
  await dana.goto(BASE + PROJECT + "/files");
  await send(dana, files.filter({ hasText: "prices.csv" }).getByRole("button", { name: "Remove" }));
  check(!/prices\.csv/.test(await names()), "but can remove their own");

  /* ---------- 6. Requests ---------- */
  step("Requests: urgent ones, screenshots and a last check");
  await sam.goto(BASE + "/portal/requests");
  await sam.getByRole("radio", { name: "Problem" }).check();
  await sam.fill("[name=title]", "Booking page is blank");
  await sam.fill("[name=body]", "On my phone, since this morning.");
  await sam.check("[name=urgent]");
  await sam.locator("form[enctype] input[type=file]").setInputFiles({ name: "blank.png", mimeType: "image/png", buffer: await png(admin) });
  await send(sam, sam.getByRole("button", { name: "Send request" }));
  const request = new URL(sam.url()).pathname;
  check((await sam.locator(".attached-images img").isVisible()) && /urgent/i.test(await text(sam)), "a member sends an urgent request with a screenshot");
  check(/urgent/i.test(JSON.stringify(lastEmail("owner@builtonce.example"))), "the team's email says that it's urgent");
  await admin.goto(BASE + "/admin/requests");
  check(await admin.locator("tr", { hasText: "Booking page is blank" }).getByText("Urgent").isVisible(), "so does the inbox");
  await admin.goto(BASE + request.replace("/portal/", "/admin/"));
  check(await admin.locator(".attached-images img").isVisible(), "the team sees the screenshot");
  await admin.fill("textarea[name=body]", "Fixed. It was a missing file.");
  await admin.locator("form", { has: admin.locator("textarea[name=body]") }).locator("select[name=status]").selectOption("done");
  await send(admin, admin.locator("form", { has: admin.locator("textarea[name=body]") }).locator("button[type=submit]").first());
  await sam.goto(BASE + "/portal/requests");
  await sam.goto(BASE + request);
  await shot(sam, "06-request-phone");
  await send(sam, sam.getByRole("button", { name: "Yes, it's fixed" }));
  check((await sam.getByRole("button", { name: "Yes, it's fixed" }).count()) === 0, "the client confirms that it's fixed");
  await admin.reload();
  check(await admin.getByText("Sam Ortiz confirmed it's done").isVisible(), "and the team sees who checked it");

  /* ---------- 7. Messages ---------- */
  step("Messages arrive on their own");
  await dana.goto(BASE + PROJECT + "/messages");
  const last = await dana.locator("[data-id]").last().getAttribute("data-id");
  check((await as("dana", `${PROJECT}/messages/new?after=${last}`)).status === 204, "asking for new messages is cheap when there are none");
  await tab("messages");
  await admin.fill("#write textarea[name=body]", "Are you free on Friday?");
  await send(admin, admin.locator("#write button[type=submit]"));
  // The page asks every 15 seconds, and whenever someone comes back to it.
  await dana.evaluate(() => [1, 2].forEach(() => document.dispatchEvent(new Event("visibilitychange"))));
  await dana.locator(".said-team", { hasText: "Are you free on Friday?" }).first().waitFor({ timeout: 5000 });
  check((await dana.locator(".said-team", { hasText: "Are you free on Friday?" }).count()) === 1, "a new message shows up once, without a reload");

  /* ---------- 8. Search ---------- */
  step("Search");
  const search = async (page, words) => {
    await page.goto(`${BASE}/portal/search?q=${encodeURIComponent(words)}`);
    return text(page);
  };
  await dana.goto(BASE + "/portal");
  await dana.fill(".side-search input", "booking");
  await Promise.all([dana.waitForNavigation(), dana.press(".side-search input", "Enter")]);
  const groups = await dana.locator(".found h2").allInnerTexts();
  check(["Projects", "Requirements", "Mockups", "Updates", "Requests", "Billing"].every((g) => groups.includes(g)), `one search looks through everything (${groups.join(", ")})`);
  await shot(dana, "08-search");
  check(/contract\.pdf/.test(await search(dana, "contract")) && /Friday/.test(await search(dana, "friday free")), "files and messages too, in any word order");
  await search(dana, "<img src=x onerror=alert(1)>");
  check((await dana.locator("main img").count()) === 0 && (await dana.getByText("Nothing found for").isVisible()), "what's typed stays words");

  /* ---------- 9. Who sees billing ---------- */
  step("Who sees billing");
  await sam.goto(BASE + "/portal/billing");
  check(/\$2,400/.test(await text(sam)), "a member sees billing to begin with");
  await dana.goto(BASE + "/portal/team");
  await send(dana, dana.locator("li", { hasText: "Sam Ortiz" }).getByRole("button", { name: "Hide billing" }));
  check((await as("sam", "/portal/billing")).status === 403 && (await as("dana", "/portal/billing")).status === 200, "an owner can hide it from them");
  const seen = [];
  for (const path of ["/portal", "/portal/projects", PROJECT, `${PROJECT}/todo`, "/portal/search?q=booking", "/portal/search?q=INV-7"]) seen.push(await (await as("sam", path)).text());
  check(!seen.some((html) => /\$2,400|INV-7<|invoicetokenharbor|href="\/portal\/billing"/.test(html)), "and no other page shows them prices or invoices");
  check((await as("sam", "/portal/team/sam/billing", { billing: "1" })).status === 404, "they can't turn it back on themselves");
  await dana.fill("form[action='/portal/team/invite'] [name=name]", "Kim Lowe");
  await dana.fill("form[action='/portal/team/invite'] [name=email]", "kim@example.com");
  await dana.uncheck("form[action='/portal/team/invite'] [name=billing]");
  await send(dana, dana.locator("form[action='/portal/team/invite'] button[type=submit]"));
  const kim = await newPage(await browser.newContext());
  await kim.goto(await dana.locator(".copy-field input").inputValue());
  await send(kim, kim.locator("button[type=submit]"));
  check((await kim.goto(BASE + "/portal/billing")).status() === 403, "someone invited without billing joins without it");
  await admin.goto(BASE + "/admin/clients/c1");
  const samRow = admin.locator("#portal tr", { hasText: "Sam Ortiz" });
  check(await samRow.getByText("No billing").isVisible(), "the team sees who can't see billing");
  await send(admin, samRow.getByRole("button", { name: "Show billing" }));
  check((await as("sam", "/portal/billing")).status === 200, "and can change it");

  /* ---------- 10. Other clients ---------- */
  step("What another client can't reach");
  const reached = [];
  for (const path of ["", "/updates", "/todo", "/requirements", "/requirements/online-booking", "/mockups", `/mockups/${mockupId}`, "/files", "/messages", "/messages/new?after=0"]) reached.push([path, (await as("lee", PROJECT + path)).status]);
  for (const path of [`/portal/files/${file}`, `/portal/files/${contract}`, request]) reached.push([path, (await as("lee", path)).status]);
  const tries = {
    [`${PROJECT}/todo/${taskId}`]: { done: "1" },
    [`${PROJECT}/todo/${taskId}/reopen`]: {},
    [`${PROJECT}/requirements/approve`]: { at: firstShared },
    [`${PROJECT}/requirements/text-reminders/try`]: { answer: "works" },
    [`${PROJECT}/comments`]: { topic: `item:${mockupId}`, body: "Hello" },
    [`${PROJECT}/files`]: { files: new Blob(["a,b"]) },
    [`${PROJECT}/files/${contract}/delete`]: {},
    [`${request}/confirm`]: {},
    "/portal/team/sam/billing": { billing: "" },
    // Through their own project, to something in this one.
    [`/portal/projects/p2/todo/${taskId}`]: { done: "1" },
    [`/portal/projects/p2/files/${contract}/delete`]: {},
    "/portal/projects/p2/comments": { topic: `item:${mockupId}`, body: "Hello" },
  };
  for (const [path, form] of Object.entries(tries)) reached.push([path, (await as("lee", path, form)).status]);
  const open = reached.filter(([, status]) => status !== 404);
  check(!open.length, `every page and action is closed to them (${reached.length} tried)${open.length ? `: ${JSON.stringify(open)}` : ""}`);
  const other = await signedIn("lee");
  check(/Nothing found/.test(await search(other, "booking")) && /Nothing found/.test(await search(other, "contract")), "and search finds them nothing of it");
  check((await fetch(`${BASE}${PROJECT}/updates`, { redirect: "manual" })).status === 303, "signed out, a page asks for a sign-in");
  const cross = await fetch(`${BASE}${PROJECT}/requirements/approve`, { method: "POST", headers: { cookie: "bo_client=dana-session", origin: "https://evil.example" }, redirect: "manual" });
  check(cross.status === 403, "another website can't act for a client");

  /* ---------- 11. Meetings ---------- */
  step("Meetings: read against the project, checked, then added");
  await tab("tasks");
  await askFor("Send the insurance list", day(-3));
  await askFor("Pick a day for training", day(2));
  const asAdmin = async (path, form) => {
    const cookie = (await admin.context().cookies()).map((x) => `${x.name}=${x.value}`).join("; ");
    return fetch(BASE + path, { method: form ? "POST" : "GET", headers: { cookie, origin: BASE }, body: form && new URLSearchParams(form), redirect: "manual" });
  };
  const paste = async (title, met, body) => {
    await admin.goto(`${BASE}/admin/meetings/new?project=p1`);
    const form = admin.locator("#add-meeting");
    await form.locator("[name=body]").fill(body);
    await form.locator("[name=title]").fill(title);
    await form.locator("[name=met_on]").fill(met);
    await send(admin, form.getByRole("button", { name: "Find requirements and next steps" }));
  };
  const found = (words) => admin.locator(".found").filter({ has: admin.locator(`input[value*="${words}"], strong:text("${words}"), a:text("${words}")`) });
  /** The side panel where a row is edited. */
  const editor = async (row) => admin.locator(`#edit-${await row.getAttribute("data-row")}`);
  const opens = async (row) => {
    await row.getByRole("button", { name: /^Edit/ }).click();
    return editor(row);
  };
  const FIRST = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
Ifeanyi Ezurike: Good morning. What else should the booking do?

2
00:00:05.000 --> 00:00:09.000
Dana Reed: We need parents to see the waiting time at each office.

3
00:00:10.000 --> 00:00:15.000
Dana Reed: We'd like a birthday card for every child.

4
00:00:16.000 --> 00:00:22.000
Ifeanyi Ezurike: Okay. We'll send you a price for the waiting times on Thursday. Can you send us the office photos by Friday?`;
  await paste("Check-in", day(-7), FIRST);
  const firstUrl = admin.url();
  check(/\/meetings\//.test(firstUrl) && (await found("aiting time").count()) >= 1 && !/-->|WEBVTT/.test(await text(admin)), "a caption file becomes a clean transcript with what was asked for");
  check(await admin.getByText("goes by keywords").isVisible(), "it says when Claude isn't the one reading");
  await admin.goto(BASE + "/admin");
  check(await admin.locator(".attention tr", { hasText: "Check-in" }).getByText("Read and ready to check").isVisible(), "until it's checked, it waits on the dashboard");
  await dana.goto(BASE + PROJECT + "/todo");
  check(!/office photos/.test(await text(dana)), "and the client sees nothing of it");
  await admin.goto(firstUrl);
  await found("irthday card").locator("input[type=checkbox]").uncheck();
  await send(admin, admin.getByRole("button", { name: "Add to the project" }));
  check(await flash("Added: 1 new requirement, 1 to-do for the client, and 1 next step for us."), "only what's ticked is added");
  const again = await asAdmin(`${new URL(firstUrl).pathname}/add`, { f0: "1", f0_title: "Parents see the waiting time" });
  await tab("requirements");
  const wanted = await admin.locator("textarea[name=features]").inputValue();
  check(again.status === 303 && wanted.match(/waiting time/gi)?.length === 2 && !/birthday/i.test(wanted), `sending it twice adds it once, and what was left out stays out`);
  await dana.goto(BASE + PROJECT + "/todo");
  check(/Send us the office photos/.test(await text(dana)) && !/price for the waiting/.test(await text(dana)), "the client gets their to-do and never sees ours");

  await dana.goto(BASE + PROJECT + "/requirements");
  const asked = dana.locator("#questions li", { hasText: "Which days are you open?" });
  await asked.locator("textarea[name=body]").fill("Here's the sign on our door.");
  await asked.locator("input[type=file]").setInputFiles({ name: "door.png", mimeType: "image/png", buffer: await png(dana) });
  await send(dana, asked.locator("button[type=submit]"));

  const SECOND = `Ifeanyi Ezurike: Morning. Did you get a chance to send the insurance list?
Dana Reed: Yes, I sent it on Monday.
Ifeanyi Ezurike: Thank you. The text reminders are finished, so you can try them.
Dana Reed: Great. I'll pick a day for training by ${new Date(Date.now() + 9 * 86_400_000).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}.
Ifeanyi Ezurike: Okay. Which days are you open?
Dana Reed: Monday to Friday, and every other Saturday.
Dana Reed: We'd still like a birthday card for every child.
Ifeanyi Ezurike: I'll check what that takes. We sent the price for the waiting times yesterday.`;
  await paste("Second check-in", day(0), SECOND);
  const stands = await admin.locator(".stand").innerText();
  check((await admin.locator("h2", { hasText: "Where the project stands" }).isVisible()) && /Done[^]*Still to do[^]*Risks/.test(stands), "the next meeting opens with where the project stands");
  const column = (name) => admin.locator(".stand .band", { has: admin.locator("h3", { hasText: name }) });
  check(/Send the insurance list/.test(await column("Done").innerText()) && !/Send the insurance list/.test(await column("Still to do").innerText()), "what the meeting finished is under done, and off what's left");
  check(/Pick a day for training\s*Dana Reed\s*Due [A-Z][a-z]+ \d+\s*was [A-Z][a-z]+ \d+/.test(await column("Still to do").innerText()), "what's left has its new date, with the old one beside it");
  const side = admin.locator(".panel:popover-open");
  const looksAt = async (title) => {
    await admin.locator(".stand .opens button", { hasText: title }).click();
    return side.innerText();
  };
  check((await admin.locator(".stand li", { hasText: "Which days are you open?" }).locator(".thumbs img").count()) === 1, "a photo shows on the row it belongs to");
  const days = await looksAt("Which days are you open?");
  check(/The answer\s*Monday to Friday, and every other Saturday/.test(days) && /Here's the sign on our door/.test(days), "pressing it opens the answer, and what they wrote in the portal");
  await side.locator("a[data-view]").click();
  const viewer = admin.locator("dialog.viewer[open]");
  check(await viewer.locator("img").isVisible(), "its photo opens full size");
  await shot(admin, "11-photo");
  await admin.keyboard.press("Escape");
  check(!(await viewer.count()) && (await side.isVisible()), "and closes back to where it was");
  await admin.keyboard.press("Escape");
  check(/I sent it on Monday/.test(await looksAt("Send the insurance list")) && (await side.getByRole("link", { name: "Open tasks" }).isVisible()), "every other row opens too, with who said it and a link to its page");
  await admin.keyboard.press("Escape");
  await admin.locator(".jump a", { hasText: "Updates" }).click();
  await admin.waitForFunction(() => /Updates/.test(document.querySelector(".jump [aria-current]").textContent));
  check((await admin.evaluate(() => Math.round(document.querySelector(".jump").getBoundingClientRect().top))) === 0 && (await admin.evaluate(() => document.getElementById("updates").getBoundingClientRect().top >= document.querySelector(".jump").getBoundingClientRect().bottom)), "the bar stays at the top and takes you to each part");
  check((await (await editor(found("Send the insurance list"))).locator("select").inputValue()) === "done" && /I sent it on Monday/.test(await found("Send the insurance list").innerText()), "a late to-do they've done is ticked off, with the words that show it");
  check((await (await editor(found("Pick a day for training"))).locator("select").inputValue()) === "moved" && (await (await editor(found("Pick a day for training"))).locator("input[type=date]").inputValue()) === day(9) && (await admin.locator("[data-group=blue]", { has: found("Pick a day for training") }).count()) === 1, "one with a new date moves");
  check((await (await editor(found("Text reminders"))).locator("select").inputValue()) === "ready", "a finished requirement is ready for them to try");
  check((await (await editor(found("Which days are you open?"))).locator("textarea").inputValue()) === "Monday to Friday, and every other Saturday.", "an open question has its answer");
  check((await (await editor(found("Send a price for the waiting times"))).locator("select").inputValue()) === "done", "what we said we'd do last time is ticked off too");
  const leftOut = found("irthday card");
  check((await leftOut.getByText(/Left out on/).isVisible()) && !(await leftOut.locator("input[type=checkbox]").isChecked()), "something left out last time says so, and isn't ticked");
  await shot(admin, "11-meeting");
  const answer = await opens(found("Which days are you open?"));
  await answer.locator("textarea").fill("Weekdays, and every other Saturday.");
  await answer.getByRole("button", { name: "Apply" }).click();
  check(!(await answer.isVisible()) && /Weekdays, and every other Saturday/.test(await found("Which days are you open?").innerText()), "each row is edited in a panel at the side, and says what the panel says");
  const reminders = await opens(found("Text reminders"));
  await reminders.locator("select").selectOption("done");
  const nowDone = await admin.locator("[data-group=green]", { has: found("Text reminders") }).count();
  await reminders.locator("select").selectOption("ready");
  await reminders.getByRole("button", { name: "Apply" }).click();
  check(nowDone === 1 && (await admin.locator("[data-group=teal]", { has: found("Text reminders") }).count()) === 1, "and sits under what happens to it, as soon as that's changed");
  const letter = admin.locator("[data-letter]");
  const says = (words) => admin.waitForFunction((x) => document.querySelector("[data-letter]").innerText.includes(x), words);
  await says("Weekdays, and every other Saturday.");
  const drafted = await letter.innerText();
  check(/Done\s*Send the insurance list[^]*Ready for you to try\s*Text reminders[^]*Decided\s*Which days are you open\? Weekdays[^]*What we need from you[^]*Send your logo \(was due [^]*Pick a day for training, by/.test(drafted), "the follow-up is written from what's ticked, with the changes made to it");
  check(!/price for the waiting|birthday|phone line/i.test(drafted), "and leaves out our own work, the risks and what isn't ticked");
  await found("Send the insurance list").locator(".found-tick input").uncheck();
  await admin.waitForFunction(() => !/^Done/.test(document.querySelector("[data-letter]").innerText));
  await found("Send the insurance list").locator(".found-tick input").check();
  await admin.locator("input[name=tell_ours]").check();
  await says("Send a price for the waiting times");
  await admin.locator("input[name=tell_ours]").uncheck();
  await admin.waitForFunction(() => /^Done/.test(document.querySelector("[data-letter]").innerText) && !/price for the waiting/.test(document.querySelector("[data-letter]").innerText));
  check((await letter.innerText()) === drafted, "it follows every tick, both ways");
  await admin.locator("[popovertarget=edit-followup]").first().click();
  const written = admin.locator("#followup-text");
  await written.fill(`Good to talk today.\n\n${await written.inputValue()}`);
  await admin.locator("#edit-followup").getByRole("button", { name: "Apply" }).click();
  check(/^Good to talk today\.\s*Done/.test(await letter.innerText()), "it can be put in our own words");
  await shot(admin, "11-followup");
  await admin.locator("input[name=share_recap]").check();
  await send(admin, admin.getByRole("button", { name: "Add to the project" }));
  check((await flash("Added: 5 updates")) && /Weekdays, and every other Saturday/.test(await text(admin)) && /Where the project stood/.test(await text(admin)), "the updates are made and kept on record");
  await shot(admin, "11-added");
  await dana.goto(BASE + PROJECT + "/todo");
  const training = await dana.locator(".task", { hasText: "Pick a day for training" }).innerText();
  check((await dana.locator(".task-done", { hasText: "Send the insurance list" }).count()) === 1 && training.includes(`By ${new Date(`${day(9)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`), "the client's list has it crossed off, and the new date");
  const mail = lastEmail("dana@example.com");
  check(/Good to talk today/.test(mail?.text) && /Text reminders/.test(mail?.text) && !/price for the waiting|birthday|phone line/i.test(mail?.text), "their email has the follow-up and nothing internal");
  await dana.goto(BASE + PROJECT + "/requirements");
  const notes = await text(dana);
  check(/Recap: Second check-in/.test(notes) && !/Did you get a chance/.test(await dana.content()), "they read the recap, and the transcript stays private");
  await dana.goto(BASE + PROJECT + "/timeline");
  const linesIn = (page, kind) => page.locator(".tl-step", { hasText: "This week" }).locator(`.tl-is-${kind} .tl-row`);
  const reading = async (page, kind) => (await linesIn(page, kind).allTextContents()).join("\n");
  const theirs = (kind) => linesIn(dana, kind);
  // The rest of a long week is folded away.
  const unfold = (page) => page.locator(".tl details").evaluateAll((all) => all.forEach((d) => (d.open = true)));
  await shot(dana, "11-client-timeline");
  await unfold(dana);
  check(/Second check-in/.test(await reading(dana, "met")) && /Send the insurance list/.test(await reading(dana, "done")) && /Text reminders/.test(await reading(dana, "done")) && /Which days are you open\?\s*Weekdays, and every other Saturday/.test(await reading(dana, "changed")), "the client has their own timeline, with what each meeting finished and decided");
  check(/Send your logo\s*Waiting on you\s*\d+ days? late\s*Due [A-Z][a-z]+ \d+/.test(await reading(dana, "late")) && (await dana.locator(".tl-word").count()) > 0 && /On track|At risk|Delayed/.test(await dana.locator(".tl").innerText()), "it says what's late and by how long, and how each week went");
  check(!/price for the waiting|birthday|phone line|Recap:|Did you get a chance/i.test(await dana.content()) && (await dana.locator(".tl-row strong").filter({ hasText: /^Check-in$/ }).count()) === 0, "without our own work, the risks, the transcript, or a meeting we haven't posted");
  check((await dana.locator(".tl-row").evaluateAll((rows) => rows.every((r) => /^(Due )?[A-Z][a-z]+ \d+(, \d{4})?$/.test(r.lastElementChild.querySelector("time")?.textContent.trim() ?? "")))), "every line has its date in the same place");
  check((await theirs("done").filter({ hasText: "Text reminders" }).count()) === 1 && (await theirs("done").filter({ hasText: "Send the insurance list" }).count()) === 1, "each thing is there once");
  const pages = await dana.locator(".tl-row").evaluateAll((rows) => [...new Set(rows.map((a) => a.getAttribute("href")))]);
  const reads = await Promise.all(pages.map(async (path) => [path, (await as("dana", path)).status]));
  check(reads.length > 3 && reads.every(([, status]) => status === 200), `everything on it opens (${reads.filter(([, status]) => status !== 200).join("; ") || reads.length})`);
  await Promise.all([dana.waitForURL(/note=/), theirs("met").filter({ hasText: "Second check-in" }).click()]);
  check(await dana.getByText("Good to talk today.").isVisible(), "pressing the meeting opens its notes");
  check((await as("lee", PROJECT + "/timeline")).status === 404, "another client can't open it");
  await admin.getByRole("button", { name: "Take it down" }).click();
  await admin.waitForURL(/private/);
  const without = await (await as("dana", PROJECT + "/timeline")).text();
  check(!/Second check-in/.test(without) && /Send the insurance list/.test(without), "a follow-up can be taken back, and what they've done stays");
  await send(admin, admin.getByRole("button", { name: "Post it in their portal and timeline" }));
  check((await admin.getByText(/In their portal and timeline since/).isVisible()) && (await (await as("dana", PROJECT + "/timeline")).text()).split("Read the notes").length === 2, "and posted later, without a second copy");
  await tab("timeline");
  const week = admin.locator(".tl-step", { hasText: "This week" });
  const ours = (kind) => linesIn(admin, kind);
  check(/Waiting on the client\s*\d+ days? late\s*Due [A-Z][a-z]+ \d+/.test(await week.locator(".tl-row").first().innerText()) && /Send your logo/.test(await reading(admin, "late")) && (await admin.locator(".tl-word").count()) > 0, "what's late is at the top of this week, and each week has its update");
  await shot(admin, "11-timeline");
  await unfold(admin);
  check(/Second check-in/.test(await reading(admin, "met")) && /Send the insurance list/.test(await reading(admin, "done")) && /Pick a day for training/.test(await reading(admin, "changed")), "the timeline has each week's meetings, what was finished and what changed");
  check((await week.locator(".tl-row", { hasText: "Send the insurance list" }).count()) === 1, "something a meeting finished is there once");
  await ours("changed").filter({ hasText: "Which days are you open?" }).click();
  check(/Weekdays, and every other Saturday/.test(await side.innerText()) && (await side.getByRole("link", { name: /^Second check-in/ }).isVisible()), "pressing one says what was decided, and in which meeting");
  await admin.keyboard.press("Escape");
  await ours("met").filter({ hasText: "Second check-in" }).click();
  check(/Finished[^]*Send the insurance list[^]*Decided and changed[^]*Which days are you open/.test(await side.innerText()) && (await side.getByRole("link", { name: "Open the meeting" }).isVisible()), "and pressing a meeting says what it came to");
  check(/In the client's timeline too/.test(await side.innerText()), "and that the client can see it");
  await admin.keyboard.press("Escape");
  await admin.getByRole("link", { name: "By phase" }).click();
  await admin.waitForURL(/by=phase/);
  check(await admin.getByText("the project needs a plan and a start date").isVisible(), "by phase, it says what's missing when there's no plan");
  await tab("requirements");
  check(!/Which days are you open/.test(await admin.locator("textarea[name=questions]").inputValue()), "an answered question comes off the open ones");
  await tab("tasks");
  const mine = admin.locator("#ours tr", { hasText: "price for the waiting times" });
  check(await mine.locator("button.act[aria-label^='Put back']").isVisible(), "our finished step is crossed off");
  await send(admin, mine.locator("button.act"));
  await admin.goto(BASE + "/admin");
  const next = admin.locator("#next tr", { hasText: "price for the waiting times" });
  await send(admin, next.locator("button.act"));
  check((await next.count()) === 0, "our steps can be finished from the dashboard");

  await admin.goto(BASE + "/admin/tasks");
  await admin.locator("button[popovertarget=add-task]").first().click();
  await admin.locator("#add-task select[name=project]").selectOption("p2");
  await admin.locator("#add-task [name=title]").fill("Call Other Co about hosting");
  await admin.locator("#add-task [name=due_on]").fill(day(-2));
  await send(admin, admin.locator("#add-task button[type=submit]"));
  const call = admin.locator("tr", { hasText: "Call Other Co about hosting" });
  check((await call.getByText("2d late").isVisible()) && (await call.getByText("Our team").isVisible()), "a task can be added to any project from Tasks, and says how late it is");
  await Promise.all([admin.waitForURL(/project=p1/), admin.locator("select[name=project]").first().selectOption("p1")]);
  check((await call.count()) === 0 && (await admin.locator("tr", { hasText: "Pick a day for training" }).count()) === 1, "the list can be narrowed to one project");
  await admin.goto(BASE + "/admin/tasks");
  await call.locator(".row-open").click();
  const opened = admin.locator(".panel:popover-open");
  check((await opened.getByText("2d late").isVisible()) && (await opened.locator("[name=due_on]").inputValue()) === day(-2), "pressing a task opens it beside the list");
  await shot(admin, "11-task-open");
  await opened.locator("[name=title]").fill("Email Other Co about hosting");
  await send(admin, opened.getByRole("button", { name: "Save" }));
  await send(admin, admin.locator("tr", { hasText: "Email Other Co about hosting" }).getByRole("button", { name: "Done:" }));
  check((await admin.locator("tr", { hasText: "Other Co about hosting" }).count()) === 0, "and changed and finished there");
  await shot(admin, "11-tasks");

  await paste("An older call", day(-20), "Ifeanyi Ezurike: Hello.\nDana Reed: Hi. We need a map to each office.\nIfeanyi Ezurike: Okay.\nDana Reed: Thanks.");
  check(await admin.getByText("There's a newer meeting").isVisible(), "an older meeting pasted late says there's a newer one");
  check(!(await admin.locator(".turns").isVisible()), "the transcript stays out of the way");
  await found("ap to each office").locator(".quote").click();
  check((await admin.locator(".turns .is-said").isVisible()) && /We need a map to each office/.test(await admin.locator(".turns .is-said").innerText()), "and pressing a quote opens it where that was said");
  await paste("Third check-in", day(0), "Ifeanyi Ezurike: Hello.\nDana Reed: Hi. We need a map to each office.\nIfeanyi Ezurike: Okay.\nDana Reed: Thanks.");
  check(await admin.getByText("hasn't been added yet").isVisible(), "and a new one says when an earlier one is still waiting");

  await admin.goto(BASE + "/admin/meetings/new");
  await shot(admin, "11-new");
  await admin.locator("[data-open-transcript] input").setInputFiles({ name: "Team_call.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: docx(["Dana Reed   0:03", "We need a map to each office.", "", "Ifeanyi Ezurike   0:09", "Got it."]) });
  await admin.locator("[role=status]", { hasText: "Team_call.docx is in the box above." }).waitFor();
  check((await admin.locator("textarea[name=body]").inputValue()) === "Dana Reed   0:03\nWe need a map to each office.\n\nIfeanyi Ezurike   0:09\nGot it." && (await admin.locator("input[name=title]").inputValue()) === "Team call", "a Word transcript opens in the box");
  await admin.locator("select[name=project]").selectOption("p2");
  await send(admin, admin.getByRole("button", { name: "Just save it" }));
  check(/projects\/p2/.test(admin.url()) && (await flash("Saved.")), "it can be saved for later, from the dashboard, to any project");
  await send(admin, admin.locator(".note", { hasText: "Team call" }).getByRole("button", { name: "Find requirements and next steps" }));
  check(/p2\/meetings\//.test(admin.url()) && (await found("ap to each office").count()) === 1, "and read when there's time");
  const meetingPath = new URL(firstUrl).pathname;
  check((await fetch(BASE + meetingPath, { redirect: "manual" })).status === 303 && (await asAdmin(meetingPath)).status === 200 && (await asAdmin(meetingPath.replace("/p1/", "/p2/"))).status === 404, "meetings need the admin sign-in, and belong to one project");

  /* ---------- 12. Every page ---------- */
  step("Every page, on a phone and in admin");
  const wide = [];
  for (const path of ["/portal", "/portal/projects", "/portal/messages", "/portal/requests", "/portal/billing", "/portal/team", "/portal/account", "/portal/search?q=booking", PROJECT, ...["todo", "updates", "requirements", "requirements/online-booking", "mockups", `mockups/${mockupId}`, "messages", "files", "product"].map((x) => `${PROJECT}/${x}`)]) {
    const r = await sam.goto(BASE + path);
    if (r.status() !== 200 || (await sam.evaluate(() => document.documentElement.scrollWidth > window.innerWidth))) wide.push(path);
  }
  check(!wide.length, `all of the portal fits a phone${wide.length ? `: ${wide}` : ""}`);
  const broken = [];
  for (const path of ["", "?tab=tasks", "?tab=updates", "?tab=requirements", "?tab=mockups", "?tab=files", "?tab=messages", `/mockup/${mockupId}`, `/mockup/${mockupId}?v=1`]) if ((await admin.goto(`${BASE}/admin/projects/p1${path}`)).status() !== 200) broken.push(path);
  check(!broken.length, `every admin tab opens${broken.length ? `: ${broken}` : ""}`);
  check((await fetch(`${BASE}/admin/projects/p1/mockup/${mockupId}`, { redirect: "manual" })).status === 303, "admin pages need the admin sign-in");
  await tab("updates");
  await send(admin, admin.locator(".item", { hasText: "The booking screens are done." }).getByRole("button", { name: "Delete" }));
  await dana.goto(BASE + PROJECT + "/updates");
  check(/No updates yet/.test(await text(dana)), "an update the team deletes is gone for the client too");

  check(!consoleErrors.length, `no browser console errors${consoleErrors.length ? ":\n    " + consoleErrors.join("\n    ") : ""}`);
} catch (err) {
  failures.push(String(err?.stack || err));
  console.error(err);
} finally {
  await browser?.close();
  shutdown();
}

finish(OUT, worker.log);
