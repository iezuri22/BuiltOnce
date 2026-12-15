import { Hono } from "hono";
import type { Context } from "hono";
import { PORTFOLIO, portfolioBySlug } from "../content/portfolio";
import type { AppEnv } from "../env";
import { notifyOwner } from "../lib/email";
import { PROJECT_TYPES, extractRequirementsHeuristic, isProjectType } from "../lib/requirements";
import { createProject, findOrCreateClient, logActivity } from "../lib/services";
import type { Content } from "../lib/types";
import { clampText, formatDate, formatMoney, isEmail, nowIso, renderMarkdown } from "../lib/util";
import { SectionHead, SiteLayout, WorkCard, WorkMedia, type SiteMeta } from "../views/site";

export const publicRoutes = new Hono<AppEnv>();

function meta(c: Context<AppEnv>, title: string, description: string, extra: Partial<SiteMeta> = {}): SiteMeta {
  return {
    title,
    description,
    path: new URL(c.req.url).pathname,
    siteUrl: c.env.SITE_URL,
    settings: c.get("settings"),
    ...extra,
  };
}

const SERVICES = [
  {
    key: "website",
    title: "Websites",
    body: "Fast, accessible sites that explain what you do and turn visitors into calls, bookings and donations.",
    icon: "M4 6h16v12H4z M4 9h16",
  },
  {
    key: "web_app",
    title: "Web apps & portals",
    body: "Client portals, intake and scheduling, internal tools: logins, roles, payments and the workflows behind them.",
    icon: "M4 5h16v14H4z M9 5v14 M12 9h5 M12 13h5",
  },
  {
    key: "mobile_app",
    title: "Mobile apps",
    body: "iPhone and Android apps your customers or staff open every day, from first sketch to App Store.",
    icon: "M8 3h8v18H8z M11 18h2",
  },
  {
    key: "dashboard",
    title: "Dashboards & reporting",
    body: "Your numbers in one place, refreshed on their own, with the right view for leadership, staff and funders.",
    icon: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  },
  {
    key: "automation",
    title: "Automations",
    body: "Stop copy-pasting between systems. Connect the tools you already pay for so work moves on its own.",
    icon: "M5 7h6v4H5z M13 13h6v4h-6z M11 9h4v4",
  },
  {
    key: "ai_tool",
    title: "AI tools",
    body: "Practical AI that summarizes notes, drafts documents and answers questions from your data, with a human review step.",
    icon: "M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z",
  },
];

const PROCESS = [
  ["Discovery call", "We talk through what you need. I turn the conversation into a clear requirements brief you can review and correct."],
  ["Plan & timeline", "You get phases, deliverables and dates on a timeline, so you know what happens when."],
  ["Phased quote", "Every phase has a fixed price. You pay as each phase starts, never for work that hasn't begun."],
  ["Build & launch", "Weekly progress, preview links you can click, and a launch you don't have to babysit."],
  ["Keep it running", "An optional monthly plan keeps it secure, updated and getting better."],
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" class="icon" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <path d={d} />
    </svg>
  );
}

function ExampleProposal() {
  const rows = [
    ["Discovery", "1 wk", "$1,000", "Paid", "paid"],
    ["Design", "2 wks", "$2,400", "In progress", "active"],
    ["Build", "4 wks", "$8,000", "Scheduled", ""],
    ["Launch", "1 wk", "$1,600", "Scheduled", ""],
  ];
  return (
    <div class="hero-card" aria-label="Example of a phased proposal">
      <div class="hero-card-head">
        <span class="eyebrow">Example proposal</span>
        <span class="chip chip-ok">Accepted</span>
      </div>
      <p class="hero-card-title">Client portal &amp; online booking</p>
      <div class="hero-timeline" aria-hidden="true">
        <span style="width:12%" class="done" />
        <span style="width:25%" class="active" />
        <span style="width:50%" />
        <span style="width:13%" />
      </div>
      <ul class="hero-phases">
        {rows.map(([name, dur, price, status, cls]) => (
          <li>
            <span class={`dot ${cls}`} />
            <span class="hp-name">{name}</span>
            <span class="muted">{dur}</span>
            <span class="hp-price">{price}</span>
            <span class={`hp-status ${cls}`}>{status}</span>
          </li>
        ))}
      </ul>
      <div class="hero-card-foot">
        <span>
          Then <strong>Care plan</strong> · monthly
        </span>
        <span class="muted">updates · monitoring · fixes</span>
      </div>
    </div>
  );
}

function TierCards({ showPrices, tiers }: { showPrices: boolean; tiers: AppEnv["Variables"]["settings"]["maintenance_tiers"] }) {
  return (
    <div class="tiers">
      {tiers.map((t, i) => (
        <div class={`tier ${i === 1 ? "tier-featured" : ""}`}>
          <p class="tier-name">{t.name}</p>
          {showPrices ? (
            <p class="tier-price">
              {formatMoney(t.monthly_cents)}
              <span class="muted">/mo</span>
            </p>
          ) : (
            <p class="tier-price muted">Monthly</p>
          )}
          <ul>
            {t.scope.map((s) => (
              <li>{s}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Home ---------------- */

publicRoutes.get("/", (c) => {
  const s = c.get("settings");
  const featured = PORTFOLIO.filter((p) => p.featured).slice(0, 6);
  const work = featured.length >= 3 ? featured : PORTFOLIO.slice(0, 6);
  return c.html(
    <SiteLayout meta={meta(c, `${s.business_name} — ${s.owner_name}`, s.tagline)}>
      <section class="hero">
        <div class="wrap hero-grid">
          <div>
            <p class="eyebrow">
              <span class="pulse" /> Booking new projects
            </p>
            <h1>
              Software that runs your business, <em>built once, built right.</em>
            </h1>
            <p class="lead">
              I'm {s.owner_name}. I design and build websites, apps, dashboards and automations for small teams. You get a clear plan
              and a fixed price for each phase, and the software keeps working after launch.
            </p>
            <div class="hero-ctas">
              <a href="/start" class="btn">
                Start a project
              </a>
              <a href="/work" class="btn btn-ghost">
                See the work
              </a>
            </div>
          </div>
          <ExampleProposal />
        </div>
      </section>

      {work.length > 0 && (
        <section class="section">
          <div class="wrap">
            <div class="section-row">
              <SectionHead eyebrow="Selected work" title="Things I've built" />
              <a href="/work" class="link-arrow">
                All projects →
              </a>
            </div>
            <div class="work-grid">
              {work.map((item) => (
                <WorkCard item={item} />
              ))}
            </div>
          </div>
        </section>
      )}

      <section class="section section-tint">
        <div class="wrap">
          <SectionHead
            eyebrow="What I build"
            title="One builder for the whole stack"
            intro="Most small teams don't need an agency. They need one person who can understand the business, build the thing, and stick around."
          />
          <div class="service-grid">
            {SERVICES.map((svc) => (
              <a class="service" href={`/start?type=${svc.key}`}>
                <Icon d={svc.icon} />
                <h3>{svc.title}</h3>
                <p class="muted">{svc.body}</p>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section class="section" id="process">
        <div class="wrap">
          <SectionHead eyebrow="How it works" title="From a conversation to software you can rely on" />
          <ol class="process">
            {PROCESS.map(([title, body], i) => (
              <li>
                <span class="step">{String(i + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p class="muted">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section class="section section-tint">
        <div class="wrap">
          <SectionHead
            eyebrow="After launch"
            title="Maintenance plans"
            intro="Software needs care: updates, monitoring, fixes and small improvements. Pick a monthly plan and it's handled."
          />
          <TierCards showPrices={s.show_prices} tiers={s.maintenance_tiers} />
        </div>
      </section>

      <section class="cta-band">
        <div class="wrap cta-inner">
          <h2>
            Have notes, a napkin sketch or <em>just a problem?</em>
          </h2>
          <p>Tell me about it. You'll get a requirements brief, a timeline and a phased quote, usually within two business days.</p>
          <a href="/start" class="btn btn-light">
            Start a project
          </a>
        </div>
      </section>
    </SiteLayout>,
  );
});

/* ---------------- Work ---------------- */

publicRoutes.get("/work", (c) => {
  const categories = [...new Set(PORTFOLIO.map((p) => p.category))];
  const picked = categories.find((cat) => cat === c.req.query("type"));
  const items = picked ? PORTFOLIO.filter((p) => p.category === picked) : PORTFOLIO;
  return c.html(
    <SiteLayout meta={meta(c, "Work", "Websites, apps, dashboards and tools built by Built Once.")}>
      <section class="page-head">
        <div class="wrap">
          <p class="eyebrow">Work</p>
          <h1>Projects</h1>
          <p class="lead muted">
            Apps, dashboards, sites and tools, many of them in daily use. Each one started as a problem someone described in plain
            words.
          </p>
          {categories.length > 1 && (
            <nav class="chips chip-filter" aria-label="Filter by type">
              <a href="/work" class={picked ? "chip chip-quiet" : "chip"} aria-current={picked ? undefined : "page"}>
                All
              </a>
              {categories.map((cat) => (
                <a
                  href={`/work?type=${encodeURIComponent(cat)}`}
                  class={picked === cat ? "chip" : "chip chip-quiet"}
                  aria-current={picked === cat ? "page" : undefined}
                >
                  {cat}
                </a>
              ))}
            </nav>
          )}
        </div>
      </section>
      <section class="section section-tight">
        <div class="wrap work-grid">
          {items.map((item) => (
            <WorkCard item={item} headingLevel={2} />
          ))}
          {PORTFOLIO.length === 0 && <p class="muted">Case studies are on their way.</p>}
        </div>
      </section>
    </SiteLayout>,
  );
});

publicRoutes.get("/work/:slug", (c) => {
  const item = portfolioBySlug(c.req.param("slug"));
  if (!item) return c.notFound();
  const more = PORTFOLIO.filter((p) => p.slug !== item.slug).slice(0, 3);
  const typeGuess = item.category === "Mobile app" ? "mobile_app" : item.category === "Dashboard" ? "dashboard" : item.category === "Website" ? "website" : item.category === "Automation" ? "automation" : item.category === "AI tool" ? "ai_tool" : "web_app";
  return c.html(
    <SiteLayout meta={meta(c, item.name, clampText(`${item.tagline}. ${item.solution}`, 160), { type: "article" })}>
      <article>
        <section class="page-head">
          <div class="wrap">
            <a href="/work" class="link-back">
              ← All work
            </a>
            <p class="chips">
              <span class="chip">{item.category}</span>
              <span class="chip chip-quiet">{item.status}</span>
              <span class="chip chip-quiet">{item.year}</span>
            </p>
            <div class="case-title">
              {item.icon && <img class="case-icon" src={item.icon} alt="" />}
              <h1>{item.name}</h1>
            </div>
            <p class="lead muted">{item.tagline}</p>
          </div>
        </section>
        <section class="wrap case-art">
          <WorkMedia item={item} eager />
        </section>
        {item.numbers && item.numbers.length > 0 && (
          <section class="wrap">
            <ul class="numbers">
              {item.numbers.map((n) => (
                <li>{n}</li>
              ))}
            </ul>
          </section>
        )}
        <section class="section section-tight">
          <div class="wrap case-grid">
            <div class="case-main">
              <h2>The problem</h2>
              <p>{item.problem}</p>
              <h2>What I built</h2>
              <p>{item.solution}</p>
              <h2>Highlights</h2>
              <ul class="checks">
                {item.features.map((f) => (
                  <li>{f}</li>
                ))}
              </ul>
              {item.shots && item.shots.length > 1 && (
                <div class="gallery">
                  {item.shots.slice(1).map((shot) => (
                    <figure>
                      <WorkMedia item={item} shot={shot} />
                      <figcaption class="muted">{shot.alt}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
              {item.note && <p class="case-note muted">{item.note}</p>}
            </div>
            <aside class="case-side">
              <dl>
                <dt>Built for</dt>
                <dd>{item.audience}</dd>
                <dt>Type</dt>
                <dd>{item.category}</dd>
                <dt>Stack</dt>
                <dd>
                  <span class="chips">
                    {item.stack.map((t) => (
                      <span class="chip chip-quiet">{t}</span>
                    ))}
                  </span>
                </dd>
                {item.live_url && (
                  <>
                    <dt>Live</dt>
                    <dd>
                      <a href={item.live_url} rel="noopener">
                        {item.live_url.replace(/^https?:\/\//, "")}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
              <a href={`/start?type=${typeGuess}`} class="btn btn-block">
                Want something like this?
              </a>
            </aside>
          </div>
        </section>
      </article>
      {more.length > 0 && (
        <section class="section section-tint">
          <div class="wrap">
            <SectionHead eyebrow="More work" title="Other projects" />
            <div class="work-grid">
              {more.map((m) => (
                <WorkCard item={m} />
              ))}
            </div>
          </div>
        </section>
      )}
    </SiteLayout>,
  );
});

/* ---------------- Services ---------------- */

publicRoutes.get("/services", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout meta={meta(c, "Services & pricing", "What Built Once builds, how projects are priced by phase, and monthly maintenance plans.")}>
      <section class="page-head">
        <div class="wrap">
          <p class="eyebrow">Services</p>
          <h1>What I can build for you</h1>
          <p class="lead muted">If it runs on a screen and helps your business, I can probably build it. Here's what most projects look like.</p>
        </div>
      </section>
      <section class="section section-tight">
        <div class="wrap service-grid">
          {SERVICES.map((svc) => (
            <a class="service" href={`/start?type=${svc.key}`}>
              <Icon d={svc.icon} />
              <h2 class="h3">{svc.title}</h2>
              <p class="muted">{svc.body}</p>
              <span class="link-arrow">Start this →</span>
            </a>
          ))}
        </div>
      </section>
      <section class="section section-tint">
        <div class="wrap two-col">
          <div>
            <p class="eyebrow">Pricing</p>
            <h2>Fixed price per phase. Pay as you go.</h2>
            <p class="muted">
              Every project is broken into phases (discovery, design, build, launch), each with its own deliverables and a fixed price. You pay
              for a phase when it starts, so you're never paying far ahead of the work, and you can stop at the end of any phase.
            </p>
            {s.show_prices && (
              <p class="muted">
                Most estimates are based on {formatMoney(s.hourly_rate_cents)}/hour of focused work, rounded into clean phase prices. Small sites often land
                in the low thousands; custom apps vary with scope.
              </p>
            )}
          </div>
          <ul class="checks checks-big">
            <li>A written requirements brief before any quote</li>
            <li>A timeline with real dates</li>
            <li>One round of revisions in every phase</li>
            <li>You own the code and content</li>
            <li>Card or bank payment, online</li>
          </ul>
        </div>
      </section>
      <section class="section">
        <div class="wrap">
          <SectionHead eyebrow="Maintenance" title="Keep it running" intro="Optional monthly plans for anything I build (and sometimes things I didn't). Cancel anytime." />
          <TierCards showPrices={s.show_prices} tiers={s.maintenance_tiers} />
        </div>
      </section>
      <section class="cta-band">
        <div class="wrap cta-inner">
          <h2>Ready when you are.</h2>
          <a href="/start" class="btn btn-light">
            Start a project
          </a>
        </div>
      </section>
    </SiteLayout>,
  );
});

/* ---------------- Start a project (intake) ---------------- */

const BUDGETS = ["Under $2,500", "$2,500 – $5,000", "$5,000 – $10,000", "$10,000 – $25,000", "$25,000+", "Not sure yet"];
const TIMELINES = ["As soon as possible", "Within 1–2 months", "Within 3–6 months", "Flexible"];

function StartForm({ values, error, type }: { values: Record<string, string>; error?: string; type?: string }) {
  const v = (k: string) => values[k] ?? "";
  return (
    <form method="post" action="/start" class="intake" novalidate>
      {error && (
        <p class="alert alert-error" role="alert">
          {error}
        </p>
      )}
      <div class="field-row">
        <label>
          Your name
          <input name="name" required autocomplete="name" value={v("name")} />
        </label>
        <label>
          Email
          <input name="email" type="email" required autocomplete="email" value={v("email")} />
        </label>
      </div>
      <div class="field-row">
        <label>
          Company or organization <span class="opt">optional</span>
          <input name="company" autocomplete="organization" value={v("company")} />
        </label>
        <label>
          Phone <span class="opt">optional</span>
          <input name="phone" type="tel" autocomplete="tel" value={v("phone")} />
        </label>
      </div>
      <label>
        What kind of project is it?
        <select name="type">
          {Object.entries(PROJECT_TYPES).map(([key, label]) => (
            <option value={key} selected={(v("type") || type) === key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        What do you want to build?
        <span class="hint">Paste notes, a rough list, links to sites you like. Messy is fine.</span>
        <textarea name="details" rows={7} required>
          {v("details")}
        </textarea>
      </label>
      <label>
        What would success look like? <span class="opt">optional</span>
        <textarea name="goals" rows={3}>
          {v("goals")}
        </textarea>
      </label>
      <div class="field-row">
        <label>
          Budget range
          <select name="budget">
            {BUDGETS.map((b) => (
              <option selected={v("budget") === b}>{b}</option>
            ))}
          </select>
        </label>
        <label>
          Timeline
          <select name="timeline">
            {TIMELINES.map((t) => (
              <option selected={v("timeline") === t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Current website <span class="opt">optional</span>
        <input name="website" type="url" placeholder="https://" value={v("website")} />
      </label>
      <label>
        How did you hear about me? <span class="opt">optional</span>
        <input name="source" value={v("source")} />
      </label>
      <label class="hp" aria-hidden="true">
        Leave this empty
        <input name="company_url" tabindex={-1} autocomplete="off" />
      </label>
      <button class="btn btn-block" type="submit">
        Send project details
      </button>
      <p class="muted small">I reply within two business days. Your details are only used to respond to you.</p>
    </form>
  );
}

publicRoutes.get("/start", (c) => {
  const s = c.get("settings");
  const type = c.req.query("type");
  return c.html(
    <SiteLayout meta={meta(c, "Start a project", "Tell Built Once about your project and get a requirements brief, timeline and phased quote.")}>
      <section class="page-head">
        <div class="wrap start-grid">
          <div>
            <p class="eyebrow">Start a project</p>
            <h1>Tell me what you're trying to do</h1>
            <p class="lead muted">You don't need a spec. Describe the problem in your own words and I'll turn it into a plan.</p>
            <ol class="mini-steps">
              <li>
                <strong>You send this form.</strong> It takes about three minutes.
              </li>
              <li>
                <strong>We talk for 30 minutes</strong> to fill in the gaps.
              </li>
              <li>
                <strong>You get a proposal</strong>: requirements, a timeline and a fixed price per phase.
              </li>
            </ol>
            <p class="muted small">
              Prefer email? <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
              {s.booking_url && (
                <>
                  {" "}
                  · or <a href={s.booking_url}>book a call</a>
                </>
              )}
            </p>
          </div>
          <StartForm values={{}} type={isProjectType(type) ? type : undefined} />
        </div>
      </section>
    </SiteLayout>,
  );
});

publicRoutes.post("/start", async (c) => {
  const form = await c.req.parseBody();
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(form)) if (typeof v === "string") values[k] = v.trim().slice(0, 10000);

  // Honeypot: bots fill every field. Pretend it worked.
  if (values.company_url) return c.redirect("/start/thanks", 303);

  let error: string | undefined;
  if (!values.name) error = "Please add your name.";
  else if (!values.email || !isEmail(values.email)) error = "Please add a valid email so I can reply.";
  else if (!values.details || values.details.length < 10) error = "Please tell me a little about the project.";

  if (error) {
    return c.html(
      <SiteLayout meta={meta(c, "Start a project", "Tell Built Once about your project.", { noindex: true })}>
        <section class="page-head">
          <div class="wrap narrow">
            <h1>Start a project</h1>
            <StartForm values={values} error={error} />
          </div>
        </section>
      </SiteLayout>,
      422,
    );
  }

  const db = c.env.DB;
  const type = isProjectType(values.type) ? values.type : "other";
  const client = await findOrCreateClient(db, {
    name: values.name,
    email: values.email,
    company: values.company,
    phone: values.phone,
    website: values.website,
    source: values.source || "Website form",
  });
  const label = PROJECT_TYPES[type].replace(/ \/.*$/, "");
  const projectName = `${values.company || values.name} — ${label}`;
  const projectId = await createProject(db, {
    clientId: client.id,
    name: projectName,
    type,
    status: "inquiry",
    summary: clampText(values.details.split(/\n/)[0], 280),
    budget: values.budget,
    desiredTimeline: values.timeline,
  });
  const noteBody = [
    values.details,
    values.goals && `\nGoals: ${values.goals}`,
    `\nBudget: ${values.budget || "—"}`,
    `Timeline: ${values.timeline || "—"}`,
    values.website && `Website: ${values.website}`,
  ]
    .filter(Boolean)
    .join("\n");
  const req = extractRequirementsHeuristic(noteBody);
  await db.batch([
    db.prepare("INSERT INTO notes (id, project_id, kind, title, body) VALUES (?, ?, 'intake', 'Website intake form', ?)").bind(crypto.randomUUID(), projectId, noteBody),
    db
      .prepare("UPDATE projects SET requirements_json = ?, requirements_source = 'heuristic', requirements_updated_at = ? WHERE id = ?")
      .bind(JSON.stringify({ ...req, suggested_type: type }), nowIso(), projectId),
  ]);
  await logActivity(db, projectId, "inquiry", `New inquiry from ${values.name}${values.company ? ` (${values.company})` : ""}`);
  c.executionCtx.waitUntil(
    notifyOwner(
      c.env,
      `New inquiry: ${projectName}`,
      `${values.name} <${values.email}>\nBudget: ${values.budget}\nTimeline: ${values.timeline}\n\n${values.details}\n\nOpen: ${c.env.SITE_URL}/admin/projects/${projectId}`,
    ),
  );
  return c.redirect("/start/thanks", 303);
});

publicRoutes.get("/start/thanks", (c) => {
  return c.html(
    <SiteLayout meta={meta(c, "Thanks", "Your project details were sent.", { noindex: true })}>
      <section class="page-head">
        <div class="wrap narrow center">
          <p class="eyebrow">Received</p>
          <h1>Thank you, it's on my desk.</h1>
          <p class="lead muted">
            I'll read it closely and reply within two business days with a few questions and times to talk. In the meantime, have a look at
            some recent work.
          </p>
          <a class="btn" href="/work">
            See the work
          </a>
        </div>
      </section>
    </SiteLayout>,
  );
});

/* ---------------- Insights (published marketing content) ---------------- */

publicRoutes.get("/insights", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM content WHERE status = 'published' AND kind IN ('case_study', 'article') AND slug IS NOT NULL ORDER BY published_at DESC LIMIT 50",
  ).all<Content>();
  const posts = results ?? [];
  return c.html(
    <SiteLayout meta={meta(c, "Insights", "Case studies and practical notes on websites, apps, dashboards and automation for small teams.")}>
      <section class="page-head">
        <div class="wrap">
          <p class="eyebrow">Insights</p>
          <h1>Case studies & notes</h1>
          <p class="lead muted">How projects came together, and what I've learned building software for small teams.</p>
        </div>
      </section>
      <section class="section section-tight">
        <div class="wrap post-list">
          {posts.map((p) => (
            <a class="post" href={`/insights/${p.slug}`}>
              <span class="chip">{p.kind === "case_study" ? "Case study" : "Article"}</span>
              <h2 class="h3">{p.title}</h2>
              <p class="muted">{clampText(p.body.replace(/[#*_\[\]()>-]/g, "").replace(/\s+/g, " "), 180)}</p>
              <span class="muted small">{formatDate(p.published_at, "long")}</span>
            </a>
          ))}
          {posts.length === 0 && (
            <p class="muted">
              Nothing published yet. Meanwhile, <a href="/work">browse the work</a>.
            </p>
          )}
        </div>
      </section>
    </SiteLayout>,
  );
});

publicRoutes.get("/insights/:slug", async (c) => {
  const post = await c.env.DB.prepare("SELECT * FROM content WHERE slug = ? AND status = 'published'").bind(c.req.param("slug")).first<Content>();
  if (!post) return c.notFound();
  return c.html(
    <SiteLayout meta={meta(c, post.title, clampText(post.body.replace(/[#*_\[\]()>]/g, "").replace(/\s+/g, " "), 160), { type: "article" })}>
      <article class="section">
        <div class="wrap narrow prose">
          <a href="/insights" class="link-back">
            ← Insights
          </a>
          <p class="eyebrow">{post.kind === "case_study" ? "Case study" : "Article"} · {formatDate(post.published_at, "long")}</p>
          <h1>{post.title}</h1>
          <div dangerouslySetInnerHTML={{ __html: renderMarkdown(post.body) }} />
          <div class="post-cta">
            <p>Working on something similar?</p>
            <a class="btn" href="/start">
              Start a project
            </a>
          </div>
        </div>
      </article>
    </SiteLayout>,
  );
});

/* ---------------- SEO ---------------- */

publicRoutes.get("/robots.txt", (c) =>
  c.text(`User-agent: *\nDisallow: /admin\nDisallow: /p/\nDisallow: /i/\nDisallow: /m/\nSitemap: ${c.env.SITE_URL}/sitemap.xml\n`),
);

publicRoutes.get("/sitemap.xml", async (c) => {
  const base = c.env.SITE_URL.replace(/\/$/, "");
  const { results } = await c.env.DB.prepare(
    "SELECT slug, updated_at FROM content WHERE status = 'published' AND kind IN ('case_study', 'article') AND slug IS NOT NULL",
  ).all<{ slug: string; updated_at: string }>();
  const urls = [
    "/",
    "/work",
    "/services",
    "/start",
    "/insights",
    ...PORTFOLIO.map((p) => `/work/${p.slug}`),
    ...(results ?? []).map((r) => `/insights/${r.slug}`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${base}${u}</loc></url>`)
    .join("\n")}\n</urlset>\n`;
  return c.body(xml, 200, { "Content-Type": "application/xml; charset=utf-8" });
});
