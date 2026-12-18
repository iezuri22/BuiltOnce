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

/** The home page's problems: the common ones, and what we replace them with. */
function ProblemsSection() {
  return (
    <section class="section" id="problems">
      <div class="wrap">
        <SectionHead
          eyebrow="Problems we solve"
          title="Every part of the business"
          intro="Each one built around how your team works."
        />
        <ul class="problems problems-swipe">
          {PLAYS.filter((p) => p.featured).map((p) => (
            <ProblemCard play={p} label />
          ))}
        </ul>
        <a class="link-arrow more-problems" href="/services#problems">
          All {PLAYS.length} problems we solve <span aria-hidden="true">→</span>
        </a>
      </div>
    </section>
  );
}

/** The hero's system map: one platform in the middle with the parts of a business wired into it, then tested and
 *  shipped. Positions are in the map's own units: 560×440 on wide screens (`d`), 340×480 stacked on narrow ones (`m`). */
const SYS_NODES = [
  { name: "CRM", metric: "248 contacts", glyph: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0", d: [80, 50], m: [85, 160] },
  { name: "Client portal", metric: "4 signed in", glyph: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3", d: [80, 160], m: [255, 160] },
  { name: "Invoicing", metric: "QuickBooks ✓", glyph: "M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", d: [80, 270], m: [85, 232] },
  { name: "Scheduling", metric: "0 open shifts", glyph: "M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4", d: [480, 50], m: [255, 232] },
  { name: "Payroll", metric: "Runs Friday", glyph: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 12h.01M17.5 12h.01", d: [480, 160], m: [85, 304] },
  { name: "Reports", metric: "Live", glyph: "M5 20v-6M10.5 20V5M16 20v-9M3 20h18", d: [480, 270], m: [255, 304], spark: true },
];

/** Wires into the hub on wide screens: three from each side, then down to the deploy log. */
const SYS_WIRES_WIDE = [
  "M155 50H168Q174 50 174 56V126Q174 132 180 132H190",
  "M155 160H190",
  "M155 270H168Q174 270 174 264V194Q174 188 180 188H190",
  "M405 50H392Q386 50 386 56V126Q386 132 380 132H370",
  "M405 160H370",
  "M405 270H392Q386 270 386 264V194Q386 188 380 188H370",
  "M280 216V328",
];
const SYS_PORTS_WIDE = [[190, 132], [190, 160], [190, 188], [370, 132], [370, 160], [370, 188], [280, 216], [280, 328]];

/** Narrow screens: one spine from the hub to the deploy log, with each module tapped onto it. */
const SYS_WIRES_NARROW = ["M170 110V372", "M160 160H170", "M180 160H170", "M160 232H170", "M180 232H170", "M160 304H170", "M180 304H170"];
const SYS_PORTS_NARROW = [[170, 110], [170, 160], [170, 232], [170, 304], [170, 372]];

function SysWires({ id, view, wires, ports, packets }: { id: string; view: string; wires: string[]; ports: number[][]; packets: number[] }) {
  return (
    <svg class={`sys-wires sys-wires-${id}`} viewBox={view} aria-hidden="true">
      {wires.map((d, i) => (
        <path id={`sys-${id}-${i}`} class="sys-line" pathLength="1" d={d} style={`--i:${i}`} />
      ))}
      {ports.map(([x, y]) => (
        <circle class="sys-port" cx={x} cy={y} r="3.5" />
      ))}
      {packets.map((wire, i) => {
        const begin = 1.5 + i * 0.4;
        return (
          <circle class="sys-packet" r="3.2" style={`--d:${begin}s`}>
            <animateMotion
              dur="2.6s"
              begin={`${begin}s`}
              repeatCount="indefinite"
              calcMode="linear"
              keyTimes="0;1"
              keyPoints={i % 2 ? "1;0" : "0;1"}
            >
              <mpath href={`#sys-${id}-${wire}`} />
            </animateMotion>
          </circle>
        );
      })}
    </svg>
  );
}

function SystemMap() {
  return (
    <div
      class="sys-wrap"
      role="img"
      aria-label="A custom platform at the centre, wired to CRM, a client portal, invoicing, scheduling, payroll and reports, then tested and deployed."
    >
      <div class="sys">
        <SysWires id="wide" view="0 0 560 440" wires={SYS_WIRES_WIDE} ports={SYS_PORTS_WIDE} packets={[0, 3, 1, 4, 2, 5, 6]} />
        <SysWires id="narrow" view="0 0 340 480" wires={SYS_WIRES_NARROW} ports={SYS_PORTS_NARROW} packets={[0, 0]} />
        {SYS_NODES.map((n, i) => (
          <div class="sys-box sys-node" style={`--dx:${n.d[0]};--dy:${n.d[1]};--mx:${n.m[0]};--my:${n.m[1]};--i:${i}`}>
            <span class="sys-icon">
              <AppGlyph glyph={n.glyph} />
            </span>
            <span class="sys-text">
              <b>{n.name}</b>
              <small>{n.metric}</small>
            </span>
            {n.spark && (
              <svg class="sys-spark" viewBox="0 0 40 16" aria-hidden="true">
                <polyline points="1,13 8,10 14,11 21,7 28,8 34,4 39,3" />
              </svg>
            )}
          </div>
        ))}
        <div class="sys-box sys-hub" style="--dx:280;--dy:160;--mx:170;--my:58;--i:6">
          <p class="sys-hub-top">
            <span class="sys-live">Live</span>
            <span>v2.4</span>
          </p>
          <p class="sys-hub-name">Your platform</p>
          <p class="sys-hub-sub">One login · one database</p>
          <span class="sys-uptime">
            {Array.from({ length: 28 }, () => (
              <i />
            ))}
          </span>
        </div>
        <div class="sys-box sys-term" style="--dx:280;--dy:384;--mx:170;--my:424;--i:7">
          <p class="sys-term-head">
            <span>deploy.log</span>
            <span>main</span>
          </p>
          <code>
            <span style="--t:1.6s">
              <b>$</b> deploy --production
            </span>
            <span style="--t:2.2s">
              <i>✓</i> 182 tests passed
            </span>
            <span style="--t:2.8s">
              <i>✓</i> data migrated
            </span>
            <span style="--t:3.4s">
              <i>✓</i> live at yourbusiness.com<u class="sys-cursor" />
            </span>
          </code>
        </div>
      </div>
    </div>
  );
}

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
function ProofSection({ email, bookingUrl }: { email: string; bookingUrl: string }) {
  const proof = PROOF.filter((p) => portfolioBySlug(p.slug)?.numbers?.includes(p.source));
  return (
    <section class="section section-blue" id="proof">
      <div class="wrap proof-grid">
        <div class="proof-copy">
          <p class="eyebrow">Our work</p>
          <h2>Built to fit</h2>
          <p class="lead">
            Each of these was designed around the people who use it, from a home care agency and a public agency to apps on the App Store. Tap an app to
            see the problem it solved.
          </p>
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
          <a class="link-arrow" href="/work">
            See all work <span aria-hidden="true">→</span>
          </a>
        </div>
        <HomeScreen items={PORTFOLIO} email={email} bookingUrl={bookingUrl} />
      </div>
    </section>
  );
}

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

/** Owning beats renting: one platform built for the client in place of a stack of per-seat subscriptions. On the home page and Services. */
function OwnItSection() {
  return (
    <section class="section" id="own">
      <div class="wrap">
        <SectionHead
          eyebrow="Own your software"
          title="Stop renting your tools"
          intro="Most teams pay every month, per person, for apps that each do part of the job. We build one platform around how you work, and it's yours."
        />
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
      </div>
    </section>
  );
}

const PILLARS = [
  ["A dedicated team", "Every project gets its own team, from the first call to launch: strategy, design, build and testing."],
  ["Learns your business", "We start with how work really moves through your team, then fix the slowest parts first."],
  ["Here after launch", "You own everything we build. When you want a change or a new feature, the team that built it is a message away."],
];

function WorkingWithUs() {
  return (
    <section class="section" id="team">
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

/** The home page is a deck: each section fills the screen and snaps into place. [id, label, tone of its background] */
const SLIDES = [
  ["intro", "Intro", "dark"],
  ["problems", "Problems we solve", "light"],
  ["own", "Own your software", "light"],
  ["proof", "Our work", "dark"],
  ["team", "Working with us", "light"],
  ["talk", "Start a project", "dark"],
] as const;

/** Reveals each slide as it arrives, tracks the current one for the side nav and progress bar, and moves a whole
 *  slide at a time with the arrow keys, Page Up/Down and space (unless the slide is taller than the screen). */
const DECK_JS = `(function(){
var slides=[].slice.call(document.querySelectorAll(".deck > section"));if(!slides.length)return;
var root=document.documentElement;if(!("IntersectionObserver" in window)){slides.forEach(function(s){s.classList.add("is-in");});return;}
var header=document.querySelector(".site-header"),head=function(){return header?header.offsetHeight:0;};
function fit(){root.style.setProperty("--header-h",head()+"px");var room=window.innerHeight-head()+1;
root.classList.toggle("deck-fit",window.innerWidth>=1024&&slides.every(function(s){return s.offsetHeight<=room;}));}
fit();window.addEventListener("resize",fit);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);
var nav=document.querySelector(".deck-nav"),links=nav?[].slice.call(nav.querySelectorAll("a")):[],count=nav&&nav.querySelector(".deck-count b"),bar=document.querySelector(".deck-progress"),fill=bar&&bar.firstElementChild;
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches,current=0;
var seen=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("is-in");seen.unobserve(e.target);}});},{threshold:0.18});
slides.forEach(function(s){seen.observe(s);});
function setActive(i){current=i;var dark=links[i]&&links[i].getAttribute("data-tone")==="dark";
links.forEach(function(a,j){if(j===i)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current");});
if(nav)nav.classList.toggle("on-dark",dark);if(bar)bar.classList.toggle("on-dark",dark);if(count)count.textContent=(i<9?"0":"")+(i+1);}
var mid=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)setActive(slides.indexOf(e.target));});},{rootMargin:"-50% 0px -50% 0px"});
slides.forEach(function(s){mid.observe(s);});
var ticking=false;function progress(){ticking=false;if(!fill)return;var h=document.documentElement.scrollHeight-window.innerHeight;fill.style.transform="scaleX("+(h>0?Math.min(1,window.scrollY/h):0)+")";}
window.addEventListener("scroll",function(){if(!ticking){ticking=true;requestAnimationFrame(progress);}},{passive:true});progress();
document.addEventListener("keydown",function(e){if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
var t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY)$/.test(t.tagName)))return;if(document.querySelector("dialog[open]"))return;
var k=e.key,dir=0;if(k==="ArrowDown"||k==="PageDown"||(k===" "&&!e.shiftKey))dir=1;else if(k==="ArrowUp"||k==="PageUp"||(k===" "&&e.shiftKey))dir=-1;if(!dir)return;
var r=slides[current].getBoundingClientRect();if(dir>0&&r.bottom>window.innerHeight+4)return;if(dir<0&&r.top<head()-4)return;
var next=slides[current+dir];if(!next)return;e.preventDefault();next.scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"});});
})();`;

publicRoutes.get("/", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout meta={meta(c, `${s.business_name} — ${s.owner_name}`, s.tagline)}>
      <script>{raw(`document.documentElement.classList.add("js","deck-on")`)}</script>
      <div class="deck">
      <section class="hero" id="intro">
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
            <h1>
              Tech,{" "}
              <span class="scribble">
                handled
                <svg viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true">
                  <path pathLength="1" d="M5 15C70 6 168 3 295 9" />
                  <path pathLength="1" d="M34 20C112 14 204 13 268 17" />
                </svg>
              </span>
              .
            </h1>
            <p class="lead">
              We build the software your business runs on, and you own it.
            </p>
            <div class="hero-actions">
              <a href="/start" class="btn">
                Start a project
              </a>
              <a href="/start?type=process_audit" class="btn btn-ghost">
                Book a process review
              </a>
            </div>
            <p class="hero-for">
              <span class="availability">Open to new projects</span>
              Built for a home care agency, a public agency, a consulting firm and more.
            </p>
          </div>
          <SystemMap />
        </div>
        <a class="deck-cue" href="#problems">
          Scroll
        </a>
        <div class="wrap hero-titleblock" aria-hidden="true">
          <span>
            <small>Project</small>Your business
          </span>
          <span>
            <small>Built by</small>
            {s.business_name}
          </span>
          <span>
            <small>Owner</small>You
          </span>
          <span>
            <small>Sheet</small>01 / 01
          </span>
        </div>
      </section>

      <ProblemsSection />

      <OwnItSection />

      <ProofSection email={s.contact_email} bookingUrl={s.booking_url} />

      <WorkingWithUs />

      <CtaBand email={s.contact_email} />
      </div>
      <nav class="deck-nav on-dark" aria-label="Sections">
        <p class="deck-count" aria-hidden="true">
          <b>01</b> / {String(SLIDES.length).padStart(2, "0")}
        </p>
        {SLIDES.map(([id, label, tone], i) => (
          <a href={`#${id}`} data-tone={tone} aria-current={i === 0 ? "true" : undefined}>
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <div class="deck-progress on-dark" aria-hidden="true">
        <span />
      </div>
      <script>{raw(DECK_JS)}</script>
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
