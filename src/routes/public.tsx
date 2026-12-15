import { Hono } from "hono";
import { raw } from "hono/html";
import type { Context } from "hono";
import { PORTFOLIO, PROOF, portfolioBySlug } from "../content/portfolio";
import { PLAYS } from "../content/efficiency";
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
    key: "process_audit",
    title: "Process reviews",
    body: "We map how work actually moves through your business, find where the hours go and hand you a ranked list of fixes, each with the time it should save.",
  },
  {
    key: "website",
    title: "Websites",
    body: "Fast, accessible sites that explain what you do and turn visitors into calls, bookings and donations.",
  },
  {
    key: "web_app",
    title: "Web apps & portals",
    body: "Client portals, intake and scheduling, internal tools: logins, roles, payments and the workflows behind them.",
  },
  {
    key: "mobile_app",
    title: "Mobile apps",
    body: "iPhone and Android apps your customers or staff open every day, from first sketch to App Store.",
  },
  {
    key: "dashboard",
    title: "Dashboards & reporting",
    body: "Your numbers in one place, refreshed on their own, with the right view for leadership, staff and funders.",
  },
  {
    key: "automation",
    title: "Automations",
    body: "Stop copy-pasting between systems. Connect the tools you already pay for so work moves on its own.",
  },
  {
    key: "ai_tool",
    title: "AI integrations",
    body: "AI inside the tools you already use, for the repetitive work: drafts, summaries, sorting. Not sure where it fits? Start with a process review.",
  },
  {
    key: "elearning",
    title: "Training & e-learning",
    body: "Training platforms people actually finish: courses, step-by-step lessons, quizzes, progress tracking and certificates, for staff, customers or members.",
  },
];

/** The efficiency plays on the home page: before, after, and the project where it's already built. */
function EfficiencySection({ tint = false }: { tint?: boolean }) {
  const plays = PLAYS.filter((p) => p.featured);
  return (
    <section class={tint ? "section section-tint" : "section"} id="efficiency">
      <div class="wrap">
        <SectionHead
          eyebrow="Efficiency"
          title="Less busywork"
          intro="The slow, manual parts of running a business, and what we replace them with. Every fix here is one we've already built."
        />
        <ul class="plays">
          {plays.map((p) => {
            const item = portfolioBySlug(p.proof);
            return (
              <li class="play">
                <div class="play-top">
                  <h3>{p.area}</h3>
                  {p.ai && <span class="play-ai">Uses AI</span>}
                </div>
                <p class="play-before">
                  <span class="sr-only">Before: </span>
                  {p.before}
                </p>
                <p class="play-after">
                  <span class="sr-only">After: </span>
                  {p.after}
                </p>
                {item && (
                  <a class="play-proof" href={`/work/${item.slug}`}>
                    {item.icon && <img src={item.icon} alt="" width="24" height="24" loading="lazy" decoding="async" />}
                    Built in {SHORT_NAMES[item.slug] ?? item.name}
                    <span aria-hidden="true"> →</span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
        <div class="review-offer">
          <div>
            <h3>Process review</h3>
            <p>
              Not sure where the hours go? We map how work moves through your business and hand you a ranked list of fixes, each with the time it should
              save. The report is yours to keep, whoever builds the fixes.
            </p>
          </div>
          <a class="btn" href="/start?type=process_audit">
            Book a process review
          </a>
        </div>
      </div>
    </section>
  );
}

const PROCESS = [
  ["Discovery call", "We talk through what you need, then turn the conversation into a clear requirements brief you can review and correct."],
  ["Plan & timeline", "You get phases, deliverables and dates on a timeline, so you know what happens when."],
  ["Phased quote", "Every phase has a fixed price. You pay as each phase starts, never for work that hasn't begun."],
  ["Build & launch", "Your project team works in weekly cycles: progress updates, preview links you can click, and a launch you don't have to babysit."],
  ["Keep it running", "An optional monthly plan keeps it secure, updated and getting better."],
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

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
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


/* What changed for the client, in their terms: taken from the project's own features. */
const SPOTLIGHT = {
  slug: "vitaltouch-ops",
  points: [
    "Hiring, training, care visits and billing in one system",
    "Forms that fill the record, get signed and file themselves",
    "Reminders and nightly checks before anything lapses",
  ],
  stats: ["148 screens", "16 scheduled jobs", "~866 automated tests"],
};

function ClientSpotlight() {
  const item = portfolioBySlug(SPOTLIGHT.slug);
  if (!item) return null;
  const stats = SPOTLIGHT.stats.filter((n) => item.numbers?.includes(n));
  return (
    <section class="section spotlight" aria-labelledby="spotlight-title">
      <div class="wrap spotlight-grid">
        <div class="spotlight-copy">
          <p class="eyebrow">Client spotlight</p>
          <h2 id="spotlight-title">{item.outcome}</h2>
          <p class="spotlight-for">
            {item.icon && <img src={item.icon} alt="" width={28} height={28} />}
            {item.name} · {item.status.toLowerCase()} at a licensed home care agency
          </p>
          <ul class="checks">
            {SPOTLIGHT.points.map((p) => (
              <li>{p}</li>
            ))}
          </ul>
          {stats.length > 0 && (
            <ul class="spotlight-stats">
              {stats.map((n) => {
                const [value, ...rest] = n.split(" ");
                return (
                  <li>
                    <strong>{value}</strong>
                    <span>{rest.join(" ")}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <a class="spotlight-link" href={`/work/${item.slug}`}>
            Read the story →
          </a>
        </div>
        <a class="spotlight-media" href={`/work/${item.slug}`} tabindex={-1} aria-hidden="true">
          <WorkMedia item={item} />
        </a>
      </div>
    </section>
  );
}

const PILLARS = [
  ["A dedicated team", "Every project gets its own team, from the first call to launch: strategy, design, build and testing."],
  ["Learns your business", "We start with how work really moves through your team, then fix the slowest parts first."],
  ["Sticks around", "A monthly care plan keeps what we build secure, up to date and getting better."],
];

function WorkingWithUs() {
  const proof = PROOF.filter((p) => portfolioBySlug(p.slug)?.numbers?.includes(p.source));
  return (
    <section class="section">
      <div class="wrap">
        <SectionHead eyebrow="Working with us" title="A team on every project" />
        <div class="pillars">
          {PILLARS.map(([title, body], i) => (
            <div class="pillar">
              <span class="pillar-num">{String(i + 1).padStart(2, "0")}</span>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
        {proof.length > 0 && (
          <ul class="proof" aria-label="By the numbers">
            {proof.map((p) => (
              <li>
                <strong>{p.value}</strong>
                <span>{p.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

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

/** Projects that show each service already built. */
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
  "M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6zM9 12l2 2 4-4",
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
              <h2 class="h3">{svc.title}</h2>
              <p>{svc.body}</p>
            </div>
            <div class="svc-side">
            {proof.length > 0 && (
              <div class="svc-proof">
                <span>Built</span>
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
    <section class="cta-band">
      <div class="wrap cta-inner">
        <h2>Got a project?</h2>
        <p>Notes, a sketch or a task that eats your week is enough. You'll get a brief, a timeline and a quote within two business days.</p>
        <div class="cta-actions">
          <a href="/start" class="btn">
            Start a project →
          </a>
          <a class="cta-mail" href={`mailto:${email}`}>
            {email}
          </a>
        </div>
      </div>
    </section>
  );
}

publicRoutes.get("/", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout meta={meta(c, `${s.business_name} — ${s.owner_name}`, s.tagline)}>
      <section class="hero">
        <div class="wrap hero-grid">
          <div class="hero-copy">
            <div class="hero-person">
              <span class="hero-avatar" title="Open to new projects">
                {s.photo_url ? (
                  <img src={s.photo_url} alt={s.owner_name} width="56" height="56" />
                ) : (
                  <span class="hero-initials" aria-hidden="true">
                    {initials(s.owner_name)}
                  </span>
                )}
              </span>
              <p>
                <strong>{s.owner_name}</strong>
                <span>
                  Founder &amp; AI consultant
                  {s.location ? ` · ${s.location}` : ""}
                </span>
              </p>
            </div>
            <h1>Tech, handled.</h1>
            <p class="lead">We find the busywork slowing your business down and build the websites, apps and automations that take it off your plate.</p>
            <div class="hero-actions">
              <a href="/start" class="btn">
                Start a project
              </a>
              <a href="/work" class="btn btn-ghost">
                See the work
              </a>
              <span class="availability">Open to new projects</span>
            </div>
            <AppStats class="hero-stats" />
            <p class="hero-for">Built for a home care agency, a public agency, a consulting firm and people on the App Store.</p>
          </div>
          <HomeScreen items={PORTFOLIO} email={s.contact_email} bookingUrl={s.booking_url} />
        </div>
      </section>

      <ClientSpotlight />

      <EfficiencySection tint />

      <WorkingWithUs />

      <CtaBand email={s.contact_email} />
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
      <PageBand
        eyebrow="Work"
        title="Things we've built"
        lead="Apps, dashboards, sites and tools, many of them in daily use. Each one started as a problem someone described in plain words."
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
          <div class="work-grid">
            {items.map((item, i) => (
              <WorkCard item={item} headingLevel={2} num={i + 1} />
            ))}
            {PORTFOLIO.length === 0 && <p class="muted">Case studies are on their way.</p>}
          </div>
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
      meta={meta(c, "Services & pricing", "Websites, apps, dashboards, automations and AI integrations, priced by phase, with monthly maintenance plans.")}
    >
      <PageBand
        eyebrow="Services"
        title="What we build"
        lead="Websites, apps, dashboards, training platforms and automations. Every project gets a dedicated team, a written brief, a timeline and a fixed price per phase."
        aside={
          <div class="band-card">
            <span class="svc-icon svc-process_audit">
              <Glyph d={SERVICE_GLYPHS.process_audit ?? GLYPHS.services} />
            </span>
            <h2 class="h3">Not sure what you need?</h2>
            <p>Start with a process review. We map how work moves through your business and hand you a ranked list of fixes, each with the time it should save.</p>
            <a class="btn" href="/start?type=process_audit">
              Book a process review
            </a>
          </div>
        }
      />
      <section class="section section-first">
        <div class="wrap">
          <ServiceCards />
        </div>
      </section>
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
            <li>You own the code and content</li>
            <li>Card or bank payment, online</li>
          </ul>
        </div>
      </section>
      <section class="section">
        <div class="wrap">
          <SectionHead eyebrow="After launch" title="Maintenance plans" intro="Optional monthly plans for anything we build (and sometimes things we didn't). Cancel anytime." />
          <TierCards showPrices={s.show_prices} tiers={s.maintenance_tiers} />
        </div>
      </section>
      <CtaBand email={s.contact_email} />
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
          <option value="" selected={!(v("type") || type)}>
            Not sure yet
          </option>
          {Object.entries(PROJECT_TYPES).map(([key, label]) => (
            <option value={key} selected={(v("type") || type) === key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        What do you want to build or fix?
        <span class="hint">Paste notes or a rough list, or describe a task that takes too long. Messy is fine.</span>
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
        How did you hear about us? <span class="opt">optional</span>
        <input name="source" value={v("source")} />
      </label>
      <label class="hp" aria-hidden="true">
        Leave this empty
        <input name="company_url" tabindex={-1} autocomplete="off" />
      </label>
      <button class="btn btn-block" type="submit">
        Send project details
      </button>
      <p class="muted small">We reply within two business days. Your details are only used to respond to you.</p>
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
            <h1>Start a project</h1>
            <p class="lead muted">No spec needed. Describe the problem in your own words and we'll turn it into a plan.</p>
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
  else if (!values.email || !isEmail(values.email)) error = "Please add a valid email so we can reply.";
  else if (!values.details || values.details.length < 10) error = "Please tell us a little about the project.";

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
  // No type picked: guess one from what they wrote.
  const type = isProjectType(values.type) ? values.type : extractRequirementsHeuristic(`${values.details}\n${values.goals ?? ""}`).suggested_type;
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
