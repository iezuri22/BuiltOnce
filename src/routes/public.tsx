import { Hono } from "hono";
import { raw } from "hono/html";
import type { Context } from "hono";
import { PORTFOLIO, PROOF, portfolioBySlug } from "../content/portfolio";
import { PLAYS, PLAY_GROUPS, type Play } from "../content/efficiency";
import type { AppEnv } from "../env";
import { emailTaken, normalizeEmail, sameOrigin, startClientSession } from "../lib/accounts";
import { emailConfigured } from "../lib/email";
import { type SignupDetails, completeSignup, sendSignupConfirmation } from "../lib/signin";
import { isProjectType } from "../lib/requirements";
import type { Content } from "../lib/types";
import { clampText, formatDate, formatMoney, isEmail, nowIso, renderMarkdown } from "../lib/util";
import { ProjectFields, formValues } from "../views/project-form";
import { SectionHead, SiteLayout, WorkCard, WorkMedia, type SiteMeta } from "../views/site";

export const publicRoutes = new Hono<AppEnv>();

function meta(c: Context<AppEnv>, title: string, description: string, extra: Partial<SiteMeta> = {}): SiteMeta {
  return {
    title,
    description,
    path: new URL(c.req.url).pathname,
    siteUrl: c.env.SITE_URL,
    settings: c.get("settings"),
    signedIn: Boolean(c.get("clientUser")),
    ...extra,
  };
}

const SERVICES = [
  {
    key: "process_audit",
    title: "Process reviews",
    when: "You know something's slow but not what to fix first",
    body: "We map how work actually moves through your business, find where the hours go and hand you a ranked list of fixes, each with the time it should save.",
  },
  {
    key: "website",
    title: "Websites",
    when: "Customers can't find you, or don't call when they do",
    body: "Fast, accessible sites that explain what you do and turn visitors into calls, bookings and donations.",
  },
  {
    key: "web_app",
    title: "Business platforms & portals",
    when: "You pay monthly for apps that each do part of the job",
    body: "One system for the way you work: customers, staff, scheduling, projects and money. You own it, so there are no per-seat fees as you grow.",
  },
  {
    key: "mobile_app",
    title: "Mobile apps",
    when: "Your customers or crew live on their phones",
    body: "iPhone and Android apps your customers or staff open every day, from first sketch to App Store.",
  },
  {
    key: "dashboard",
    title: "Dashboards & reporting",
    when: "Leaders keep asking where things stand",
    body: "Your numbers in one place, refreshed on their own, with the right view for leadership, staff and funders.",
  },
  {
    key: "automation",
    title: "Automations",
    when: "People copy and paste between systems all day",
    body: "We connect the tools you already pay for so work moves on its own: forms into records, records into invoices, reminders out on time.",
  },
  {
    key: "ai_tool",
    title: "AI integrations",
    when: "The same drafts, summaries and sorting eat the day",
    body: "AI inside the tools you already use, with a person approving what goes out. Not sure where it fits? Start with a process review.",
  },
  {
    key: "elearning",
    title: "Training & e-learning",
    when: "New staff shadow for weeks to learn the job",
    body: "Training platforms people actually finish: courses, step-by-step lessons, quizzes, progress tracking and certificates, for staff, customers or members.",
  },
];

/** One problem we solve, in a glance: the problem, the kind of thing we'd build, and a way to start. */
function ProblemCard({ play: p, label = false }: { play: Play; label?: boolean }) {
  const H = label ? "h3" : "h4";
  return (
    <li class="problem" id={`problem-${p.key}`}>
      <a class="problem-link" href={`/start?type=${p.service}`}>
        {label && <span class="problem-group">{PLAY_GROUPS.find((g) => g.key === p.group)?.name}</span>}
        <H class="problem-title">{p.problem}</H>
        <span class="problem-fix">{p.after}</span>
        <span class="problem-go" aria-hidden="true">
          →
        </span>
      </a>
    </li>
  );
}

/** The parts of a business named on the opening scene, each with a live reading: [name, reading]. */
const SCENE_NODES = [
  ["CRM", "248 contacts"],
  ["Client portal", "4 signed in"],
  ["Invoicing", "QuickBooks synced"],
  ["Scheduling", "0 open shifts"],
  ["Payroll", "Runs Friday"],
  ["Reports", "Live"],
];

const PROCESS = [
  ["Discovery call", "We talk through what you need, then turn the conversation into a clear requirements brief you can review and correct."],
  ["Plan & timeline", "You get phases, deliverables and dates on a timeline, so you know what happens when."],
  ["Phased quote", "Every phase has a fixed price. You pay as each phase starts, never for work that hasn't begun."],
  ["Build & launch", "Your project team works in weekly cycles: progress updates, preview links you can click, and a launch you don't have to babysit."],
  ["Yours to keep", "You get a finished, tested product, with the code and every login handed over. Want us on call for changes and new features? Add an optional monthly plan."],
];

function ExampleProposal() {
  const rows = [
    ["Discovery", "1 wk", "Done", "paid"],
    ["Design", "2 wks", "In progress", "active"],
    ["Build", "4 wks", "Scheduled", ""],
    ["Launch", "1 wk", "Scheduled", ""],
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
        {rows.map(([name, dur, status, cls]) => (
          <li>
            <span class={`dot ${cls}`} />
            <span class="hp-name">{name}</span>
            <span class="muted">{dur}</span>
            <span class={`hp-status ${cls}`}>{status}</span>
          </li>
        ))}
      </ul>
      <div class="hero-card-foot">
        <span>
          Optional <strong>Care plan</strong> · monthly
        </span>
        <span class="muted">changes · new features · support</span>
      </div>
    </div>
  );
}

function TierCards({ showPrices, tiers }: { showPrices: boolean; tiers: AppEnv["Variables"]["settings"]["maintenance_tiers"] }) {
  return (
    <div class="tiers">
      {tiers.map((t, i) => (
        <div class={`tier ${i === 1 ? "tier-featured" : ""}`}>
          <div class="tier-top">
            <h3 class="tier-name">{t.name}</h3>
            {i === 1 && <span class="tier-tag">Most picked</span>}
          </div>
          {showPrices ? (
            <p class="tier-price">
              {formatMoney(t.monthly_cents)}
              <span class="muted">/mo</span>
            </p>
          ) : (
            <p class="tier-cadence">Monthly, cancel anytime</p>
          )}
          <ul class="checks">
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

/** Home-screen labels are short, like real app names under their icons. */
const SHORT_NAMES: Record<string, string> = {
  "vitaltouch-ops": "VitalTouch Ops",
  "please-follow-up": "Follow-Up",
  "program-dashboards": "Dashboards",
  "status-reporting": "Status Reports",
  "vitaltouch-field": "VT Field",
  "vitaltouch-website": "VitalTouch Web",
  "training-library": "Trainings",
};

const GLYPHS = {
  start: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  services: "M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z",
  call: "M4 6h16v14H4zM4 10h16M9 3v5M15 3v5",
  process: "M5 6h14M5 12h14M5 18h9",
};

function Glyph({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** What opens when an app is tapped: kept in a <template>, so its images only load once it opens. */
function AppPreview({ item: p }: { item: (typeof PORTFOLIO)[number] }) {
  const building = /develop/i.test(p.status);
  let host = "";
  try {
    host = p.live_url ? new URL(p.live_url).hostname.replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  return (
    <template id={`app-${p.slug}`}>
      <div class="sheet-head">
        <img class="sheet-icon" src={p.icon ?? ""} alt="" width="64" height="64" />
        <div>
          <h2 id="sheet-name">{p.name}</h2>
          <p class="sheet-meta">
            {p.category} · {p.year}
            <span class={`sheet-status${building ? " is-building" : ""}`}>{p.status}</span>
          </p>
        </div>
      </div>
      {p.shots?.length ? <WorkMedia item={p} eager /> : null}
      <p class="sheet-pain">
        <span>Problem</span> {p.pain}
      </p>
      <p class="sheet-tagline">{p.tagline}</p>
      <ul class="sheet-points">
        {p.features.slice(0, 3).map((f) => (
          <li>{f}</li>
        ))}
      </ul>
      <div class="sheet-actions">
        <a class="btn" href={`/work/${p.slug}`}>
          Read the case study
        </a>
        {host && (
          <a class="btn btn-ghost" href={p.live_url ?? ""} target="_blank" rel="noopener">
            Visit {host} ↗
          </a>
        )}
      </div>
    </template>
  );
}

/*
 * The home screen's clock, and apps that open: a tapped icon grows into a card
 * (and shrinks back on close). Without JavaScript, or with a modifier key, the
 * icon is a plain link to the case study.
 */
const HOME_SCREEN_JS = `(function(){
var el=document.querySelector("[data-clock]");
if(el){var t=function(){el.textContent=new Date().toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}).replace(/\\s?[AP]M$/i,"");};t();setInterval(t,30000);}
var d=document.getElementById("app-sheet");
if(!d||typeof d.showModal!=="function")return;
var body=d.querySelector("[data-sheet-body]"),still=matchMedia("(prefers-reduced-motion: reduce)"),from=null,busy=false;
function zoom(a){var r=a.getBoundingClientRect(),b=d.getBoundingClientRect();return "translate("+(r.left+r.width/2-b.left-b.width/2)+"px,"+(r.top+r.height/2-b.top-b.height/2)+"px) scale("+(r.width/b.width)+")";}
document.querySelectorAll(".hs-app[data-app]").forEach(function(a){
a.addEventListener("click",function(e){
if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;
var tpl=document.getElementById("app-"+a.getAttribute("data-app"));if(!tpl)return;
e.preventDefault();from=a;
body.replaceChildren(tpl.content.cloneNode(true));
d.showModal();d.scrollTop=0;
if(!still.matches&&d.animate)d.animate([{transform:zoom(a.querySelector("img")),opacity:0},{transform:"none",opacity:1}],{duration:360,easing:"cubic-bezier(.2,.9,.25,1)"});
});
});
function shut(){
if(!d.open||busy)return;
if(still.matches||!from||!d.animate){d.close();return;}
busy=true;
var an=d.animate([{transform:"none",opacity:1},{transform:zoom(from.querySelector("img")),opacity:0}],{duration:220,easing:"cubic-bezier(.4,0,.9,.5)",fill:"forwards"});
an.onfinish=function(){d.close();an.cancel();busy=false;};
}
d.addEventListener("cancel",function(e){e.preventDefault();shut();});
d.addEventListener("click",function(e){if(e.target===d||e.target.closest("[data-close]"))shut();});
d.addEventListener("close",function(){if(from)from.focus();});
})();`;

/** Every project as an app icon on one screen, with a dock for getting in touch. */
function HomeScreen({ items, email, bookingUrl }: { items: typeof PORTFOLIO; email: string; bookingUrl: string }) {
  const apps = items.filter((p) => p.icon);
  return (
    <div class="home-screen">
      <div class="hs-status" aria-hidden="true">
        <span class="hs-time" data-clock></span>
        <span>Built Once</span>
      </div>
      <ul class="hs-grid" aria-label="Apps and tools we've built">
        {apps.map((p) => (
          <li>
            <a class="hs-app" href={`/work/${p.slug}`} data-tip={p.tagline} data-app={p.slug}>
              <img src={p.icon ?? ""} alt="" width="64" height="64" loading="lazy" decoding="async" />
              <span class="hs-name">{SHORT_NAMES[p.slug] ?? p.name}</span>
              <span class="sr-only">: {p.tagline}</span>
            </a>
          </li>
        ))}
      </ul>
      <nav class="hs-dock" aria-label="Get in touch">
        <a href="/start">
          <span class="hs-glyph">
            <Glyph d={GLYPHS.start} />
          </span>
          <span>Start</span>
        </a>
        <a href={`mailto:${email}`}>
          <span class="hs-glyph">
            <Glyph d={GLYPHS.mail} />
          </span>
          <span>Email</span>
        </a>
        <a href="/services">
          <span class="hs-glyph">
            <Glyph d={GLYPHS.services} />
          </span>
          <span>Services</span>
        </a>
        {bookingUrl ? (
          <a href={bookingUrl}>
            <span class="hs-glyph">
              <Glyph d={GLYPHS.call} />
            </span>
            <span>Book a call</span>
          </a>
        ) : (
          <a href="/process">
            <span class="hs-glyph">
              <Glyph d={GLYPHS.process} />
            </span>
            <span>Process</span>
          </a>
        )}
      </nav>
      {apps.map((p) => (
        <AppPreview item={p} />
      ))}
      <dialog class="app-sheet" id="app-sheet" aria-labelledby="sheet-name">
        <button type="button" class="sheet-close" data-close aria-label="Close">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div class="sheet-body" data-sheet-body></div>
      </dialog>
      <script>{raw(HOME_SCREEN_JS)}</script>
    </div>
  );
}


/** Past work under the problems: each one built around one team's way of working. */
/** The kinds of app a team rents today, each from a different vendor (hence the mismatched colours), billed per person every month. */
const RENTED = [
  { name: "CRM", color: "#0f766e", glyph: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0" },
  { name: "Scheduling", color: "#6d28d9", glyph: "M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4" },
  { name: "Forms & e-signatures", color: "#be185d", glyph: "M6 3.5h8.5l3.5 3.5v13.5H6zM9 12h6M9 16h3.5" },
  { name: "Project tracker", color: "#15803d", glyph: "M4 4.5h6.5v15H4zM13.5 4.5H20v9h-6.5z" },
  { name: "Reporting", color: "#1d4ed8", glyph: "M5 20v-6M10.5 20V5M16 20v-9M3 20h18" },
];

function AppGlyph({ glyph }: { glyph: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={glyph} />
    </svg>
  );
}

const OWN_INTRO =
  "Most teams pay every month, per person, for apps that each do part of the job. We build one platform around how you work, and it's yours.";

/** Owning beats renting: one platform built for the client in place of a stack of per-seat subscriptions. On Services. */
function OwnItSection() {
  return (
    <section class="section" id="own">
      <div class="wrap">
        <SectionHead eyebrow="Own your software" title="Stop renting your tools" intro={OWN_INTRO} />
        <OwnCompare />
      </div>
    </section>
  );
}

/** The bill for a stack of rented apps beside the one platform that replaces them. */
function OwnCompare() {
  return (
    <div class="own">
          <div class="own-rent">
            <p class="own-label">Renting</p>
            <div class="own-bill-wrap">
              <div class="own-bill">
                <p class="own-bill-head">Monthly software bill</p>
                <ul class="own-bill-lines">
                  {RENTED.map((app) => (
                    <li>
                      <span class="own-icon" style={`--c:${app.color}`}>
                        <AppGlyph glyph={app.glyph} />
                      </span>
                      <span class="own-name">{app.name}</span>
                      <span class="own-qty">12 seats</span>
                    </li>
                  ))}
                </ul>
                <p class="own-bill-total">
                  <span>Renews</span>
                  <strong>every month</strong>
                </p>
              </div>
            </div>
            <p class="own-foot">
              <span aria-hidden="true">↑</span> Every hire adds a seat to each one
            </p>
          </div>
          <div class="own-built">
            <p class="own-label">Built once</p>
            <h3>One platform, built for your team</h3>
            <div class="own-one">
              <p class="own-one-head">
                <span>Your platform</span>
                <span class="own-fee">yours to keep</span>
              </p>
              <ul class="own-parts">
                {RENTED.map((app) => (
                  <li>
                    <AppGlyph glyph={app.glyph} />
                    {app.name}
                  </li>
                ))}
              </ul>
            </div>
            <ul class="own-points">
              <li>No per-seat fees as your team grows</li>
              <li>Changes whenever you need them</li>
              <li>You keep the code and the data</li>
            </ul>
            <a class="own-link" href="/start?type=web_app">
              Plan yours <span aria-hidden="true">→</span>
            </a>
          </div>
    </div>
  );
}

const PILLARS = [
  ["A dedicated team", "Every project gets its own team, from the first call to launch: strategy, design, build and testing."],
  ["Learns your business", "We start with how work really moves through your team, then fix the slowest parts first."],
  ["Here after launch", "You own everything we build. When you want a change or a new feature, the team that built it is a message away."],
];

const SERVICE_GLYPHS: Record<string, string> = {
  process_audit: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8",
  website: "M3 5h18v14H3zM3 9h18M6.5 7h.01M9 7h.01",
  web_app: "M3 4h18v16H3zM9 4v16M12.5 9h5M12.5 13h5",
  mobile_app: "M7 2.5h10v19H7zM11 18h2",
  dashboard: "M4 20v-9M10 20V5M16 20v-6M2 20h20",
  automation: "M20 11a8 8 0 0 0-14.3-4.9M4 13a8 8 0 0 0 14.3 4.9M5 2.5v4h4M19 21.5v-4h-4",
  ai_tool: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  elearning: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6",
};

/** Past projects of each kind. */
const SERVICE_PROOF: Record<string, string[]> = {
  website: ["vitaltouch-website", "training-library"],
  web_app: ["vitaltouch-ops", "vitaltouch-field"],
  mobile_app: ["please-follow-up", "iby"],
  dashboard: ["program-dashboards", "status-reporting"],
  automation: ["war-room", "ledger"],
  ai_tool: ["please-follow-up", "apply-yourself"],
  elearning: ["training-library", "vitaltouch-ops"],
};

const STEP_GLYPHS = [
  "M5 4h3l1.5 4.5-2 1.3a11 11 0 0 0 6.7 6.7l1.3-2L20 16v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  "M4 6h16v14H4zM4 10h16M9 3v5M15 3v5",
  "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14",
  "M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM10.9 12.1L20 3M16.5 6.5l2.5 2.5M13.8 9.2l2 2",
];

/** Inner pages open on a shorter band of the same blue as the home hero. */
function PageBand({ eyebrow, title, lead, aside }: { eyebrow: string; title: string; lead: string; aside?: any }) {
  return (
    <section class={aside ? "page-band has-aside" : "page-band"}>
      <div class="wrap page-band-grid">
        <div class="page-band-copy">
          <p class="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p class="lead">{lead}</p>
        </div>
        {aside}
      </div>
    </section>
  );
}

function AppStats({ class: cls }: { class: string }) {
  return (
    <ul class={cls}>
      <li>
        <strong>{PORTFOLIO.length}</strong> apps built
      </li>
      <li>
        <strong>{PORTFOLIO.filter((p) => /daily use/i.test(p.status)).length}</strong> in daily use
      </li>
      <li>
        <strong>{PORTFOLIO.filter((p) => /app store/i.test(p.status)).length}</strong> on the App Store
      </li>
    </ul>
  );
}

function ServiceCards() {
  const list = SERVICES.filter((svc) => svc.key !== "process_audit");
  // A card left alone on the last row of both the 3- and 2-column grids spans the row instead.
  const wideLast = list.length % 3 === 1 && list.length % 2 === 1;
  return (
    <ul class="svc-grid">
      {list.map((svc, i) => {
        const proof = (SERVICE_PROOF[svc.key] ?? []).flatMap((slug) => {
          const item = portfolioBySlug(slug);
          return item ? [item] : [];
        });
        return (
          <li class={wideLast && i === list.length - 1 ? "svc svc-wide" : "svc"}>
            <div class="svc-main">
              <span class={`svc-icon svc-${svc.key}`}>
                <Glyph d={SERVICE_GLYPHS[svc.key] ?? GLYPHS.services} />
              </span>
              <h3>{svc.title}</h3>
              <p class="svc-when">{svc.when}</p>
              <p>{svc.body}</p>
            </div>
            <div class="svc-side">
            {proof.length > 0 && (
              <div class="svc-proof">
                <span>Recent work</span>
                {proof.map((item) => (
                  <a href={`/work/${item.slug}`}>
                    {item.icon && <img src={item.icon} alt="" width="22" height="22" loading="lazy" decoding="async" />}
                    {SHORT_NAMES[item.slug] ?? item.name}
                  </a>
                ))}
              </div>
            )}
            <a class="svc-link" href={`/start?type=${svc.key}`}>
              Start a project<span class="sr-only">: {svc.title}</span> <span aria-hidden="true">→</span>
            </a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CtaBand({ email }: { email: string }) {
  return (
    <section class="cta-band" id="talk">
      <div class="wrap cta-inner">
        <h2>What's slowing you down?</h2>
        <p>Tell us in plain words. Notes, a sketch or a task that eats your week is enough. You'll get a brief, a timeline and a quote within two business days.</p>
        <div class="cta-actions">
          <a href="/start" class="btn">
            Start a project →
          </a>
          <a href="/start?type=process_audit" class="btn btn-ghost">
            Book a process review
          </a>
          <a class="cta-mail" href={`mailto:${email}`}>
            {email}
          </a>
        </div>
      </div>
    </section>
  );
}

/** The home page is a slideshow over one live scene: one full-screen slide at a time. [id, tab label] */
const SLIDES = [
  ["intro", "Overview"],
  ["problems", "Problems we solve"],
  ["own", "Own your software"],
  ["proof", "Our work"],
  ["team", "Working with us"],
  ["talk", "Start a project"],
] as const;

type SlideId = (typeof SLIDES)[number][0];

function Slide({ id, class: cls, children }: { id: SlideId; class?: string; children: any }) {
  const i = SLIDES.findIndex(([key]) => key === id);
  return (
    <section
      class={`slide${cls ? ` ${cls}` : ""}`}
      id={id}
      role="group"
      aria-roledescription="slide"
      aria-label={`${i + 1} of ${SLIDES.length}: ${SLIDES[i][1]}`}
    >
      <div class="slide-inner">{children}</div>
    </section>
  );
}

/** The small label over each title, numbered like the pages of a deck. */
function Kicker({ id, children }: { id: SlideId; children?: any }) {
  const i = SLIDES.findIndex(([key]) => key === id);
  return (
    <p class="kicker">
      <span class="kicker-num">{String(i + 1).padStart(2, "0")}</span>
      {children ?? SLIDES[i][1]}
    </p>
  );
}

/** A heading's words, each in a clipped span so they can rise into place one after another. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <>
          {i > 0 && " "}
          <span class="w">
            <span style={`--i:${i}`}>{word}</span>
          </span>
        </>
      ))}
    </>
  );
}

const ARROW_LEFT = "M15 5l-7 7 7 7";
const ARROW_RIGHT = "M9 5l7 7-7 7";

/** The deck's footer: a tab per slide (its line fills while the show plays), a counter, and previous, next and pause. */
function ShowNav() {
  return (
    <nav class="show-nav" aria-label="Slides">
      <div class="wrap show-nav-inner">
        <ol class="show-tabs">
          {SLIDES.map(([id, label], i) => (
            <li>
              <a href={`#${id}`} aria-current={i === 0 ? "true" : undefined}>
                <span class="show-bar">
                  <i />
                </span>
                <span class="show-tab-text">
                  <span class="show-num">{String(i + 1).padStart(2, "0")}</span>
                  <span class="show-label">{label}</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
        <div class="show-ctrls">
          <p class="show-count" aria-hidden="true">
            <b>01</b> / {String(SLIDES.length).padStart(2, "0")}
          </p>
          <button type="button" class="show-btn show-prev" aria-label="Previous slide" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ARROW_LEFT} />
            </svg>
          </button>
          <button type="button" class="show-btn show-next" aria-label="Next slide">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ARROW_RIGHT} />
            </svg>
          </button>
          <button type="button" class="show-btn show-play" aria-label="Pause slideshow">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path class="icon-pause" d="M9 6v12M15 6v12" />
              <path class="icon-play" d="M8 5.5v13l10.5-6.5z" />
            </svg>
          </button>
        </div>
      </div>
    </nav>
  );
}

/** Runs the home slideshow. Without it the slides simply stack as a normal page.
 *  One slide shows at a time. Tabs, the arrow buttons, the arrow keys, Page Up/Down, space, the scroll wheel and a
 *  swipe move between them; a slide taller than the screen scrolls first. The show plays on its own (the current
 *  tab's line fills, then it moves on) until the visitor does anything, and stops on the last slide. The address
 *  follows the slide (/#own opens on it), each change is announced to the scene as a "slidechange" event, figures
 *  marked data-count count up as their slide arrives, and reduced motion turns the autoplay and the movement off. */
const SHOW_JS = `(function(){
var show=document.getElementById("show"),nav=document.querySelector(".show-nav");if(!show||!nav)return;
var root=document.documentElement,slides=[].slice.call(show.querySelectorAll(".slide")),n=slides.length;
var tabs=[].slice.call(nav.querySelectorAll(".show-tabs a")),count=nav.querySelector(".show-count b"),prev=nav.querySelector(".show-prev"),next=nav.querySelector(".show-next"),play=nav.querySelector(".show-play");
var status=document.getElementById("show-status"),header=document.querySelector(".site-header");
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches,cur=-1,playing=false;
root.classList.add("show-on");
try{
function size(){root.style.setProperty("--header-h",(header?header.offsetHeight:0)+"px");root.style.setProperty("--nav-h",nav.offsetHeight+"px");}
size();window.addEventListener("resize",size);
function countUp(s){if(reduce)return;[].forEach.call(s.querySelectorAll("[data-count]"),function(el){var end=+el.getAttribute("data-count"),fin=el.getAttribute("data-text")||el.textContent,suf=fin.replace(/[0-9,.]/g,""),t0=0,run=el.run=(el.run||0)+1;el.textContent="0"+suf;
function step(ts){if(el.run!==run)return;if(!t0)t0=ts;var p=Math.min(1,(ts-t0)/1500),v=1-Math.pow(2,-10*p);el.textContent=p<1?Math.round(end*v).toLocaleString("en-US")+suf:fin;if(p<1)requestAnimationFrame(step);}
setTimeout(function(){requestAnimationFrame(step);},450);});}
function index(id){for(var j=0;j<n;j++)if(slides[j].id===id)return j;return -1;}
function setPlay(on){playing=on;nav.classList.toggle("is-playing",on);play.setAttribute("aria-label",on?"Pause slideshow":"Play slideshow");play.classList.toggle("is-stopped",!on);}
function go(i,user){i=Math.max(0,Math.min(n-1,i));if(i===cur)return;
slides.forEach(function(s,j){var on=j===i;s.classList.toggle("is-active",on);s.classList.toggle("is-before",j<i);
if(on){s.removeAttribute("inert");s.removeAttribute("aria-hidden");}else{s.setAttribute("inert","");s.setAttribute("aria-hidden","true");}});
tabs.forEach(function(a,j){if(j===i)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current");a.classList.toggle("is-past",j<i);});
count.textContent=(i<9?"0":"")+(i+1);prev.disabled=i===0;next.disabled=i===n-1;
slides[i].scrollTop=0;cur=i;show.classList.add("has-active");countUp(slides[i]);
try{show.dispatchEvent(new CustomEvent("slidechange",{detail:slides[i].id}));}catch(e){}
try{history.replaceState(null,"",i?"#"+slides[i].id:location.pathname+location.search);}catch(e){}
if(user){setPlay(false);if(status)status.textContent="Slide "+(i+1)+" of "+n+": "+tabs[i].querySelector(".show-label").textContent;}
if(i===n-1)setPlay(false);}
nav.addEventListener("animationend",function(e){if(e.animationName==="show-fill"&&playing)go(cur+1);});
prev.addEventListener("click",function(){go(cur-1,true);});
next.addEventListener("click",function(){go(cur+1,true);});
play.addEventListener("click",function(){if(playing){setPlay(false);return;}if(cur===n-1)go(0);setPlay(true);});
function hold(on){nav.classList.toggle("is-held",on);}
nav.addEventListener("mouseenter",function(){hold(true);});nav.addEventListener("mouseleave",function(){hold(false);});
document.addEventListener("visibilitychange",function(){hold(document.hidden);});
["pointerdown","wheel","touchstart","keydown"].forEach(function(t){window.addEventListener(t,function(e){var el=e.target;if(playing&&!(el&&el.closest&&el.closest(".show-play")))setPlay(false);},{capture:true,passive:true});});
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;var j=index(a.getAttribute("href").slice(1));if(j<0)return;e.preventDefault();go(j,true);});
window.addEventListener("hashchange",function(){var j=index(location.hash.slice(1));if(j>=0)go(j,true);});
function room(s){return s.scrollHeight-s.clientHeight;}
function nudge(dir,page){var s=slides[cur],r=room(s);if(dir>0?s.scrollTop<r-2:s.scrollTop>2){s.scrollBy({top:dir*(page?s.clientHeight*0.85:90),behavior:reduce?"auto":"smooth"});return;}go(cur+dir,true);}
document.addEventListener("keydown",function(e){if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
var t=e.target,k=e.key;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;if(document.querySelector("dialog[open]"))return;
if(k===" "&&t&&/^(A|BUTTON|SUMMARY)$/.test(t.tagName))return;
if(k==="ArrowRight"){e.preventDefault();go(cur+1,true);}else if(k==="ArrowLeft"){e.preventDefault();go(cur-1,true);}
else if(k==="Home"){e.preventDefault();go(0,true);}else if(k==="End"){e.preventDefault();go(n-1,true);}
else if(k==="ArrowDown"||k==="PageDown"||(k===" "&&!e.shiftKey)){e.preventDefault();nudge(1,k!=="ArrowDown");}
else if(k==="ArrowUp"||k==="PageUp"||(k===" "&&e.shiftKey)){e.preventDefault();nudge(-1,k!=="ArrowUp");}});
var lock=0,inner=0,last=0,acc=0;
window.addEventListener("wheel",function(e){if(e.ctrlKey||document.querySelector("dialog[open]"))return;
var now=Date.now(),s=slides[cur],ax=Math.abs(e.deltaX),ay=Math.abs(e.deltaY),d=ax>ay?e.deltaX:e.deltaY;
if(ay>=ax&&show.contains(e.target)){var r=room(s);if((d>0&&s.scrollTop<r-1)||(d<0&&s.scrollTop>1)){inner=now;return;}}
e.preventDefault();if(now-last>300)acc=0;last=now;
if(now<lock){lock=Math.max(lock,now+220);return;}if(now-inner<450){inner=now;return;}
acc+=d;if(Math.abs(acc)<28)return;go(cur+(acc>0?1:-1),true);acc=0;lock=now+900;},{passive:false});
var tx=0,ty=0,top0=false,bot0=false,touching=false;
show.addEventListener("touchstart",function(e){if(e.touches.length!==1){touching=false;return;}var p=e.touches[0],s=slides[cur];tx=p.clientX;ty=p.clientY;top0=s.scrollTop<=1;bot0=s.scrollTop>=room(s)-1;touching=true;},{passive:true});
show.addEventListener("touchend",function(e){if(!touching)return;touching=false;var p=e.changedTouches[0],dx=p.clientX-tx,dy=p.clientY-ty,ax=Math.abs(dx),ay=Math.abs(dy),s=slides[cur];
if(ax>50&&ax>ay*1.3){go(cur+(dx<0?1:-1),true);return;}
if(ay>70&&ay>ax*1.3){if(dy<0&&bot0&&s.scrollTop>=room(s)-1)go(cur+1,true);else if(dy>0&&top0&&s.scrollTop<=1)go(cur-1,true);}},{passive:true});
var start=index(location.hash.slice(1));go(start<0?0:start);
setPlay(!reduce&&start<0);
}catch(err){root.classList.remove("show-on");}
})();`;

/** The live scene behind the slides: about two thousand points drawn on a canvas, which flow into a new shape for
 *  each slide. A turning sphere of the parts of a business, six clusters that light up with the problem beside them,
 *  five rented apps that merge into one platform, a wave under the work, three orbits round one team, and a spiral
 *  for the close. It tilts with the mouse and the points move out of the pointer's way. The names it shows come from
 *  the canvas's data-field. Reduced motion draws each shape still; a hidden tab stops drawing. */
const FIELD_JS = `(function(){
var cv=document.querySelector(".show-canvas"),show=document.getElementById("show");if(!cv||!show||!cv.getContext)return;
var ctx=cv.getContext("2d");if(!ctx)return;
var data={};try{data=JSON.parse(cv.getAttribute("data-field")||"{}");}catch(e){}
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var W=0,H=0,dpr=1,small=false,wide=true;
var PAL=["rgba(120,150,255,","rgba(200,214,255,","rgba(255,255,255,","rgba(45,212,191,","rgba(167,139,250,","rgba(244,114,182,","rgba(74,222,128,","rgba(96,165,250,","rgba(70,110,255,"];
var NP=PAL.length,BINS=5,R=Math.random,PI=Math.PI,TAU=PI*2,F=3.2;
var N=window.innerWidth<760?900:1900,NL=N<1000?120:220,NODES=[];
var px=new Float32Array(N),py=new Float32Array(N),pz=new Float32Array(N),tx=new Float32Array(N),ty=new Float32Array(N),tz=new Float32Array(N);
var rate=new Float32Array(N),ph=new Float32Array(N),sz=new Float32Array(N),col=new Uint8Array(N),ncol=new Uint8Array(N),cat=new Float64Array(N),grp=new Int8Array(N),lit=new Float32Array(N);
var sx=new Float32Array(N),sy=new Float32Array(N),sa=new Float32Array(N);
var now=performance.now(),state=null,stateAt=0,phase=0;
for(var i=0;i<N;i++){var u=R()*2-1,a=R()*TAU,r=2.4+R()*1.8,q=Math.sqrt(1-u*u);px[i]=q*Math.cos(a)*r;py[i]=u*r;pz[i]=q*Math.sin(a)*r;
rate[i]=1.1+R()*2.6;ph[i]=R()*TAU;sz[i]=R()<0.08?2.4:(R()<0.5?1.6:1.15);col[i]=ncol[i]=R()<0.7?0:1;grp[i]=-1;}
while(NODES.length<NL){var pick=(R()*N)|0;if(NODES.indexOf(pick)<0)NODES.push(pick);}
function gauss(){return (R()+R()+R()-1.5)/1.5;}
function clamp(v){return v<0?0:v>1?1:v;}
function sphere(k,n){var y=1-(k+0.5)/n*2,rr=Math.sqrt(1-y*y),th=k*2.399963;return [Math.cos(th)*rr,y,Math.sin(th)*rr];}
function set(i,x,y,z,c,g){tx[i]=x;ty[i]=y;tz[i]=z;ncol[i]=c;cat[i]=now+180+R()*900;grp[i]=g;}
function stagger(){for(var i=0;i<N;i++){cat[i]=now+180+R()*900;grp[i]=-1;}}
function ring(k,n,rad){var a=k/n*TAU-PI/2;return [Math.cos(a)*rad,Math.sin(a)*rad];}
var groups=(data.groups||[]).length||6,apps=data.apps||[],napps=apps.length||5;
/* Each scene: where it sits (cx and cy as a share of the screen, s as a share of its shorter side), how it turns
   (spin, tilt), whether its brightest points are joined up, and build(), which gives every point a place and a colour. */
var S={
intro:{cx:0.74,cy:0.5,s:0.3,spin:0.14,tilt:0.3,links:1,build:function(){for(var i=0;i<N;i++){var p=sphere(i,N),j=1+gauss()*0.012;set(i,p[0]*j,p[1]*j,p[2]*j,R()<0.82?0:(R()<0.5?1:8),-1);}}},
problems:{cx:0.77,cy:0.5,s:0.28,spin:0,tilt:0,links:1,build:function(){for(var i=0;i<N;i++){if(i%9===4){set(i,gauss()*1.5,gauss()*1.2,gauss()*0.6,1,-1);continue;}
var k=i%groups,c=ring(k,groups,0.8),rr=0.19*Math.cbrt(R()),u=R()*2-1,b=R()*TAU,q=Math.sqrt(1-u*u);set(i,c[0]+q*Math.cos(b)*rr,c[1]+u*rr,q*Math.sin(b)*rr,R()<0.75?0:1,k);}}},
own:{cx:0.74,cy:0.5,s:0.3,spin:0,tilt:0,links:0,build:function(){for(var i=0;i<N;i++){if(i%4===3){set(i,gauss()*1.5,gauss()*1.3,gauss()*0.5,1,-1);continue;}
var k=i%napps,c=ring(k,napps,0.76),rr=0.16*Math.sqrt(R()),b=R()*TAU;set(i,c[0]+Math.cos(b)*rr,c[1]+Math.sin(b)*rr,gauss()*0.05,3+(k%5),k);}}},
platform:{cx:0.74,cy:0.5,s:0.3,spin:0.22,tilt:1.05,links:1,build:function(){for(var i=0;i<N;i++){if(i%7===3){var p=sphere(i,N);set(i,p[0]*0.2,p[1]*0.2,p[2]*0.2,2,-1);continue;}
var a=R()*TAU,b=R()*TAU,rr=0.66+0.16*Math.cos(b);set(i,Math.cos(a)*rr,Math.sin(b)*0.16,Math.sin(a)*rr,R()<0.7?0:(R()<0.6?1:8),-1);}}},
proof:{cx:0.5,cy:0.86,s:0.5,spin:0,tilt:0.42,links:0,build:stagger},
team:{cx:0.74,cy:0.5,s:0.29,spin:0.05,tilt:0.15,links:0,build:stagger},
talk:{cx:0.78,cy:0.52,s:0.42,spin:0.1,tilt:1.08,links:0,build:function(){for(var i=0;i<N;i++){if(i%6===0){set(i,gauss()*0.12,gauss()*0.05,gauss()*0.12,2,-1);continue;}
var arm=i%3,d=Math.pow(R(),0.75),a=arm/3*TAU+d*4.2+gauss()*0.28*(1-d*0.5),rr=0.08+d*0.95;set(i,Math.cos(a)*rr,gauss()*0.035,Math.sin(a)*rr,d<0.35?1:(R()<0.75?0:8),-1);}}}};
function scene(){return S[state==="own"&&phase===1?"platform":state]||S.intro;}
var view={cx:0.74,cy:0.5,s:0.3,tilt:0.3,spin:0.14,links:0},ry=0,mx=0,my=0,smx=0,smy=0,ptrX=-9999,ptrY=-9999,focus=-1,auto=-1,autoAt=0,last=0,raf=0,running=false;
/* Links: a few hundred of the points are each joined to their two nearest neighbours in the shape they settle into. */
var pairs=[];
function link(){pairs=[];for(var a=0;a<NL;a++){var b1=1e9,b2=1e9,j1=-1,j2=-1,ia=NODES[a];for(var b=0;b<NL;b++){if(b===a)continue;var ib=NODES[b],dx=tx[ia]-tx[ib],dy=ty[ia]-ty[ib],dz=tz[ia]-tz[ib],d=dx*dx+dy*dy+dz*dz;
if(d<b1){b2=b1;j2=j1;b1=d;j1=b;}else if(d<b2){b2=d;j2=b;}}
if(j1>a&&b1<0.09)pairs.push(ia,NODES[j1]);if(j2>a&&b2<0.09)pairs.push(ia,NODES[j2]);}}
var labels=document.createElement("div");labels.className="field-labels";labels.setAttribute("aria-hidden","true");show.insertBefore(labels,cv.nextSibling);
var tags=[];
function clearTags(){tags.forEach(function(t){var el=t.el;el.style.opacity="0";setTimeout(function(){if(el.parentNode)el.parentNode.removeChild(el);},450);});tags=[];}
/* Names on the scene. Each is tied to a point in it and drawn where that point lands: pinned with a short line beside
   a moving point, or as a caption under a cluster (off, in shares of the scene's radius). */
function makeTags(){clearTags();if(!wide)return;var list=[];
if(state==="intro")(data.nodes||[]).forEach(function(n,k){var y=[0.55,-0.3,0.12,-0.62,0.38,-0.08][k%6],q=Math.sqrt(1-y*y),a=k*TAU/6+0.5;list.push({x:Math.cos(a)*q,y:-y,z:Math.sin(a)*q,name:n[0],sub:n[1]});});
if(state==="problems")(data.groups||[]).forEach(function(g,k){var c=ring(k,groups,0.8);list.push({x:c[0],y:c[1],z:0,off:0.27,name:g,k:k});});
if(state==="own"&&phase===0)apps.forEach(function(n,k){var c=ring(k,napps,0.76);list.push({x:c[0],y:c[1],z:0,off:0.23,name:n,sub:data.seat});});
if(state==="own"&&phase===1)list.push({x:0,y:0,z:0,off:0.86,name:data.platform,sub:data.platformSub});
if(state==="team")(data.roles||[]).forEach(function(n,k){list.push({orbit:[0,1,2,0][k%4],at:[0.3,2.2,4.3,3.5][k%4],name:n});});
list.forEach(function(t,k){var el=document.createElement("span");el.className="field-tag"+(t.off?" is-cap":"");var b=document.createElement("b");b.textContent=t.name||"";el.appendChild(b);
if(t.sub){var s=document.createElement("small");s.textContent=t.sub;el.appendChild(s);}labels.appendChild(el);t.el=el;t.at0=reduce?0:now+(phase===1?400:1000)+k*110;tags.push(t);});}
var slot={cx:0.5,cy:0.25,s:0.3,dim:0.4};
function fit(){if(!small)return;var m=show.querySelector(".slide.is-active .slide-main"),hd=document.querySelector(".site-header"),top0=hd?hd.offsetHeight:64,top=m?m.getBoundingClientRect().top:0,free=top-top0;
slot=free>=140?{cx:0.5,cy:(top0+top)/2/H,s:Math.min(0.36*W,free*0.42)/Math.min(W,H),dim:1}:{cx:0.5,cy:0.26,s:0.3,dim:0.4};}
function size(){dpr=Math.min(window.devicePixelRatio||1,2);W=show.clientWidth;H=show.clientHeight;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);small=W<760;wide=W>=1080;fit();}
function target(){var st=scene(),c={cx:st.cx,cy:st.cy,s:st.s};
if(state==="proof")c={cx:0.5,cy:small?0.9:0.82,s:0.52*Math.max(W,H)/Math.min(W,H)};
else if(small)c=slot;else if(!wide)c={cx:Math.max(st.cx,0.8),cy:st.cy,s:st.s*0.85};
return {cx:c.cx,cy:c.cy,s:c.s,tilt:st.tilt,spin:st.spin,links:st.links};}
function go(id){if(id===state||!S[id])return;state=id;stateAt=now;phase=0;focus=-1;auto=-1;autoAt=now+1500;mark(-1);S[id].build();if(S[id].links)link();makeTags();fit();if(reduce)paint();}
/* The two scenes that move as well as turn: the wave under the work, and the team's three orbits round one centre. */
function orbit(k,x,y){var tl=1.22,turn=k*PI/3+0.35,y2=y*Math.cos(tl),z2=y*Math.sin(tl),c=Math.cos(turn),s=Math.sin(turn);return [x*c-y2*s,x*s+y2*c,z2];}
function orbitAt(k,a){return orbit(k,Math.cos(a)*0.92,Math.sin(a)*0.92);}
function speed(k){return 0.00032*(k===1?-1:1)*(0.8+k*0.15);}
function live(t){if(state==="proof"){var cols=small?36:64,rows=Math.ceil(N/cols);for(var i=0;i<N;i++){var c=i%cols,r=(i/cols)|0,x=(c/(cols-1)-0.5)*2.4,z=(r/(rows-1)-0.5)*1.3;
tx[i]=x;tz[i]=z;ty[i]=Math.sin(x*3.1+t*0.0009)*0.06+Math.cos(z*5.2+x*1.3+t*0.0012)*0.05;ncol[i]=(c*7+r*3)%23===0?1:0;}return;}
if(state==="team")for(var j=0;j<N;j++){if(j%8===0){var p=sphere(j,N);tx[j]=p[0]*0.13;ty[j]=p[1]*0.13;tz[j]=p[2]*0.13;ncol[j]=2;continue;}
var k=j%3,o=orbit(k,Math.cos(ph[j]+t*speed(k))*(0.92+Math.sin(j*12.99)*0.016),Math.sin(ph[j]+t*speed(k))*(0.92+Math.sin(j*12.99)*0.016));tx[j]=o[0];ty[j]=o[1];tz[j]=o[2];ncol[j]=k===1?1:0;}}
var spr=document.createElement("canvas");spr.width=spr.height=32;(function(){var g=spr.getContext("2d"),gr=g.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,"rgba(200,215,255,0.9)");gr.addColorStop(0.25,"rgba(120,150,255,0.32)");gr.addColorStop(1,"rgba(80,110,255,0)");g.fillStyle=gr;g.fillRect(0,0,32,32);})();
var bins=[];for(var b0=0;b0<NP*BINS;b0++)bins.push([]);
function draw(dt){var t=now,k=reduce?1:1-Math.exp(-dt*0.0025),tg=target();
view.cx+=(tg.cx-view.cx)*k;view.cy+=(tg.cy-view.cy)*k;view.s+=(tg.s-view.s)*k;view.tilt+=(tg.tilt-view.tilt)*k;view.spin+=(tg.spin-view.spin)*k;
var lk=tg.links&&(reduce||now-stateAt>1300)?1:0;view.links+=(lk-view.links)*(reduce?1:1-Math.exp(-dt*0.004));
if(tg.spin<0.01){var home=Math.round(ry/TAU)*TAU;ry+=(home-ry)*k;}else ry+=view.spin*dt*0.001;
smx+=(mx-smx)*(1-Math.exp(-dt*0.003));smy+=(my-smy)*(1-Math.exp(-dt*0.003));
if(state==="own"&&phase===0&&now-stateAt>4200&&!reduce){phase=1;stateAt=now;S.platform.build();link();makeTags();}
if(state==="problems"&&focus<0&&now>autoAt){auto=(auto+1)%groups;autoAt=now+2400;mark(auto);}
live(t);
var ay=ry+smx*(state==="proof"?0.12:0.35),ax=view.tilt+smy*0.16,cy1=Math.cos(ay),sy1=Math.sin(ay),cx1=Math.cos(ax),sx1=Math.sin(ax);
var Rp=view.s*Math.min(W,H),CX=view.cx*W,CY=view.cy*H,hl=state==="problems"?(focus>=0?focus:auto):-1,dim=small?slot.dim:(wide?1:0.65);
ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
if(ptrX>-999&&!small){var gl=ctx.createRadialGradient(ptrX,ptrY,0,ptrX,ptrY,260);gl.addColorStop(0,"rgba(70,110,255,0.09)");gl.addColorStop(1,"rgba(70,110,255,0)");ctx.fillStyle=gl;ctx.fillRect(ptrX-260,ptrY-260,520,520);}
ctx.globalCompositeOperation="lighter";
for(var b=0;b<bins.length;b++)bins[b].length=0;
var glow=[];
for(var i=0;i<N;i++){var e=reduce?1:1-Math.exp(-dt*0.001*rate[i]);px[i]+=(tx[i]-px[i])*e;py[i]+=(ty[i]-py[i])*e;pz[i]+=(tz[i]-pz[i])*e;if(now>=cat[i])col[i]=ncol[i];
var w=reduce?0:0.006,x=px[i]+Math.sin(t*0.0011+ph[i])*w,y=py[i]+Math.cos(t*0.0013+ph[i]*1.7)*w,z=pz[i];
var x1=x*cy1-z*sy1,z1=x*sy1+z*cy1,y1=y*cx1-z1*sx1,z2=y*sx1+z1*cx1,p=F/(F+z2),X=CX+x1*Rp*p,Y=CY+y1*Rp*p;
var dx=X-ptrX,dy=Y-ptrY,d2=dx*dx+dy*dy;if(d2<12100){var dd=Math.sqrt(d2)||1,f=1-dd/110;f=f*f*34;X+=dx/dd*f;Y+=dy/dd*f;}
var al=0.18+0.82*clamp((1.2-z2)/2.4);
if(hl>=0){lit[i]+=((grp[i]===hl?1:0)-lit[i])*(reduce?1:1-Math.exp(-dt*0.006));al*=0.4+lit[i]*0.95;}else lit[i]=0;
if(state==="proof")al*=clamp(1.15-(z+0.65)/1.3)*1.1;
al*=dim;sx[i]=X;sy[i]=Y;sa[i]=al;
if(al<0.03||X<-20||X>W+20||Y<-20||Y>H+20)continue;
if(sz[i]>2&&al>0.5&&state!=="proof")glow.push(i);
bins[col[i]*BINS+Math.min(BINS-1,(al*BINS)|0)].push(i);}
if(view.links>0.02&&pairs.length){ctx.lineWidth=0.6;ctx.strokeStyle="rgba(130,160,255,"+(0.24*view.links*dim).toFixed(3)+")";ctx.beginPath();
var far=Rp*Rp*0.16;for(var l=0;l<pairs.length;l+=2){var a1=pairs[l],a2=pairs[l+1],lx=sx[a1]-sx[a2],ly=sy[a1]-sy[a2];if(sa[a1]<0.35*dim||sa[a2]<0.35*dim||lx*lx+ly*ly>far)continue;ctx.moveTo(sx[a1],sy[a1]);ctx.lineTo(sx[a2],sy[a2]);}ctx.stroke();}
for(var c=0;c<NP;c++)for(var bb=0;bb<BINS;bb++){var list=bins[c*BINS+bb];if(!list.length)continue;ctx.fillStyle=PAL[c]+((bb+0.6)/BINS).toFixed(2)+")";
for(var m=0;m<list.length;m++){var n=list[m],s2=sz[n]*(small?0.9:1);ctx.fillRect(sx[n]-s2/2,sy[n]-s2/2,s2,s2);}}
for(var g=0;g<glow.length;g++){var gi=glow[g],gs=16*sa[gi];ctx.globalAlpha=clamp(sa[gi]);ctx.drawImage(spr,sx[gi]-gs/2,sy[gi]-gs/2,gs,gs);}
ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
for(var q=0;q<tags.length;q++){var tg2=tags[q],x=tg2.x,y=tg2.y,z=tg2.z;if(tg2.orbit!=null){var o=orbitAt(tg2.orbit,tg2.at+t*speed(tg2.orbit));x=o[0];y=o[1];z=o[2];}
var x1=x*cy1-z*sy1,z1=x*sy1+z*cy1,y1=y*cx1-z1*sx1,z2=y*sx1+z1*cx1,p=F/(F+z2),X=CX+x1*Rp*p,Y=CY+y1*Rp*p,vis=1;
if(tg2.off)Y+=tg2.off*Rp;else vis=clamp((0.05-z2)*3)*clamp((X-(CX-0.75*Rp))/(0.45*Rp));
var on=now>=tg2.at0&&vis>0.04,left=!tg2.off&&X+200>W-24;
tg2.el.classList.toggle("is-left",left);tg2.el.classList.toggle("is-lit",hl>=0&&tg2.k===hl);
tg2.el.style.transform="translate3d("+X.toFixed(1)+"px,"+Y.toFixed(1)+"px,0)";tg2.el.style.opacity=on?(0.3+0.7*vis).toFixed(2):"0";
if(on&&!tg2.off){ctx.strokeStyle="rgba(210,222,255,"+(0.8*vis).toFixed(2)+")";ctx.lineWidth=1;ctx.beginPath();ctx.arc(X,Y,3,0,TAU);ctx.stroke();}}}
function paint(){draw(0);}
function loop(ts){raf=0;if(!running)return;var dt=last?Math.min(64,ts-last):16;last=ts;now=ts;draw(dt);raf=requestAnimationFrame(loop);}
function start(){if(running||reduce||document.hidden)return;running=true;last=0;raf=requestAnimationFrame(loop);}
function stop(){running=false;if(raf)cancelAnimationFrame(raf);raf=0;}
/* The problems: each line and its cluster light up together, in turn, until the visitor points at one. */
var rows=[].slice.call(document.querySelectorAll("#problems .problem"));
function mark(k){rows.forEach(function(r,j){r.classList.toggle("is-lit",j===k);});}
rows.forEach(function(r,j){function on(){focus=j;mark(j);if(reduce)paint();}function off(){focus=-1;auto=j;autoAt=now+2400;}
r.addEventListener("pointerenter",on);r.addEventListener("focusin",on);r.addEventListener("pointerleave",off);r.addEventListener("focusout",off);});
window.addEventListener("pointermove",function(e){if(e.pointerType==="touch")return;mx=e.clientX/W*2-1;my=e.clientY/H*2-1;ptrX=e.clientX;ptrY=e.clientY;},{passive:true});
window.addEventListener("mouseout",function(e){if(!e.relatedTarget){ptrX=ptrY=-9999;mx=my=0;}});
window.addEventListener("resize",function(){size();makeTags();if(reduce)paint();});
document.addEventListener("visibilitychange",function(){if(document.hidden)stop();else start();});
show.addEventListener("slidechange",function(e){go(e.detail);});
size();var first=show.querySelector(".slide.is-active");go(first?first.id:"intro");
if(reduce)paint();else start();
})();`;

/** Slide 1: what we do, over a turning sphere of the parts of a business. */
function CoverSlide() {
  return (
    <Slide id="intro" class="slide-cover">
      <div class="wrap slide-body">
        <div class="slide-main">
          <p class="kicker">Custom software and process consulting</p>
          <h1>
            <Words text="The software your business runs on" />
          </h1>
          <p class="lead">We design and build it around how your team works, and it's yours to keep.</p>
          <div class="hero-actions">
            <a href="/start" class="btn">
              Start a project
            </a>
            <a href="/start?type=process_audit" class="btn btn-ghost">
              Book a process review
            </a>
          </div>
          <p class="cover-note">Built for a home care agency, a public agency, a consulting firm and more.</p>
        </div>
      </div>
    </Slide>
  );
}

/** The six featured problems, one from each of six parts of the business; the scene shows a cluster for each. */
const FEATURED = PLAYS.filter((p) => p.featured);

/** Slide 2: six of the problems we solve. */
function ProblemsSlide() {
  return (
    <Slide id="problems" class="slide-problems">
      <div class="wrap slide-body">
        <div class="slide-main">
          <Kicker id="problems" />
          <h2>
            <Words text="Every part of the business" />
          </h2>
          <ul class="problems problems-lines">
            {FEATURED.map((p) => (
              <ProblemCard play={p} label />
            ))}
          </ul>
          <a class="link-arrow" href="/services#problems">
            All {PLAYS.length} problems we solve <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </Slide>
  );
}

/** Slide 3: owning one platform against renting a stack of per-seat apps, while the scene merges the apps into one. */
function OwnSlide() {
  return (
    <Slide id="own">
      <div class="wrap slide-body">
        <div class="slide-main">
          <Kicker id="own" />
          <h2>
            <Words text="Stop renting your tools" />
          </h2>
          <p class="lead">{OWN_INTRO}</p>
          <div class="own-vs">
            <div>
              <p>Renting</p>
              <ul>
                <li>{RENTED.length} apps, each doing part of the job</li>
                <li>Billed per seat, every month</li>
                <li>Every hire adds a seat to each</li>
              </ul>
            </div>
            <div class="is-ours">
              <p>Built once</p>
              <ul>
                <li>One platform built around your team</li>
                <li>No per-seat fees as you grow</li>
                <li>You keep the code and the data</li>
              </ul>
            </div>
          </div>
          <a class="link-arrow own-link" href="/start?type=web_app">
            Plan yours <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </Slide>
  );
}

/** Slide 4: the work, as figures that count up and a home screen of the apps. */
function ProofSlide({ email, bookingUrl }: { email: string; bookingUrl: string }) {
  const proof = PROOF.filter((p) => portfolioBySlug(p.slug)?.numbers?.includes(p.source));
  return (
    <Slide id="proof">
      <div class="wrap slide-body proof-grid">
        <div class="slide-main">
          <Kicker id="proof" />
          <h2>
            <Words text="Built to fit" />
          </h2>
          <p class="lead">Each one designed around the people who use it. Tap an app to see the problem it solved.</p>
          {proof.length > 0 && (
            <ul class="proof" aria-label="By the numbers">
              {proof.map((p) => (
                <li>
                  <strong data-count={p.value.replace(/[^0-9]/g, "")} data-text={p.value}>
                    {p.value}
                  </strong>
                  <span>{p.label}</span>
                </li>
              ))}
            </ul>
          )}
          <a class="link-arrow" href="/work">
            See all work <span aria-hidden="true">→</span>
          </a>
        </div>
        <HomeScreen items={PORTFOLIO} email={email} bookingUrl={bookingUrl} />
      </div>
    </Slide>
  );
}

/** Slide 5: how an engagement runs, beside three orbits round one centre. */
function TeamSlide() {
  return (
    <Slide id="team">
      <div class="wrap slide-body">
        <div class="slide-main">
          <Kicker id="team" />
          <h2>
            <Words text="A team on every project" />
          </h2>
          <ol class="pillars-list">
            {PILLARS.map(([title, body], i) => (
              <li>
                <span class="pillar-num">{String(i + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
          <a class="link-arrow" href="/process">
            How we work <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </Slide>
  );
}

/** Slide 6: the close, with the site's small print (the page footer is hidden while the show runs). */
function CloseSlide({ email, business, owner }: { email: string; business: string; owner: string }) {
  return (
    <Slide id="talk" class="slide-close">
      <div class="wrap slide-body">
        <div class="slide-main close-head">
          <Kicker id="talk" />
          <h2>
            <Words text="What's slowing you down?" />
          </h2>
          <p class="lead">
            Tell us in plain words. Notes, a sketch or a task that eats your week is enough. You'll get a brief, a timeline and a quote within two
            business days.
          </p>
          <div class="cta-actions">
            <a href="/start" class="btn">
              Start a project →
            </a>
            <a href="/start?type=process_audit" class="btn btn-ghost">
              Book a process review
            </a>
            <a class="cta-mail" href={`mailto:${email}`}>
              {email}
            </a>
          </div>
        </div>
      </div>
      <div class="wrap">
        <p class="close-base">
          <span>
            © {new Date().getUTCFullYear()} {business} · {owner}
          </span>
          <a href="/portal/login">Client portal</a>
        </p>
      </div>
    </Slide>
  );
}

/** What the scene names: the parts of a business, the six problem groups, the rented apps and the team's roles. */
const FIELD_DATA = JSON.stringify({
  nodes: SCENE_NODES,
  groups: FEATURED.map((p) => PLAY_GROUPS.find((g) => g.key === p.group)?.name ?? ""),
  apps: RENTED.map((app) => app.name),
  seat: "12 seats, billed monthly",
  platform: "Your platform",
  platformSub: "One login, one database",
  roles: ["Strategy", "Design", "Build", "Testing"],
});

publicRoutes.get("/", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout meta={meta(c, `${s.business_name} — ${s.owner_name}`, s.tagline)} htmlClass="home-dark">
      <div class="show" id="show" role="region" aria-roledescription="carousel" aria-label={`${s.business_name} in six slides`}>
        <CoverSlide />
        <ProblemsSlide />
        <OwnSlide />
        <ProofSlide email={s.contact_email} bookingUrl={s.booking_url} />
        <TeamSlide />
        <CloseSlide email={s.contact_email} business={s.business_name} owner={s.owner_name} />
        <canvas class="show-canvas" aria-hidden="true" data-field={FIELD_DATA} />
      </div>
      <ShowNav />
      <p class="sr-only" id="show-status" aria-live="polite" />
      <script>{raw(SHOW_JS)}</script>
      <script>{raw(FIELD_JS)}</script>
    </SiteLayout>,
  );
});

/* ---------------- Work ---------------- */

publicRoutes.get("/work", (c) => {
  const categories = [...new Set(PORTFOLIO.map((p) => p.category))];
  const picked = categories.find((cat) => cat === c.req.query("type"));
  const items = picked ? PORTFOLIO.filter((p) => p.category === picked) : PORTFOLIO;
  const groups = picked
    ? [{ title: "", items }]
    : [
        { title: "For teams and businesses", items: items.filter((p) => !p.everyday) },
        { title: "For everyday life", items: items.filter((p) => p.everyday) },
      ].filter((g) => g.items.length > 0);
  return c.html(
    <SiteLayout meta={meta(c, "Work", "Problems we've solved for businesses and teams: the problem, what we built, and the results.")}>
      <PageBand
        eyebrow="Work"
        title="Problems, solved"
        lead="Every project started as something slowing a team, or a person, down. Here's the problem and what we built for it."
        aside={
          <div class="band-apps">
            <div class="band-icons" aria-hidden="true">
              {PORTFOLIO.filter((p) => p.icon)
                .slice(0, 6)
                .map((p) => (
                  <img src={p.icon ?? ""} alt="" width="60" height="60" />
                ))}
            </div>
            <AppStats class="band-stats" />
          </div>
        }
      />
      <section class="section section-first">
        <div class="wrap">
          {categories.length > 1 && (
            <nav class="chips chip-filter work-filter" aria-label="Filter by type">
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
          {groups.map((g) => (
            <div class="work-group">
              {g.title && <h2 class="work-group-title">{g.title}</h2>}
              <div class="work-grid">
                {g.items.map((item) => (
                  <WorkCard item={item} headingLevel={g.title ? 3 : 2} />
                ))}
              </div>
            </div>
          ))}
          {PORTFOLIO.length === 0 && <p class="muted">Case studies are on their way.</p>}
        </div>
      </section>
      <CtaBand email={c.get("settings").contact_email} />
    </SiteLayout>,
  );
});

publicRoutes.get("/work/:slug", (c) => {
  const item = portfolioBySlug(c.req.param("slug"));
  if (!item) return c.notFound();
  const more = PORTFOLIO.filter((p) => p.slug !== item.slug && Boolean(p.everyday) === Boolean(item.everyday)).slice(0, 3);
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
            <p class="case-name">
              {item.icon && <img class="case-icon" src={item.icon} alt="" />}
              {item.name}
            </p>
            <h1 class="case-h1">{item.outcome}</h1>
            <p class="lead muted">{item.tagline}</p>
          </div>
        </section>
        <section class="wrap case-art">
          <WorkMedia item={item} eager />
        </section>
        {item.numbers && item.numbers.length > 0 && (
          <section class="wrap">
            <ul class="stats">
              {item.numbers.map((n) => {
                const m = n.match(/^([~$]?[\d,.]+\+?)[\s-]+(.+)$/);
                return m ? (
                  <li class="stat">
                    <strong>{m[1]}</strong>
                    <span>{m[2]}</span>
                  </li>
                ) : (
                  <li class="stat stat-text">
                    <span>{n}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <section class="section section-tight">
          <div class="wrap case-grid">
            <div class="case-main">
              <h2>The problem</h2>
              <p>{item.problem}</p>
              <h2>What we built</h2>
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
                Have a problem like this?
              </a>
            </aside>
          </div>
        </section>
      </article>
      {more.length > 0 && (
        <section class="section section-tint">
          <div class="wrap">
            <SectionHead eyebrow="More work" title="Other projects" />
            <div class="work-grid work-grid-3">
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

/* ---------------- Process ---------------- */

publicRoutes.get("/process", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout meta={meta(c, "Process", "How a project runs: a discovery call, a written brief, a plan with dates, a quote by phase, then build, launch and upkeep.")}>
      <PageBand
        eyebrow="Process"
        title="How it works"
        lead="From first call to launch, you always know what's next."
        aside={
          <ul class="band-facts">
            <li>
              <strong>Your team</strong> dedicated to your project, start to finish
            </li>
            <li>
              <strong>2 days</strong> to your brief, plan and quote
            </li>
            <li>
              <strong>By phase</strong> fixed prices, paid as each one starts
            </li>
          </ul>
        }
      />
      <section class="section section-first">
        <div class="wrap plan-grid">
          <ol class="process">
            {PROCESS.map(([title, body], i) => (
              <li>
                <span class="step-icon" aria-hidden="true">
                  <Glyph d={STEP_GLYPHS[i] ?? GLYPHS.process} />
                </span>
                <div>
                  <span class="step">Step {i + 1}</span>
                  <h2 class="h3">{title}</h2>
                  <p class="muted">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div class="plan-visual">
            <ExampleProposal />
            <p class="plan-note">An example proposal: phases, dates and where things stand.</p>
          </div>
        </div>
      </section>
      <CtaBand email={s.contact_email} />
    </SiteLayout>,
  );
});

/* ---------------- Services ---------------- */

publicRoutes.get("/services", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout
      meta={meta(c, "Services", "The problems we solve for small teams, and the websites, apps, dashboards, automations and training platforms we build to fix them.")}
    >
      <PageBand
        eyebrow="Services"
        title="What we fix"
        lead="Start with the problem. We'll pick the right build for it, and every project gets a dedicated team, a written brief, a timeline and a fixed price per phase."
        aside={
          <div class="band-card">
            <span class="svc-icon svc-process_audit">
              <Glyph d={SERVICE_GLYPHS.process_audit ?? GLYPHS.services} />
            </span>
            <h2 class="h3">Not sure what to fix first?</h2>
            <p>Start with a process review. We map how work moves through your business and hand you a ranked list of fixes, each with the time it should save.</p>
            <a class="btn" href="/start?type=process_audit">
              Book a process review
            </a>
          </div>
        }
      />
      <section class="section section-first" id="problems">
        <div class="wrap">
          <SectionHead
            eyebrow="Problems we solve"
            title="Every part of the business"
            intro="Pick the one that sounds like your week. We build each around how your team works."
          />
          <nav class="chips group-jump" aria-label="Jump to a part of the business">
            {PLAY_GROUPS.map((g) => (
              <a class="chip chip-quiet" href={`#group-${g.key}`}>
                {g.name}
              </a>
            ))}
          </nav>
          {PLAY_GROUPS.map((g) => (
            <div class="problem-set" id={`group-${g.key}`}>
              <div class="problem-set-head">
                <h3>{g.name}</h3>
                <p>{g.intro}</p>
              </div>
              <ul class="problems problems-compact">
                {PLAYS.filter((p) => p.group === g.key).map((p) => (
                  <ProblemCard play={p} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <section class="section section-tint">
        <div class="wrap">
          <SectionHead eyebrow="What we build" title="The right tool for the job" intro="Most fixes are one of these, or a few working together." />
          <ServiceCards />
        </div>
      </section>
      <OwnItSection />
      <section class="section section-tint">
        <div class="wrap two-col">
          <div>
            <p class="eyebrow">Pricing</p>
            <h2>Priced by phase</h2>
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
            <li>You own it outright, with no per-seat fees</li>
            <li>Card or bank payment, online</li>
          </ul>
        </div>
      </section>
      <section class="section">
        <div class="wrap">
          <SectionHead
            eyebrow="After launch"
            title="Care plans"
            intro="Everything we build is tested, documented and yours. If you'd like us on call for changes and new features, pick a monthly plan. Cancel anytime."
          />
          <TierCards showPrices={s.show_prices} tiers={s.maintenance_tiers} />
        </div>
      </section>
      <CtaBand email={s.contact_email} />
    </SiteLayout>,
  );
});

/* ---------------- Start a project: create a portal account and send the brief ---------------- */

function StartForm({ values, error, type, verify }: { values: Record<string, string>; error?: any; type?: string; verify: boolean }) {
  const v = (k: string) => values[k] ?? "";
  return (
    <form method="post" action="/start" class="intake" novalidate>
      {error && (
        <p class="alert alert-error" role="alert">
          {error}
        </p>
      )}
      <div class="intake-part" role="group" aria-labelledby="part-account">
        <p class="intake-legend" id="part-account">
          <span class="intake-num">1</span> Your portal account
        </p>
        <div class="field-row">
          <label>
            Your name
            <input name="name" required autocomplete="name" value={v("name")} />
          </label>
          <label>
            Work email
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
      </div>
      <div class="intake-part" role="group" aria-labelledby="part-project">
        <p class="intake-legend" id="part-project">
          <span class="intake-num">2</span> The project
        </p>
        <ProjectFields values={values} type={type} withSource />
      </div>
      <label class="hp" aria-hidden="true">
        Leave this empty
        <input name="company_url" tabindex={-1} autocomplete="off" />
      </label>
      <button class="btn btn-block" type="submit">
        {verify ? "Continue" : "Create account and send"}
      </button>
      <p class="muted small">
        {verify ? "No password. We'll email you a code to confirm it's you. " : "No password needed. "}
        Already a client? <a href="/portal/login">Sign in</a>.
      </p>
    </form>
  );
}

publicRoutes.get("/start", (c) => {
  const s = c.get("settings");
  const type = c.req.query("type");
  const picked = isProjectType(type) ? type : undefined;
  if (c.get("clientUser")) return c.redirect(`/portal/projects/new${picked ? `?type=${picked}` : ""}`, 303);
  return c.html(
    <SiteLayout meta={meta(c, "Start a project", "Create your Built Once client portal account and tell us about your project.")}>
      <section class="page-head">
        <div class="wrap start-grid">
          <div>
            <p class="eyebrow">Start a project</p>
            <h1>Start a project</h1>
            <p class="lead muted">No spec needed. Describe the problem in your own words and we'll turn it into a plan.</p>
            <ol class="mini-steps">
              <li>
                <strong>Create your portal account</strong> and tell us about the project. About three minutes.
              </li>
              <li>
                <strong>We talk for 30 minutes</strong> to fill in the gaps.
              </li>
              <li>
                <strong>Your proposal lands in the portal</strong>: requirements, a timeline and a fixed price per phase.
              </li>
              <li>
                <strong>Bring your team.</strong> Invite colleagues, follow progress, pay invoices and send requests in one place.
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
          <StartForm values={{}} type={picked} verify={emailConfigured(c.env)} />
        </div>
      </section>
    </SiteLayout>,
  );
});

publicRoutes.post("/start", async (c) => {
  if (!sameOrigin(c)) return c.text("Cross-site request blocked.", 403);
  if (c.get("clientUser")) return c.redirect("/portal/projects/new", 303);
  const values = formValues(await c.req.parseBody());

  // Honeypot: bots fill every field. Pretend it worked.
  if (values.company_url) return c.redirect("/start/thanks", 303);
  delete values.company_url;

  const db = c.env.DB;
  const s = c.get("settings");
  const verify = emailConfigured(c.env);
  const email = normalizeEmail(values.email ?? "");
  const loginLink = `/portal/login?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/portal/projects/new")}`;
  let error: any;
  if (!values.name) error = "Please add your name.";
  else if (!email || !isEmail(email)) error = "Please add a valid email.";
  else if (!values.details || values.details.length < 10) error = "Please tell us a little about the project.";
  else if (!verify && (await emailTaken(db, email)))
    error = (
      <>
        There's already a portal account for {email}. <a href={loginLink}>Sign in</a> to start a new project.
      </>
    );

  const details = { ...values, email } as SignupDetails;
  if (!error && verify) {
    // Nothing is created until they confirm the email: then the account and project are made (lib/signin.ts).
    const sent = await sendSignupConfirmation(c, details);
    if (sent === "sent") return c.redirect(`/portal/check?for=signup&email=${encodeURIComponent(email)}`, 303);
    if (sent === "limited") error = "We've sent several emails to that address in the last hour. Use the newest one, or try again later.";
    else if (await emailTaken(db, email))
      error = (
        <>
          We couldn't send the confirmation email just now. Try again in a minute, or write to <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>.
        </>
      );
    // Otherwise email failed for a new address: don't lose the lead, make the account now (below).
  }

  if (error) {
    return c.html(
      <SiteLayout meta={meta(c, "Start a project", "Tell Built Once about your project.", { noindex: true })}>
        <section class="page-head">
          <div class="wrap narrow">
            <h1>Start a project</h1>
            <StartForm values={values} error={error} verify={verify} />
          </div>
        </section>
      </SiteLayout>,
      422,
    );
  }

  // Email isn't set up (or failed): make the account now and sign this browser in.
  const { userId, projectId } = await completeSignup(c, details, { verified: false });
  await startClientSession(c, userId);
  return c.redirect(`/portal/projects/${projectId}?ok=welcome`, 303);
});

publicRoutes.get("/start/thanks", (c) => {
  return c.html(
    <SiteLayout meta={meta(c, "Thanks", "Your project details were sent.", { noindex: true })}>
      <section class="page-head">
        <div class="wrap narrow center">
          <p class="eyebrow">Received</p>
          <h1>Got it, thanks</h1>
          <p class="lead muted">
            We'll read it closely and reply within two business days with a few questions and times to talk. In the meantime, have a look at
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
      <PageBand
        eyebrow="Insights"
        title="Case studies & notes"
        lead="How projects came together, and what we've learned building software for small teams."
      />
      <section class="section section-first">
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
    "/process",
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
