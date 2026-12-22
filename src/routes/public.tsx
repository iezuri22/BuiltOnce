import { Hono } from "hono";
import { raw } from "hono/html";
import type { Context } from "hono";
import { isBusiness } from "../content/needs";
import { PORTFOLIO, PROOF, portfolioBySlug } from "../content/portfolio";
import { PLAYS, PLAY_GROUPS, type Play } from "../content/efficiency";
import { GUIDES, guideBySlug } from "../content/guides";
import type { AppEnv } from "../env";
import { emailTaken, normalizeEmail, sameOrigin, startClientSession } from "../lib/accounts";
import { emailConfigured } from "../lib/email";
import { type SignupDetails, completeSignup, sendSignupConfirmation } from "../lib/signin";
import { isProjectType, projectTypes } from "../lib/requirements";
import type { Content } from "../lib/types";
import { clampText, formatDate, formatMoney, isEmail, nowIso, renderMarkdown } from "../lib/util";
import { CostCalculator, PostCard, readingNote } from "../views/insights";
import { CALC_JS, MOTION_JS, PROCESS_JS, WORK_JS } from "../views/motion";
import { formValues } from "../views/project-form";
import { StartQuiz, foldAnswers, type QuizChoice, type QuizStep } from "../views/start-quiz";
import { SectionHead, SiteLayout, WorkCard, WorkMedia, type SiteMeta } from "../views/site";
import { WorkFeature } from "../views/work-feature";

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

/** What a client can come to us for: the service, what they end up with, an everyday example, and a few words for its tile on Start a project. */
const SERVICES = [
  {
    key: "web_app",
    want: "Run everything in one place",
    name: "Platforms & portals",
    gain: "Run everything from one place",
    body: "Scheduling, paperwork, clients and billing in one system you own. Hire ten more people and the bill stays the same.",
  },
  {
    key: "website",
    want: "New, faster or back in your name",
    name: "Websites",
    gain: "Own a website you’re proud of",
    body: "It opens fast, people can find it, and you can change it any time. If someone else holds the logins, we’ll help you get them back.",
  },
  {
    key: "advertising",
    want: "Get more calls",
    name: "Advertising",
    gain: "Get more calls from the right people",
    body: "People find you when they’re looking for what you do. You’ll see which ads brought in calls, so you know where to spend.",
  },
  {
    key: "automation",
    want: "Stop typing things twice",
    name: "Automations",
    gain: "Stop typing the same thing twice",
    body: "A new client fills in one form, and it updates their file, the schedule and the first invoice.",
  },
  {
    key: "mobile_app",
    want: "For your staff or clients",
    name: "Mobile apps",
    gain: "Let your team work from their phones",
    body: "They check tomorrow’s schedule, clock in and send you a photo from the job without calling the office.",
  },
  {
    key: "dashboard",
    want: "See your numbers",
    name: "Dashboards",
    gain: "See your numbers at any time",
    body: "Hours worked, what’s been billed and who still owes you, all on one page.",
  },
  {
    key: "elearning",
    want: "Train staff online",
    name: "Training",
    gain: "Train new staff faster",
    body: "New staff learn the job in short online lessons, so your experienced people spend less time training them.",
  },
  {
    key: "ai_tool",
    want: "Help with notes and paperwork",
    name: "AI tools",
    gain: "Get through the paperwork faster",
    body: "Meeting notes written up, long documents summed up, replies ready to send. You read it over before anything goes out.",
  },
  {
    key: "small_job",
    want: "A repair or an update",
    name: "Small jobs",
    gain: "Get a quick repair or update",
    body: "A contact form that stopped sending, or a page with last year’s prices. Tell us what you need and you’ll get one price.",
  },
];

/** One problem we solve, in a glance: the problem, the kind of thing we'd build, and a way to start. */
function ProblemCard({ play: p }: { play: Play }) {
  return (
    <li class="problem" id={`problem-${p.key}`}>
      <a class="problem-link" href={`/start?type=${p.service}`}>
        <h4 class="problem-title">{p.problem}</h4>
        <span class="problem-fix">{p.after}</span>
        <span class="problem-go" aria-hidden="true">
          →
        </span>
      </a>
    </li>
  );
}

/** Each step: what happens, and what the client has at the end of it. */
const PROCESS = [
  ["Discovery call", "We talk for 30 minutes about what you need and what gets in the way. Then we write it up for you to check.", "A written brief"],
  ["Plan and timeline", "We split the project into phases, with dates and what will be ready at the end of each.", "Dates for every phase"],
  ["Quote by phase", "Each phase has a fixed price. You pay for a phase when it starts.", "A fixed price"],
  ["Build and launch", "You see progress every week and try the work as we build it. We test it and handle the launch.", "Weekly updates and a preview"],
  ["Yours to keep", "The finished product is yours. If you want us on call for changes and new features, you can add a monthly plan.", "The code and every login"],
];

const PHASES = [
  ["Discovery", "1 wk"],
  ["Design", "2 wks"],
  ["Build", "4 wks"],
  ["Launch", "1 wk"],
];

type PhaseState = [status: string, cls: "" | "active" | "paid"];

/** How the example proposal reads at each step of the process. PROCESS_JS moves through them. */
const PROPOSAL_STATES: { chip: string; ok?: boolean; note: string; rows: PhaseState[] }[] = [
  { chip: "Draft", note: "After the call you have a brief to check and correct.", rows: [["In progress", "active"], ["To plan", ""], ["To plan", ""], ["To plan", ""]] },
  { chip: "Planned", note: "Every phase now has a length and a date.", rows: [["Done", "paid"], ["Scheduled", ""], ["Scheduled", ""], ["Scheduled", ""]] },
  { chip: "Accepted", ok: true, note: "Every phase has a fixed price. You pay for each one when it starts.", rows: [["Done", "paid"], ["Starts next", "active"], ["Scheduled", ""], ["Scheduled", ""]] },
  { chip: "In progress", note: "You can see what’s done and what’s being built.", rows: [["Done", "paid"], ["Done", "paid"], ["In progress", "active"], ["Scheduled", ""]] },
  { chip: "Complete", ok: true, note: "Finished, launched and handed over to you.", rows: [["Done", "paid"], ["Done", "paid"], ["Done", "paid"], ["Done", "paid"]] },
];

function ExampleProposal() {
  // Without scripts it shows a project partway through.
  const shown = PROPOSAL_STATES[3];
  const widths = ["12%", "25%", "50%", "13%"];
  return (
    <>
      <div class="hero-card" aria-label="Example of a phased proposal" data-states={JSON.stringify(PROPOSAL_STATES)}>
        <div class="hero-card-head">
          <span class="eyebrow">Example project</span>
          <span class="chip">{shown.chip}</span>
        </div>
        <p class="hero-card-title">Client portal and online booking</p>
        <div class="hero-timeline" aria-hidden="true">
          {shown.rows.map(([, cls], i) => (
            <span style={`width:${widths[i]}`} class={cls === "paid" ? "done" : cls} />
          ))}
        </div>
        <ul class="hero-phases">
          {PHASES.map(([name, dur], i) => (
            <li>
              <span class={`dot ${shown.rows[i][1]}`} />
              <span class="hp-name">{name}</span>
              <span class="muted hp-dur">{dur}</span>
              <span class={`hp-status ${shown.rows[i][1]}`}>{shown.rows[i][0]}</span>
            </li>
          ))}
        </ul>
      </div>
      <p class="plan-note">{shown.note}</p>
    </>
  );
}

/** What a project takes from the client. */
const NEEDS = [
  ["A 30-minute call", "Tell us what you need and what slows you down."],
  ["Quick answers", "We’ll ask when we need a decision or want you to try something."],
  ["Your approval", "A phase begins once you’ve approved it."],
];

const QUESTIONS = [
  ["What if we don’t know exactly what we need?", "Tell us what takes too long or keeps going wrong. We’ll suggest what to fix first and write the brief with you."],
  ["How long does a project take?", "It depends on the size. A repair can take days and a full system takes weeks. You’ll have dates before work begins."],
  ["Can you work with the software we already use?", "Usually. We can connect to it, move your records out of it, or replace it."],
  ["Who owns it when it’s finished?", "You do, including the code, the logins and the information in it."],
  ["What happens after launch?", "It’s yours to run. If you’d like us to handle changes and new features, you can add a monthly plan and cancel anytime."],
];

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

/** Home-screen labels: what each app does in a few words, in place of its name. */
const DOES: Record<string, string> = {
  "vitaltouch-ops": "Care agency ops",
  "please-follow-up": "Lead follow-ups",
  iby: "Meals & workouts",
  "war-room": "Meetings to tasks",
  "ez-reader": "Study reader",
  "program-dashboards": "Status dashboards",
  "status-reporting": "Weekly reports",
  "apply-yourself": "Job search",
  "vitaltouch-field": "Referral CRM",
  "vitaltouch-website": "Care agency site",
  burnout: "Screen-time lock",
  ringleader: "Meeting alarms",
  "ez-voter": "Ballot guide",
  ledger: "Personal finance",
  "training-library": "Staff training",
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
      <path d={d} pathLength="1" />
    </svg>
  );
}

/**
 * What opens when an app is tapped: kept in a <template>, so its images only load once it opens. It leads with what
 * the app does; the name is left to the case study.
 */
function AppPreview({ item: p }: { item: (typeof PORTFOLIO)[number] }) {
  const building = /develop/i.test(p.status);
  return (
    <template id={`app-${p.slug}`}>
      <div class="sheet-head">
        <img class="sheet-icon" src={p.icon ?? ""} alt="" width="40" height="40" />
        <p class="sheet-meta">
          {p.category} · {p.year}
          <span class={`sheet-status${building ? " is-building" : ""}`}>{p.status}</span>
        </p>
      </div>
      <h2 id="sheet-name" class="sheet-title">
        {p.tagline}
      </h2>
      {p.shots?.length ? <WorkMedia item={p} eager /> : null}
      <dl class="sheet-facts">
        <div>
          <dt>Problem</dt>
          <dd>{p.pain}</dd>
        </div>
        <div>
          <dt>What we built</dt>
          <dd>
            <ul>
              {p.features.slice(0, 3).map((f) => (
                <li>{f}</li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>
      <div class="sheet-actions">
        <a class="btn" href={`/work/${p.slug}`}>
          Read the case study <span aria-hidden="true">→</span>
        </a>
        {p.live_url && (
          <a class="btn btn-ghost" href={p.live_url} target="_blank" rel="noopener">
            See it live <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </template>
  );
}

/*
 * The home screen's clock, and apps that open: a tapped icon grows into a card
 * (and shrinks back on close). Without JavaScript, or with a modifier key, the
 * icon is a plain link to the case study. The globe on the cover opens the same
 * card through the dialog's openApp(slug, icon, focus-back element).
 */
const HOME_SCREEN_JS = `(function(){
var el=document.querySelector("[data-clock]");
if(el){var t=function(){el.textContent=new Date().toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}).replace(/\\s?[AP]M$/i,"");};t();setInterval(t,30000);}
var d=document.getElementById("app-sheet");
if(!d||typeof d.showModal!=="function")return;
var body=d.querySelector("[data-sheet-body]"),still=matchMedia("(prefers-reduced-motion: reduce)"),from=null,back=null,busy=false;
function zoom(a){var r=a.getBoundingClientRect(),b=d.getBoundingClientRect();return "translate("+(r.left+r.width/2-b.left-b.width/2)+"px,"+(r.top+r.height/2-b.top-b.height/2)+"px) scale("+(r.width/b.width)+")";}
function open(slug,img,el){
var tpl=document.getElementById("app-"+slug);if(!tpl)return false;
from=img||null;back=el||null;
body.replaceChildren(tpl.content.cloneNode(true));
d.showModal();d.scrollTop=0;
if(!still.matches&&from&&d.animate)d.animate([{transform:zoom(from),opacity:0},{transform:"none",opacity:1}],{duration:360,easing:"cubic-bezier(.2,.9,.25,1)"});
return true;
}
d.openApp=open;
document.querySelectorAll(".hs-app[data-app]").forEach(function(a){
a.addEventListener("click",function(e){
if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;
if(open(a.getAttribute("data-app"),a.querySelector("img"),a))e.preventDefault();
});
});
function shut(){
if(!d.open||busy)return;
if(still.matches||!from||!d.animate){d.close();return;}
busy=true;
var an=d.animate([{transform:"none",opacity:1},{transform:zoom(from),opacity:0}],{duration:220,easing:"cubic-bezier(.4,0,.9,.5)",fill:"forwards"});
an.onfinish=function(){d.close();an.cancel();busy=false;};
}
d.addEventListener("cancel",function(e){e.preventDefault();shut();});
d.addEventListener("click",function(e){if(e.target===d||e.target.closest("[data-close]"))shut();});
d.addEventListener("close",function(){if(back)back.focus();});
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
      <ul class="hs-grid" aria-label="Apps and tools we’ve built">
        {apps.map((p) => (
          <li>
            <a class="hs-app" href={`/work/${p.slug}`} data-tip={p.tagline} data-app={p.slug}>
              <img src={p.icon ?? ""} alt="" width="64" height="64" loading="lazy" decoding="async" />
              <span class="hs-name">{DOES[p.slug] ?? p.category}</span>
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
        <div class="sheet-bar">
          <span class="window-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <button type="button" class="sheet-close" data-close aria-label="Close">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div class="sheet-body" data-sheet-body></div>
      </dialog>
      <script>{raw(HOME_SCREEN_JS)}</script>
    </div>
  );
}

/** The kinds of app a team rents today, each from a different vendor, billed per person every month. */
const RENTED = [
  { name: "CRM", glyph: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0" },
  { name: "Scheduling", glyph: "M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4" },
  { name: "Forms & e-signatures", glyph: "M6 3.5h8.5l3.5 3.5v13.5H6zM9 12h6M9 16h3.5" },
  { name: "Training", glyph: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6" },
  { name: "Reporting", glyph: "M5 20v-6M10.5 20V5M16 20v-9M3 20h18" },
];

function AppGlyph({ glyph }: { glyph: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={glyph} />
    </svg>
  );
}

const OWN_INTRO =
  "You’re probably paying every month, per person, for apps that each do part of the job. Get one system built around how you work, and keep it.";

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

/** The team size the bill opens with; the slider over it changes this. */
const SEATS = 12;

/** The bill for a stack of rented apps beside the one platform that replaces them. The slider needs SERVICES_JS. */
function OwnCompare() {
  return (
    <>
    <div class="own-size" hidden>
      <label for="team-size">How many people are on your team?</label>
      <input id="team-size" type="range" min="1" max="60" value={String(SEATS)} autocomplete="off" />
      <span class="own-size-n" aria-hidden="true">
        {SEATS}
      </span>
    </div>
    <div class="own">
          <div class="own-rent">
            <p class="own-label">Renting</p>
            <div class="own-bill-wrap">
              <div class="own-bill">
                <p class="own-bill-head">Monthly software bill</p>
                <ul class="own-bill-lines">
                  {RENTED.map((app) => (
                    <li>
                      <span class="own-icon">
                        <AppGlyph glyph={app.glyph} />
                      </span>
                      <span class="own-name">{app.name}</span>
                      <span class="own-qty" data-seats>
                        {SEATS} seats
                      </span>
                    </li>
                  ))}
                </ul>
                <p class="own-bill-total">
                  <span>Seats you pay for every month</span>
                  <strong data-total>{SEATS * RENTED.length}</strong>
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
                <span class="own-fee">
                  <span data-people>{SEATS} people</span>, no seat fees
                </span>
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
    </>
  );
}

const PILLARS = [
  ["One team, start to finish", "You work with the same people from the first call to launch, so you only have to explain things once."],
  ["Built around your day", "Show us how the work really gets done. We’ll start with the part that takes up the most of your time."],
  ["Here after launch", "It’s yours to keep. When you want something changed, you can message the people who built it."],
];

const SERVICE_GLYPHS: Record<string, string> = {
  process_audit: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8",
  website: "M3 5h18v14H3zM3 9h18M6.5 7h.01M9 7h.01",
  advertising: "M4 10v4h3.5L16 18.5v-13L7.5 10zM19 9.5a4 4 0 0 1 0 5M7.5 14l1.4 5.5h2.6l-1-4",
  small_job: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-8 8l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 8-8z",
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

type Scene = "waves" | "skyline" | "order" | "bars";

/** Inner pages open on a shorter band of the home page's navy, with a scene drawn in points behind it (MOTION_JS). */
function PageBand({ eyebrow, title, lead, aside, foot, scene }: { eyebrow: string; title: string; lead: string; aside?: any; foot?: any; scene: Scene }) {
  return (
    <section class={aside ? "page-band has-aside" : "page-band"}>
      <div class="band-main">
        <canvas class="band-scene" data-scene={scene} aria-hidden="true" />
        <div class="wrap page-band-grid">
          <div class="page-band-copy">
            <p class="eyebrow">{eyebrow}</p>
            <h1>{title}</h1>
            <p class="lead">{lead}</p>
          </div>
          {aside}
        </div>
      </div>
      {foot && (
        <div class="band-foot">
          <div class="wrap">{foot}</div>
        </div>
      )}
    </section>
  );
}

function AppStats({ class: cls }: { class: string }) {
  return (
    <ul class={cls}>
      <li>
        <strong data-count>{PORTFOLIO.length}</strong> apps built
      </li>
      <li>
        <strong data-count>{PORTFOLIO.filter((p) => /daily use/i.test(p.status)).length}</strong> in daily use
      </li>
      <li>
        <strong data-count>{PORTFOLIO.filter((p) => /app store/i.test(p.status)).length}</strong> on the App Store
      </li>
    </ul>
  );
}

function ServiceCards() {
  // A card left alone on the last row of both the 3- and 2-column grids spans the row instead.
  const wideLast = SERVICES.length % 3 === 1 && SERVICES.length % 2 === 1;
  return (
    <ul class="svc-grid">
      {SERVICES.map((svc, i) => {
        const proof = (SERVICE_PROOF[svc.key] ?? []).flatMap((slug) => {
          const item = portfolioBySlug(slug);
          return item ? [item] : [];
        });
        return (
          <li class={wideLast && i === SERVICES.length - 1 ? "svc svc-wide" : "svc"} id={svc.key}>
            <div class="svc-main">
              <p class="svc-name">
                <span class="svc-icon">
                  <Glyph d={SERVICE_GLYPHS[svc.key] ?? GLYPHS.services} />
                </span>
                {svc.name}
              </p>
              <h3>{svc.gain}</h3>
              <p>{svc.body}</p>
            </div>
            <div class="svc-side">
            {proof.length > 0 && (
              <div class="svc-proof">
                <span>Recent work</span>
                {proof.map((item) => (
                  <a href={`/work/${item.slug}`}>
                    {item.icon && <img src={item.icon} alt="" width="22" height="22" loading="lazy" decoding="async" />}
                    {DOES[item.slug] ?? item.category}
                  </a>
                ))}
              </div>
            )}
            <a class="svc-link" href={`/start?type=${svc.key}`}>
              Start a project<span class="sr-only">: {svc.name}</span> <span aria-hidden="true">→</span>
            </a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The closing call on every inner page. The email is in the footer just below it. */
function CtaBand({ scene = "waves" }: { scene?: Scene }) {
  return (
    <section class="cta-band" id="talk">
      <canvas class="band-scene" data-scene={scene} aria-hidden="true" />
      <div class="wrap cta-inner">
        <h2>What’s slowing you down?</h2>
        <p>Tell us in plain words. Notes, a sketch or a task that eats your week is enough. You’ll get a brief, a timeline and a quote within two business days.</p>
        <div class="cta-actions">
          <a href="/start" class="btn">
            Start a project
          </a>
          <a href="/start?type=process_audit" class="btn btn-ghost">
            Book a process review
          </a>
        </div>
      </div>
    </section>
  );
}

/** The home page: five full-screen sections, scrolled in the ordinary way over one live scene. [id, label] */
const SLIDES = [
  ["intro", "Overview"],
  ["own", "Own your software"],
  ["proof", "Our work"],
  ["team", "Working with us"],
  ["talk", "Start a project"],
] as const;

type SlideId = (typeof SLIDES)[number][0];

function Slide({ id, class: cls, children }: { id: SlideId; class?: string; children: any }) {
  return (
    <section class={`slide${cls ? ` ${cls}` : ""}`} id={id}>
      <div class="slide-inner">{children}</div>
    </section>
  );
}

/** The small label over each title. */
function Kicker({ id, children }: { id: SlideId; children?: any }) {
  return <p class="kicker">{children ?? SLIDES.find(([key]) => key === id)?.[1]}</p>;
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

/** Runs the home page's scrolling. Without it the sections simply stack as a normal page.
 *  The page scrolls as any page does; each section fills the screen. As a section comes into view its content
 *  rises in (and again each time it comes back), figures marked data-count count up, and the section on screen is
 *  marked is-active and named in the address (/#own opens on it). A section scrolled up past the top fades and
 *  lags a little behind. The scene reads show.scenePos, which runs from 0 to 4 as the page scrolls from the first
 *  section to the last. Reduced motion keeps the reveals and drops the movement. */
const SHOW_JS = `(function(){
var show=document.getElementById("show");if(!show)return;
var root=document.documentElement,slides=[].slice.call(show.querySelectorAll(".slide")),n=slides.length;if(!n)return;
var bodies=slides.map(function(s){return s.querySelector(".slide-body");}),header=document.querySelector(".site-header");
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches,cur=-1,tops=[],hs=[],H=0,queued=false;
root.classList.add("show-on");
try{
function clamp(v){return v<0?0:v>1?1:v;}
function countUp(s){if(reduce)return;[].forEach.call(s.querySelectorAll("[data-count]"),function(el){var end=+el.getAttribute("data-count"),fin=el.getAttribute("data-text")||el.textContent,suf=fin.replace(/[0-9,.]/g,""),t0=0,run=el.run=(el.run||0)+1;el.textContent="0"+suf;
function step(ts){if(el.run!==run)return;if(!t0)t0=ts;var p=Math.min(1,(ts-t0)/1500),v=1-Math.pow(2,-10*p);el.textContent=p<1?Math.round(end*v).toLocaleString("en-US")+suf:fin;if(p<1)requestAnimationFrame(step);}
setTimeout(function(){requestAnimationFrame(step);},450);});}
function measure(){H=window.innerHeight;root.style.setProperty("--header-h",(header?header.offsetHeight:0)+"px");var y=window.scrollY;
tops=slides.map(function(s){return s.getBoundingClientRect().top+y;});hs=slides.map(function(s){return s.offsetHeight;});}
function frame(){queued=false;var y=window.scrollY,i=0,pos=0;
for(var j=0;j<n;j++){var s=slides[j],top=tops[j]-y,bot=top+hs[j];if(top<=H*0.5)i=j;
if(top<H*0.8&&bot>H*0.2){if(!s.classList.contains("is-seen")){s.classList.add("is-seen");countUp(s);}}else if(top>=H||bot<=0)s.classList.remove("is-seen");
if(j)pos+=clamp((y-(tops[j]-H*0.85))/(H*0.7));
if(!reduce&&bodies[j]){var p=hs[j]<=H*1.05&&top<0?-top/H:0;bodies[j].style.opacity=p?(1-clamp((p-0.1)/0.7)*0.85).toFixed(3):"";bodies[j].style.transform=p?"translate3d(0,"+(p*H*0.14).toFixed(1)+"px,0)":"";}}
show.scenePos=pos;root.classList.toggle("is-scrolled",y>8);
if(i!==cur){var first=cur<0;cur=i;slides.forEach(function(s,j){s.classList.toggle("is-active",j===i);});
if(!first)try{history.replaceState(null,"",i?"#"+slides[i].id:location.pathname+location.search);}catch(e){}}
try{show.dispatchEvent(new Event("scenemove"));}catch(e){}}
function queue(){if(!queued){queued=true;requestAnimationFrame(frame);}}
function remeasure(){measure();queue();}
window.addEventListener("scroll",queue,{passive:true});
window.addEventListener("hashchange",function(){var j=slides.indexOf(document.getElementById(location.hash.slice(1)));if(j<0)return;measure();window.scrollTo({top:tops[j],behavior:reduce?"auto":"smooth"});});
window.addEventListener("resize",remeasure);window.addEventListener("load",remeasure);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(remeasure);
measure();
var start=location.hash?document.getElementById(location.hash.slice(1)):null;
if(start&&slides.indexOf(start)>0){root.style.scrollBehavior="auto";window.scrollTo(0,tops[slides.indexOf(start)]);root.style.scrollBehavior="";}
frame();
}catch(err){root.classList.remove("show-on");}
})();`;

/** The live scene behind the page: a few thousand coloured points on a canvas fixed behind the sections, which move
 *  from one shape to the next as the page scrolls. A turning globe of twelve named parts of a business, each with a
 *  coloured hub and data travelling between them; five
 *  rented apps that merge into one platform; a wave under the work; three orbits round one team; and a spiral for
 *  the close. It tilts with the mouse and the points move out of the pointer's way. The names it shows come from
 *  the canvas's data-field. Reduced motion draws each shape still; a hidden tab stops drawing. */
const FIELD_JS = `(function(){
var cv=document.querySelector(".show-canvas"),show=document.getElementById("show");if(!cv||!show||!cv.getContext)return;
var ctx=cv.getContext("2d");if(!ctx)return;
var data={};try{data=JSON.parse(cv.getAttribute("data-field")||"{}");}catch(e){}
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var slides=[].slice.call(show.querySelectorAll(".slide")),ids=slides.map(function(s){return s.id;}),NS=ids.length;if(!NS)return;
var W=0,H=0,dpr=1,small=false,wide=true;
/* Colours: blue, pale blue, white, then a narrow run of cool tones, from teal to periwinkle, for the apps. */
var RGB=[[120,150,255],[200,214,255],[255,255,255],[79,196,190],[146,152,238],[172,186,232],[120,204,210],[96,176,236],[70,110,255],[126,146,244]];
var PAL=RGB.map(function(c){return "rgba("+c.join(",")+",";}),NP=PAL.length,HUES=[3,4,5,6,7,9],BINS=5,R=Math.random,PI=Math.PI,TAU=PI*2,F=3.2;
var N=window.innerWidth<760?1000:2400,NL=N<1200?130:260,NODES=[];
var px=new Float32Array(N),py=new Float32Array(N),pz=new Float32Array(N),col=new Uint8Array(N),ph=new Float32Array(N),sz=new Float32Array(N),rate=new Float32Array(N),dl=new Float32Array(N);
var ux=new Float32Array(N),uy=new Float32Array(N),uz=new Float32Array(N),sx=new Float32Array(N),sy=new Float32Array(N),sa=new Float32Array(N);
function gauss(){return (R()+R()+R()-1.5)/1.5;}
function clamp(v){return v<0?0:v>1?1:v;}
function ease(v){return v*v*(3-2*v);}
function sphere(k,n){var y=1-(k+0.5)/n*2,rr=Math.sqrt(1-y*y),th=k*2.399963;return [Math.cos(th)*rr,y,Math.sin(th)*rr];}
function ring(k,n,rad){var a=k/n*TAU-PI/2;return [Math.cos(a)*rad,Math.sin(a)*rad];}
for(var i=0;i<N;i++){var u=R()*2-1,a=R()*TAU,r=2.4+R()*1.8,q=Math.sqrt(1-u*u);px[i]=q*Math.cos(a)*r;py[i]=u*r;pz[i]=q*Math.sin(a)*r;
rate[i]=3+R()*4;ph[i]=R()*TAU;dl[i]=R();sz[i]=R()<0.08?2.4:(R()<0.5?1.6:1.15);col[i]=R()<0.7?0:1;
u=R()*2-1;a=R()*TAU;q=Math.sqrt(1-u*u);ux[i]=q*Math.cos(a);uy[i]=u;uz[i]=q*Math.sin(a);}
while(NODES.length<NL){var pick=(R()*N)|0;if(NODES.indexOf(pick)<0)NODES.push(pick);}
/* Every scene is worked out once as a shape: a place and a colour for each point. Scrolling between two sections
   moves each point from one shape to the next, a little early or late, swinging out on the way. */
function Shape(){return {x:new Float32Array(N),y:new Float32Array(N),z:new Float32Array(N),c:new Uint8Array(N),pairs:[]};}
function put(s,i,x,y,z,c){s.x[i]=x;s.y[i]=y;s.z[i]=z;s.c[i]=c;}
/* Links: a few hundred of the points are each joined to their two nearest neighbours in a shape. */
function link(s){var pairs=[];for(var a=0;a<NL;a++){var b1=1e9,b2=1e9,j1=-1,j2=-1,ia=NODES[a];for(var b=0;b<NL;b++){if(b===a)continue;var ib=NODES[b],dx=s.x[ia]-s.x[ib],dy=s.y[ia]-s.y[ib],dz=s.z[ia]-s.z[ib],d=dx*dx+dy*dy+dz*dz;
if(d<b1){b2=b1;j2=j1;b1=d;j1=b;}else if(d<b2){b2=d;j2=b;}}
if(j1>a&&b1<0.09)pairs.push(ia,NODES[j1]);if(j2>a&&b2<0.09)pairs.push(ia,NODES[j2]);}s.pairs=pairs;}
var work=data.work||[],NH=Math.max(1,work.length),apps=data.apps||[],napps=apps.length||5;
/* The opening globe: a hub for each app we've built, each with its own colour, joined to its nearest neighbours by
   arcs that data travels along. */
var hubs=[];for(var k=0;k<NH;k++){var hp=sphere(k,NH);hubs.push({x:hp[0],y:hp[1],z:hp[2],c:HUES[k%HUES.length],pulse:0});}
var arcs=[];hubs.forEach(function(h,a){var near=hubs.map(function(o,b){var dx=h.x-o.x,dy=h.y-o.y,dz=h.z-o.z;return [dx*dx+dy*dy+dz*dz,b];}).sort(function(m,n){return m[0]-n[0];});
for(var j=1;j<=3&&j<near.length;j++){var b=near[j][1],dup=false;arcs.forEach(function(r2){if((r2.a===a&&r2.b===b)||(r2.a===b&&r2.b===a))dup=true;});if(!dup)arcs.push({a:a,b:b});}});
function arcAt(r2,u,out){var A=hubs[r2.a],B=hubs[r2.b],d=A.x*B.x+A.y*B.y+A.z*B.z,om=Math.acos(Math.max(-1,Math.min(1,d))),so=Math.sin(om)||1,wa=Math.sin((1-u)*om)/so,wb=Math.sin(u*om)/so,lift=1.02+0.17*Math.sin(u*PI);
out[0]=(A.x*wa+B.x*wb)*lift;out[1]=(A.y*wa+B.y*wb)*lift;out[2]=(A.z*wa+B.z*wb)*lift;return out;}
var packets=[];function spawn(p,t){var r2=(R()*arcs.length)|0;p.arc=r2;p.dir=R()<0.5?1:-1;p.t0=t+R()*700;p.dur=1100+R()*900;return p;}
for(var pk=0;pk<(N<1200?9:16);pk++)packets.push(spawn({},performance.now()-R()*1500));
var T={};
T.intro=Shape();(function(s){for(var i=0;i<N;i++){if(i%11===0){var k=((i/11)|0)%NH,h=hubs[k];put(s,i,h.x+gauss()*0.04,h.y+gauss()*0.04,h.z+gauss()*0.04,R()<0.3?2:h.c);continue;}
var p=sphere(i,N),j=1+gauss()*0.012,best=9,bk=0;for(var k2=0;k2<NH;k2++){var h2=hubs[k2],dx=p[0]-h2.x,dy=p[1]-h2.y,dz=p[2]-h2.z,d=dx*dx+dy*dy+dz*dz;if(d<best){best=d;bk=k2;}}
put(s,i,p[0]*j,p[1]*j,p[2]*j,R()<0.94*Math.exp(-best/0.55)?hubs[bk].c:(R()<0.8?0:(R()<0.5?1:8)));}link(s);})(T.intro);
T.own=Shape();(function(s){for(var i=0;i<N;i++){if(i%4===3){put(s,i,gauss()*1.5,gauss()*1.3,gauss()*0.5,1);continue;}
var k=i%napps,c=ring(k,napps,0.76),rr=0.16*Math.sqrt(R()),b=R()*TAU;put(s,i,c[0]+Math.cos(b)*rr,c[1]+Math.sin(b)*rr,gauss()*0.05,HUES[k%HUES.length]);}})(T.own);
T.platform=Shape();(function(s){for(var i=0;i<N;i++){if(i%7===3){var p=sphere(i,N);put(s,i,p[0]*0.2,p[1]*0.2,p[2]*0.2,R()<0.6?2:1);continue;}
var k=i%napps,a=(k+R())/napps*TAU,b=R()*TAU,rr=0.66+0.16*Math.cos(b);put(s,i,Math.cos(a)*rr,Math.sin(b)*0.16,Math.sin(a)*rr,R()<0.72?HUES[k%HUES.length]:(R()<0.6?0:1));}link(s);})(T.platform);
var COLS=N<1200?36:64,ROWS=Math.ceil(N/COLS);
T.proof=Shape();(function(s){for(var i=0;i<N;i++){var c=i%COLS,x=(c/(COLS-1)-0.5)*2.4;s.c[i]=R()<0.34?(x<-0.45?3:(x<0.35?7:4)):((c*7+((i/COLS)|0)*3)%23===0?1:0);}})(T.proof);
T.team=Shape();(function(s){for(var j=0;j<N;j++){if(j%8===0){s.c[j]=R()<0.6?2:1;continue;}var k=j%3;s.c[j]=R()<0.82?[3,4,7][k]:1;}})(T.team);
T.talk=Shape();(function(s){for(var i=0;i<N;i++){if(i%6===0){put(s,i,gauss()*0.12,gauss()*0.05,gauss()*0.12,R()<0.5?2:1);continue;}
var arm=i%3,d=Math.pow(R(),0.75),a=arm/3*TAU+d*4.2+gauss()*0.28*(1-d*0.5),rr=0.08+d*0.95;put(s,i,Math.cos(a)*rr,gauss()*0.035,Math.sin(a)*rr,d<0.3?1:(R()<0.75?[4,7,5][arm]:0));}})(T.talk);
/* The two shapes that move as well as turn: the wave under the work, and the team's three orbits round one centre. */
function orbit(k,x,y){var tl=1.22,turn=k*PI/3+0.35,y2=y*Math.cos(tl),z2=y*Math.sin(tl),c=Math.cos(turn),s=Math.sin(turn);return [x*c-y2*s,x*s+y2*c,z2];}
function orbitAt(k,a){return orbit(k,Math.cos(a)*0.92,Math.sin(a)*0.92);}
function speed(k){return 0.00032*(k===1?-1:1)*(0.8+k*0.15);}
function wave(t){var s=T.proof;for(var i=0;i<N;i++){var c=i%COLS,r=(i/COLS)|0,x=(c/(COLS-1)-0.5)*2.4,z=(r/(ROWS-1)-0.5)*1.3;s.x[i]=x;s.z[i]=z;s.y[i]=Math.sin(x*3.1+t*0.0009)*0.06+Math.cos(z*5.2+x*1.3+t*0.0012)*0.05;}}
function orbits(t){var s=T.team;for(var j=0;j<N;j++){if(j%8===0){var p=sphere(j,N);s.x[j]=p[0]*0.13;s.y[j]=p[1]*0.13;s.z[j]=p[2]*0.13;continue;}
var k=j%3,rr=0.92+Math.sin(j*12.99)*0.016,an=ph[j]+t*speed(k),o=orbit(k,Math.cos(an)*rr,Math.sin(an)*rr);s.x[j]=o[0];s.y[j]=o[1];s.z[j]=o[2];}}
wave(0);orbits(0);
/* Where each scene sits: centre (shares of the screen), size (share of its shorter side), spin and tilt. */
var PL={intro:[0.74,0.5,0.31,0.12,0.3],own:[0.74,0.5,0.3,0,0],platform:[0.74,0.5,0.3,0.2,1.05],proof:[0.5,0.82,0.52,0,0.42],team:[0.74,0.5,0.29,0.05,0.15],talk:[0.78,0.52,0.42,0.1,1.08]};
var AMB={intro:[66,96,226],own:[52,110,214],platform:[66,104,230],proof:[48,112,210],team:[62,92,220],talk:[66,92,220]};
var slots=[];
function place(j,name){var p=PL[name]||PL.intro,o={cx:p[0],cy:p[1],s:p[2],spin:p[3],tilt:p[4],dim:1};
if(name==="proof"){o.cy=small?0.9:0.82;o.s=p[2]*Math.max(W,H)/Math.min(W,H);}
else if(small){var sl=slots[j]||{cx:0.5,cy:0.26,s:0.3,dim:0.4};o.cx=sl.cx;o.cy=sl.cy;o.s=sl.s;o.dim=sl.dim;}
else if(!wide){o.cx=Math.max(o.cx,0.8);o.s*=0.85;o.dim=0.65;}
return o;}
function mixo(a,b,e){var o={};for(var k in a)o[k]=a[k]+(b[k]-a[k])*e;return o;}
var ownMix=0,ownT=0;
function placeAt(j){var id=ids[j];if(id==="own"&&ownMix>0)return mixo(place(j,"own"),place(j,"platform"),ease(ownMix));return place(j,id);}
/* On a phone the scene takes the space above each section's text, when there is room for it. */
function fit(){slots=[];if(!small)return;var hd=document.querySelector(".site-header"),top0=hd?hd.offsetHeight:64;
slides.forEach(function(s,j){var m=s.querySelector(".slide-main"),top=0,el=m;while(el&&el!==s){top+=el.offsetTop;el=el.offsetParent;}var free=top-top0;
slots[j]=free>=140?{cx:0.5,cy:(top0+top)/2/H,s:Math.min(0.36*W,free*0.42)/Math.min(W,H),dim:1}:{cx:0.5,cy:0.26,s:0.3,dim:0.4};});}
function size(){dpr=Math.min(window.devicePixelRatio||1,2);W=cv.clientWidth||window.innerWidth;H=cv.clientHeight||window.innerHeight;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);small=W<760;wide=W>=1080;fit();
IS=wide?46:small?26:36;cardW=W>=1360?320:280;hdr=hdEl?hdEl.offsetHeight:64;textR=mainEl&&!small?mainEl.getBoundingClientRect().right:0;card.style.width=cardW+"px";cardH=0;
appEls.forEach(function(el){el.style.width=el.style.height=IS+"px";});}
/* A point's place in section j's shape; the own section turns from five apps into one platform after a while. */
function pf(z){return clamp(1.15-(z+0.65)/1.3)*1.1;}
function pt(j,i,q){var id=ids[j],s=T[id]||T.intro;
if(id==="own"&&ownMix>0){var e=ease(clamp((ownMix-dl[i]*0.4)/0.6)),P=T.platform,o=T.own;if(e>=1)s=P;else if(e>0){var bu=Math.sin(e*PI)*0.22;
q[0]=o.x[i]+(P.x[i]-o.x[i])*e+ux[i]*bu;q[1]=o.y[i]+(P.y[i]-o.y[i])*e+uy[i]*bu;q[2]=o.z[i]+(P.z[i]-o.z[i])*e+uz[i]*bu;q[3]=e<0.5?o.c[i]:P.c[i];q[4]=1;return q;}}
q[0]=s.x[i];q[1]=s.y[i];q[2]=s.z[i];q[3]=s.c[i];q[4]=id==="proof"?pf(s.z[i]):1;return q;}
var labels=document.createElement("div");labels.className="field-labels";labels.setAttribute("aria-hidden","true");show.insertBefore(labels,cv.nextSibling);
var tags=[],tagKey="",linkAt=0;
function clearTags(){tags.forEach(function(t){var el=t.el;el.style.opacity="0";setTimeout(function(){if(el.parentNode)el.parentNode.removeChild(el);},450);});tags=[];}
/* Names on the scene. Each is tied to a point and drawn where that point lands: pinned with a short line beside a
   moving point, or as a caption under a group of points (off, in shares of the scene's radius). */
function makeTags(id,merged){clearTags();if(!wide)return;var list=[];
if(id==="intro"&&data.globe)list.push({x:0,y:0,z:0,off:1.2,name:data.globe,sub:data.globeSub});
if(id==="own"&&!merged)apps.forEach(function(n,k){var c=ring(k,napps,0.76);list.push({x:c[0],y:c[1],z:0,off:0.23,name:n,sub:data.seat,c:HUES[k%HUES.length]});});
if(id==="own"&&merged)list.push({x:0,y:0,z:0,off:0.86,name:data.platform,sub:data.platformSub});
if(id==="team")(data.roles||[]).forEach(function(n,k){list.push({orbit:[0,1,2,0][k%4],at:[0.3,2.2,4.3,3.5][k%4],name:n,c:[3,4,7,3][k%4]});});
list.forEach(function(t,k){var el=document.createElement("span");el.className="field-tag"+(t.off?" is-cap":"");if(t.c!=null)el.style.setProperty("--c","rgb("+RGB[t.c].join(",")+")");
var b=document.createElement("b");b.textContent=t.name||"";el.appendChild(b);if(t.sub){var s=document.createElement("small");s.textContent=t.sub;el.appendChild(s);}
labels.appendChild(el);t.el=el;t.at0=reduce?0:now+(merged?400:700)+k*90;tags.push(t);});}
var view=null,ry=0,mx=0,my=0,smx=0,smy=0,ptrX=-9999,ptrY=-9999,last=0,raf=0,running=false,now=performance.now(),t0=now;
var qa=[0,0,0,0,0],qb=[0,0,0,0,0],qp=[0,0,0],pr=[0,0,0,0];
var cy1=1,sy1=0,cx1=1,sx1=0,CX=0,CY=0,Rp=1;
function proj(x,y,z,o){var x1=x*cy1-z*sy1,z1=x*sy1+z*cy1,y1=y*cx1-z1*sx1,z2=y*sx1+z1*cx1,p=F/(F+z2);o[0]=CX+x1*Rp*p;o[1]=CY+y1*Rp*p;o[2]=z2;o[3]=p;return o;}
var sprites=RGB.map(function(c){var s=document.createElement("canvas");s.width=s.height=32;var g=s.getContext("2d"),gr=g.createRadialGradient(16,16,0,16,16,16),m=c.join(",");
gr.addColorStop(0,"rgba(255,255,255,0.9)");gr.addColorStop(0.22,"rgba("+m+",0.55)");gr.addColorStop(1,"rgba("+m+",0)");g.fillStyle=gr;g.fillRect(0,0,32,32);return s;});
var bins=[];for(var b0=0;b0<NP*BINS;b0++)bins.push([]);
/* The apps on the globe. Each icon sits on its hub, turning with the globe and fading round the back. One app with a
   screenshot at a time is spotlit with a card beside it; pointing at any icon spotlights it and stops the globe, and a
   click opens its preview. */
var root=document.documentElement,appEls=work.map(function(w,k){var el=document.createElement("span");el.className="field-app";el.style.setProperty("--c","rgb("+RGB[hubs[k].c].join(",")+")");
var im=document.createElement("img");im.src=w.icon;im.alt="";im.decoding="async";el.appendChild(im);labels.appendChild(el);return el;});
function mk(tag,cls,parent){var el=document.createElement(tag);if(cls)el.className=cls;parent.appendChild(el);return el;}
var card=mk("div","field-card",labels),cShot=mk("div","field-card-shot",card),cBody=mk("div","field-card-body",card),cCat=mk("span","field-card-cat",cBody),cName=mk("b","",cBody),cGo=mk("span","field-card-go",cBody);
var ax=new Float32Array(NH),ay=new Float32Array(NH),ar2=new Float32Array(NH),af=new Float32Array(NH),seen=new Float64Array(NH);
var spot=-1,spotAt=0,hov=-1,lastHov=-1,hold=1,live=false,cardK=-1,cardH=0,cardX=0,cardY=0,cardW=300,cardOn=false,swapAt=0,textR=0,hdr=64,IS=46,ptrT=null;
var mainEl=document.querySelector(".slide-cover .slide-main"),hdEl=document.querySelector(".site-header");
/* The card says what the app does, over a real screenshot of it where we can publish one. */
function fill(k){var w=work[k]||{};cardK=k;card.style.setProperty("--c","rgb("+RGB[hubs[k].c].join(",")+")");cCat.textContent=w.cat||"";cName.textContent=w.tagline||"";cGo.textContent=data.open||"";
cShot.className="field-card-shot"+(w.frame==="phone"?" is-phone":"");cShot.textContent="";cShot.hidden=!w.shot;
if(w.shot){var im=document.createElement("img");im.alt="";im.decoding="async";im.src=w.shot;cShot.appendChild(im);}
cardH=0;}
/* Where the card goes: beside the app, on the side away from the text, or above or below it when the app is
   pointed at and there is no room beside it. [left, top, side], side 1 right, -1 left, 0 above or below. */
var cpos=[0,0,0];
function cardAt(k,any){var gap=ar2[k]+22,X=ax[k],Y=ay[k],lo=textR+16,hi=W-16-cardW,ch=cardH||330,l=-1,sd=0,R1=X+gap,L1=X-gap-cardW;
if(X>=CX){if(L1>=lo){l=L1;sd=-1;}else if(R1<=hi){l=R1;sd=1;}}else{if(R1<=hi){l=R1;sd=1;}else if(L1>=lo){l=L1;sd=-1;}}
var top;if(sd)top=Math.max(hdr+12,Math.min(Math.min(H-16,CY+Rp*1.1)-ch,Y-ch/2));
else{if(!any||hi<lo)return null;l=Math.max(lo,Math.min(hi,X-cardW/2));top=Y-gap-ch;if(top<hdr+12){top=Y+gap;if(top+ch>H-8)return null;}}
cpos[0]=l;cpos[1]=top;cpos[2]=sd;return cpos;}
/* The next app to spotlight: the one shown longest ago, from the front of the globe, or failing that from nearer its sides. */
function nextSpot(){var best=-1,bs=1e18;for(var lv=0.85;lv>0.55&&best<0;lv-=0.14)for(var k=0;k<NH;k++){if(af[k]<lv||k===spot||(wide&&(!work[k].shot||!cardAt(k,false))))continue;if(seen[k]<bs){bs=seen[k];best=k;}}return best;}
function near(k,x,y,pad){var dx=x-ax[k],dy=y-ay[k],rr=ar2[k]+pad;return af[k]>=0.3&&dx*dx+dy*dy<=rr*rr;}
function hit(x,y){if(hov>=0&&near(hov,x,y,20))return hov;var best=-1,bz=-1;for(var k=0;k<NH;k++){if(af[k]<0.4||!near(k,x,y,10))continue;if(af[k]>bz){bz=af[k];best=k;}}
if(best<0&&cardOn&&x>=cardX&&x<=cardX+cardW&&y>=cardY&&y<=cardY+cardH)best=cardK;return best;}
function interactive(el){return !!(el&&el.closest&&el.closest("a,button,input,select,textarea,label,summary,dialog,[tabindex]"));}
function showApps(dt,wI){var on=wI>0.02;
for(var k=0;k<appEls.length;k++){var el=appEls[k];if(!on){af[k]=0;if(el.style.opacity!=="0")el.style.opacity="0";continue;}
var h=hubs[k];proj(h.x,h.y,h.z,pr);var front=clamp((0.3-pr[2])/0.8),sc=pr[3]*(0.62+0.38*front)*(live&&k===spot?1.22:1)*(k===hov?1.08:1);
ax[k]=pr[0];ay[k]=pr[1];ar2[k]=IS*sc/2;af[k]=front*wI;
el.style.transform="translate3d("+(pr[0]-IS/2).toFixed(1)+"px,"+(pr[1]-IS/2).toFixed(1)+"px,0) scale("+sc.toFixed(3)+")";el.style.opacity=((0.1+0.9*front)*wI).toFixed(3);el.style.zIndex=String(10+Math.round(front*80));el.classList.toggle("is-spot",live&&k===spot);}
hov=live&&ptrX>-999&&!small&&!interactive(ptrT)&&ptrX>textR?hit(ptrX,ptrY):-1;
if(hov!==lastHov){root.style.cursor=hov>=0?"pointer":"";lastHov=hov;}
hold+=((hov>=0?0:1)-hold)*(reduce?1:1-Math.exp(-dt*(hov>=0?0.02:0.004)));
if(live){if(hov>=0){if(spot!==hov){spot=hov;spotAt=now;seen[spot]=now;}}else if(spot<0||(!reduce&&now-spotAt>3800)||af[spot]<0.5){var nk=nextSpot();if(nk>=0){spot=nk;spotAt=now;seen[nk]=now;}}}
var want=live&&wide&&spot>=0&&af[spot]>(spot===hov?0.25:0.5);
if(want&&cardK!==spot){if(cardOn){cardOn=false;card.classList.remove("is-on");swapAt=now+(reduce?0:300);}if(now>=swapAt)fill(spot);}
if(want&&cardK===spot){if(!cardH)cardH=card.offsetHeight;var cp=cardAt(spot,spot===hov);if(!cp){want=false;spotAt=-1e9;}else{var X=ax[spot],Y=ay[spot],l=cp[0],top=cp[1],sd=cp[2];cardX=l;cardY=top;
card.style.transform="translate3d("+l.toFixed(1)+"px,"+top.toFixed(1)+"px,0)";
if(cardOn){var x0,y0,lx,ly;if(sd){lx=sd>0?l:l+cardW;ly=Math.max(top+18,Math.min(top+cardH-18,Y));x0=X+sd*ar2[spot];y0=Y;}
else{lx=Math.max(l+18,Math.min(l+cardW-18,X));ly=top>Y?top:top+cardH;x0=X;y0=Y+(top>Y?ar2[spot]:-ar2[spot]);}
ctx.strokeStyle=PAL[hubs[spot].c]+"0.75)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(lx,ly);ctx.stroke();
ctx.fillStyle=PAL[hubs[spot].c]+"1)";ctx.beginPath();ctx.arc(lx,ly,2.5,0,TAU);ctx.fill();}}}else want=false;
if(want!==cardOn){cardOn=want;card.classList.toggle("is-on",want);}}
function draw(dt){var t=now,pos=+show.scenePos||0;if(reduce)pos=Math.round(pos);pos=Math.max(0,Math.min(NS-1,pos));
var j0=Math.max(0,Math.min(NS-2,Math.floor(pos))),j1=Math.min(NS-1,j0+1),f=NS<2?0:pos-j0,E=ease(f),d=f<0.5?j0:j1,did=ids[d],settle=clamp(1-Math.abs(f-Math.round(f))*4);
if(ids[j0]!=="own"&&ids[j1]!=="own"){ownMix=0;ownT=0;}else if(did==="own"&&settle>0.9&&!reduce){ownT+=dt;if(ownT>3500)ownMix=Math.min(1,ownMix+dt/1600);}
var merged=did==="own"&&ownMix>=0.5,key=did+(merged?"+":"");if(key!==tagKey){tagKey=key;linkAt=now;makeTags(did,merged);}
if(ids[j0]==="proof"||ids[j1]==="proof")wave(t);if(ids[j0]==="team"||ids[j1]==="team")orbits(t);
var tv=mixo(placeAt(j0),placeAt(j1),E);if(!view)view=tv;var kv=reduce?1:1-Math.exp(-dt*0.008);for(var vk in tv)view[vk]+=(tv[vk]-view[vk])*kv;
ry+=view.spin*dt*0.001*hold;var hw=clamp(1-tv.spin/0.06);if(hw>0){var home=Math.round(ry/TAU)*TAU;ry+=(home-ry)*(reduce?1:1-Math.exp(-dt*0.0025*hw));}
if(!live||ptrX<=textR){smx+=(mx-smx)*(1-Math.exp(-dt*0.003));smy+=(my-smy)*(1-Math.exp(-dt*0.003));}
var rotY=ry+smx*(did==="proof"?0.12:0.35),rotX=view.tilt+smy*0.16;cy1=Math.cos(rotY);sy1=Math.sin(rotY);cx1=Math.cos(rotX);sx1=Math.sin(rotX);
Rp=view.s*Math.min(W,H);CX=view.cx*W;CY=view.cy*H;
var dim=view.dim;
ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
var ma=AMB[ids[j0]]||AMB.intro,mb=AMB[ids[j1]]||ma,amb=[0,1,2].map(function(c){return Math.round(ma[c]+(mb[c]-ma[c])*E);}).join(","),gR=Rp*2.2;
var ga=ctx.createRadialGradient(CX,CY,0,CX,CY,gR);ga.addColorStop(0,"rgba("+amb+","+(0.16*dim).toFixed(3)+")");ga.addColorStop(0.5,"rgba("+amb+","+(0.055*dim).toFixed(3)+")");ga.addColorStop(1,"rgba("+amb+",0)");ctx.fillStyle=ga;ctx.fillRect(CX-gR,CY-gR,gR*2,gR*2);
if(ptrX>-999&&!small){var gl=ctx.createRadialGradient(ptrX,ptrY,0,ptrX,ptrY,260);gl.addColorStop(0,"rgba(96,124,240,0.05)");gl.addColorStop(1,"rgba(96,124,240,0)");ctx.fillStyle=gl;ctx.fillRect(ptrX-260,ptrY-260,520,520);}
ctx.globalCompositeOperation="lighter";
for(var b=0;b<bins.length;b++)bins[b].length=0;
var glow=[],fk=reduce?1:Math.min(1,0.2+(now-t0)/2400);
for(var i=0;i<N;i++){pt(j0,i,qa);var x=qa[0],y=qa[1],z=qa[2],c=qa[3],fa=qa[4];
if(f>0){pt(j1,i,qb);var e=reduce?(f<0.5?0:1):ease(clamp((f-dl[i]*0.4)/0.6));
if(e>=1){x=qb[0];y=qb[1];z=qb[2];c=qb[3];fa=qb[4];}else if(e>0){var bu=Math.sin(e*PI)*0.3;x+=(qb[0]-x)*e+ux[i]*bu;y+=(qb[1]-y)*e+uy[i]*bu;z+=(qb[2]-z)*e+uz[i]*bu;if(e>=0.5)c=qb[3];fa+=(qb[4]-fa)*e;}}
var k2=reduce?1:1-Math.exp(-dt*0.001*rate[i]*fk);px[i]+=(x-px[i])*k2;py[i]+=(y-py[i])*k2;pz[i]+=(z-pz[i])*k2;col[i]=c;
var w=reduce?0:0.006;proj(px[i]+Math.sin(t*0.0011+ph[i])*w,py[i]+Math.cos(t*0.0013+ph[i]*1.7)*w,pz[i],pr);var X=pr[0],Y=pr[1],z2=pr[2];
var dx=X-ptrX,dy=Y-ptrY,d2=dx*dx+dy*dy;if(d2<12100){var dd=Math.sqrt(d2)||1,fr=1-dd/110;fr=fr*fr*34;X+=dx/dd*fr;Y+=dy/dd*fr;}
var al=(0.18+0.82*clamp((1.2-z2)/2.4))*fa;
al*=dim;sx[i]=X;sy[i]=Y;sa[i]=al;
if(al<0.03||X<-20||X>W+20||Y<-20||Y>H+20)continue;
if(sz[i]>2&&al>0.5&&did!=="proof")glow.push(i);
bins[c*BINS+Math.min(BINS-1,(al*BINS)|0)].push(i);}
var lkey=did==="own"?(ownMix>=1?"platform":""):did,pairs=T[lkey]?T[lkey].pairs:[],lv=(reduce?1:clamp((now-linkAt-900)/900))*settle;
if(lv>0.02&&pairs.length){ctx.lineWidth=0.6;ctx.strokeStyle="rgba(150,170,255,"+(0.2*lv*dim).toFixed(3)+")";ctx.beginPath();
var far=Rp*Rp*0.16;for(var l=0;l<pairs.length;l+=2){var a1=pairs[l],a2=pairs[l+1],lx=sx[a1]-sx[a2],ly=sy[a1]-sy[a2];if(sa[a1]<0.35*dim||sa[a2]<0.35*dim||lx*lx+ly*ly>far)continue;ctx.moveTo(sx[a1],sy[a1]);ctx.lineTo(sx[a2],sy[a2]);}ctx.stroke();}
for(var cc=0;cc<NP;cc++)for(var bb=0;bb<BINS;bb++){var list=bins[cc*BINS+bb];if(!list.length)continue;ctx.fillStyle=PAL[cc]+((bb+0.6)/BINS).toFixed(2)+")";
for(var m=0;m<list.length;m++){var n=list[m],s2=sz[n]*(small?0.9:1);ctx.fillRect(sx[n]-s2/2,sy[n]-s2/2,s2,s2);}}
for(var g=0;g<glow.length;g++){var gi=glow[g],gs=11*sa[gi];ctx.globalAlpha=clamp(sa[gi]*0.7);ctx.drawImage(sprites[col[gi]],sx[gi]-gs/2,sy[gi]-gs/2,gs,gs);}
/* The globe's own layer: arcs between the hubs, data travelling along them, and the hubs lighting up as it lands. */
var wI=(ids[j0]==="intro"?1-E:0)+(f>0&&ids[j1]==="intro"?E:0);
if(wI>0.02){ctx.lineWidth=1;for(var ai=0;ai<arcs.length;ai++){var arc=arcs[ai],ca=RGB[hubs[arc.a].c].join(","),cb=RGB[hubs[arc.b].c].join(","),zs=0;ctx.beginPath();
for(var st=0;st<=16;st++){arcAt(arc,st/16,qp);proj(qp[0],qp[1],qp[2],pr);zs+=pr[2];if(st)ctx.lineTo(pr[0],pr[1]);else{ctx.moveTo(pr[0],pr[1]);var x0=pr[0],y0=pr[1];}}
var av=(0.05+0.3*clamp((0.5-zs/17)/1.2))*wI*dim,lg=ctx.createLinearGradient(x0,y0,pr[0],pr[1]);lg.addColorStop(0,"rgba("+ca+","+av.toFixed(3)+")");lg.addColorStop(1,"rgba("+cb+","+av.toFixed(3)+")");ctx.strokeStyle=lg;ctx.stroke();}
if(!reduce)for(var pi=0;pi<packets.length;pi++){var pk=packets[pi],pu=(now-pk.t0)/pk.dur;if(pu<0)continue;var ar=arcs[pk.arc];if(!ar){spawn(pk,now);continue;}
var dest=pk.dir>0?ar.b:ar.a;if(pu>=1){hubs[dest].pulse=1;spawn(pk,now);continue;}
for(var tr=3;tr>=0;tr--){var uu=pu-tr*0.035;if(uu<0)continue;arcAt(ar,pk.dir>0?uu:1-uu,qp);proj(qp[0],qp[1],qp[2],pr);var pv=clamp((0.6-pr[2])/1.1)*wI*dim;if(pv<0.03)continue;
if(tr){ctx.globalAlpha=pv*(0.5-tr*0.12);ctx.fillStyle=PAL[hubs[dest].c]+"1)";ctx.fillRect(pr[0]-1,pr[1]-1,2,2);}else{var ps=10*pr[3];ctx.globalAlpha=pv;ctx.drawImage(sprites[hubs[dest].c],pr[0]-ps/2,pr[1]-ps/2,ps,ps);}}}
for(var hi=0;hi<NH;hi++){var hb=hubs[hi];proj(hb.x,hb.y,hb.z,pr);var hv=(0.25+0.75*clamp((0.5-pr[2])/1.1))*wI*dim,hs=IS*1.6*(1+0.25*hb.pulse+(hi===spot&&live?0.25:0))*pr[3];ctx.globalAlpha=clamp(hv*(0.3+0.3*hb.pulse));ctx.drawImage(sprites[hb.c],pr[0]-hs/2,pr[1]-hs/2,hs,hs);
hb.pulse*=reduce?0:Math.exp(-dt*0.004);}}
ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
live=did==="intro"&&settle>0.6&&wI>0.5;showApps(dt,wI);
for(var q=0;q<tags.length;q++){var tg=tags[q],x=tg.x,y=tg.y,z=tg.z;if(tg.orbit!=null){var o=orbitAt(tg.orbit,tg.at+t*speed(tg.orbit));x=o[0];y=o[1];z=o[2];}
proj(x,y,z,pr);var X=pr[0],Y=pr[1],vis=1;
if(tg.off)Y+=tg.off*Rp;else vis=clamp((0.12-pr[2])*3)*clamp((X-(CX-1.02*Rp))/(0.3*Rp));
vis*=settle;var on=now>=tg.at0&&vis>0.04,left=!tg.off&&X+200>W-24;
tg.el.classList.toggle("is-left",left);tg.el.classList.toggle("is-lit",tg.hub!=null&&hubs[tg.hub].pulse>0.45);
tg.el.style.transform="translate3d("+X.toFixed(1)+"px,"+Y.toFixed(1)+"px,0)";tg.el.style.opacity=on?(0.3+0.7*vis).toFixed(2):"0";
if(on&&!tg.off){ctx.strokeStyle=tg.c!=null?PAL[tg.c]+(0.9*vis).toFixed(2)+")":"rgba(210,222,255,"+(0.8*vis).toFixed(2)+")";ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(X,Y,3.5,0,TAU);ctx.stroke();}}}
function paint(){now=performance.now();draw(0);}
function loop(ts){raf=0;if(!running)return;var dt=last?Math.min(64,ts-last):16;last=ts;now=ts;draw(dt);raf=requestAnimationFrame(loop);}
function start(){if(running||reduce||document.hidden)return;running=true;last=0;raf=requestAnimationFrame(loop);}
function stop(){running=false;if(raf)cancelAnimationFrame(raf);raf=0;}
/* Over the globe the scene stops following the pointer, so an app stays where the visitor is reaching for it. */
window.addEventListener("pointermove",function(e){if(e.pointerType==="touch")return;mx=e.clientX/W*2-1;my=e.clientY/H*2-1;ptrX=e.clientX;ptrY=e.clientY;ptrT=e.target;if(reduce&&!raf)raf=requestAnimationFrame(function(){raf=0;paint();});},{passive:true});
document.addEventListener("click",function(e){if(e.defaultPrevented||e.button||!live||document.querySelector("dialog[open]")||interactive(e.target))return;var k=hit(e.clientX,e.clientY),w=work[k];if(!w)return;
var d=document.getElementById("app-sheet");if(d&&d.openApp&&d.openApp(w.slug,appEls[k].querySelector("img")))return;location.href="/work/"+w.slug;});
/* The screenshots load once the page has, so a card never opens on an empty frame. */
window.addEventListener("load",function(){if(!wide)return;work.forEach(function(w){if(w.shot){var im=new Image();im.decoding="async";im.src=w.shot;}});});
window.addEventListener("mouseout",function(e){if(!e.relatedTarget){ptrX=ptrY=-9999;mx=my=0;}});
function refit(){size();tagKey="";if(reduce)paint();}
window.addEventListener("resize",refit);window.addEventListener("load",refit);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(refit);
document.addEventListener("visibilitychange",function(){if(document.hidden)stop();else start();});
if(reduce)show.addEventListener("scenemove",paint);
size();if(reduce)paint();else start();
})();`;

/** Slide 1: what we do, over a turning sphere of the parts of a business. */
/** The cover's list of what we do, in short: [service key, label]. Each links to that service on /services. */
const COVER_BUILD = [
  ["web_app", "Platforms & portals"],
  ["website", "Websites"],
  ["advertising", "Advertising"],
  ["automation", "Automations"],
  ["mobile_app", "Mobile apps"],
  ["dashboard", "Dashboards"],
  ["elearning", "Training"],
  ["ai_tool", "AI tools"],
  ["small_job", "Small fixes"],
] as const;


function CoverSlide() {
  return (
    <Slide id="intro" class="slide-cover">
      <div class="wrap slide-body">
        <div class="slide-main">
          <p class="kicker">For agencies, small businesses and nonprofits</p>
          <h1>
            <Words text="Custom software for your business" />
          </h1>
          <p class="lead">
            Get scheduling, paperwork and billing out of spreadsheets and into one system you own. Need a better website, more calls or one
            thing fixed? We do that too.
          </p>
          <div class="hero-actions">
            <a href="/start" class="btn">
              Start a project
            </a>
            <a href="/start?type=process_audit" class="btn btn-ghost">
              Book a process review
            </a>
          </div>
          <div class="cover-build">
            <p>We can help with</p>
            <ul>
              {COVER_BUILD.map(([key, label]) => (
                <li>
                  <a href={`/services#${key}`}>
                    <Glyph d={SERVICE_GLYPHS[key]} />
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <a href="#own" class="scroll-cue">
        <span>Scroll</span>
        <i aria-hidden="true" />
      </a>
    </Slide>
  );
}

/** Slide 2: owning one platform against renting a stack of per-seat apps, while the scene merges the apps into one. */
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
                <li>Every new hire raises the bill</li>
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

/** Slide 3: the work, as figures that count up and a home screen of the apps. */
function ProofSlide({ email, bookingUrl }: { email: string; bookingUrl: string }) {
  const proof = PROOF.filter((p) => portfolioBySlug(p.slug)?.numbers?.includes(p.source));
  return (
    <Slide id="proof">
      <div class="wrap slide-body proof-grid">
        <div class="slide-main">
          <Kicker id="proof" />
          <h2>
            <Words text="Apps we’ve built" />
          </h2>
          <p class="lead">Made for agencies, consultants and small teams. Tap an app to see the problem it solved.</p>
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

/** Slide 4: how an engagement runs, beside three orbits round one centre. */
function TeamSlide() {
  return (
    <Slide id="team">
      <div class="wrap slide-body">
        <div class="slide-main">
          <Kicker id="team" />
          <h2>
            <Words text="A full team on your project" />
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

/** Slide 5: the close, with the site’s small print (the page footer is hidden while the show runs). */
function CloseSlide({ email, business, owner }: { email: string; business: string; owner: string }) {
  return (
    <Slide id="talk" class="slide-close">
      <div class="wrap slide-body">
        <div class="slide-main close-head">
          <Kicker id="talk" />
          <h2>
            <Words text="What’s slowing you down?" />
          </h2>
          <p class="lead">
            Tell us in plain words. Notes, a sketch or a task that eats your week is enough. You’ll get a brief, a timeline and a quote within two
            business days.
          </p>
          <div class="cta-actions">
            <a href="/start" class="btn">
              Start a project
            </a>
            <a href="/start?type=process_audit" class="btn btn-ghost">
              Book a process review
            </a>
          </div>
        </div>
      </div>
      <div class="wrap">
        <p class="close-base">
          <span>
            © {new Date().getUTCFullYear()} {business} · {owner}
          </span>
          <span class="close-links">
            <a href={`mailto:${email}`}>{email}</a>
            <a href="/portal/login">Client portal</a>
          </span>
        </p>
      </div>
    </Slide>
  );
}

/**
 * The apps on the opening globe: everything we’ve built that has an icon. Each card says what the app does, not its
 * name, over a real screenshot of it where we can publish one.
 */
const GLOBE_WORK = PORTFOLIO.filter((p) => p.icon).map((p) => {
  const shot = p.shots?.[0];
  return { slug: p.slug, cat: p.category, tagline: p.tagline, icon: p.icon, shot: shot?.src, frame: shot?.frame };
});

/** What the scene names: the apps on the globe, the rented apps and the team’s roles. */
const FIELD_DATA = JSON.stringify({
  work: GLOBE_WORK,
  open: "Click to see the problem it solved",
  apps: RENTED.map((app) => app.name),
  seat: `${SEATS} seats, billed monthly`,
  globe: "Apps we’ve built",
  globeSub: "Point at any app to see what it does",
  platform: "Your platform",
  platformSub: "One login, one database",
  roles: ["Strategy", "Design", "Build", "Testing"],
});

publicRoutes.get("/", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout meta={meta(c, `${s.business_name} — ${s.owner_name}`, s.tagline)} htmlClass="home-dark">
      <div class="show" id="show">
        <CoverSlide />
        <OwnSlide />
        <ProofSlide email={s.contact_email} bookingUrl={s.booking_url} />
        <TeamSlide />
        <CloseSlide email={s.contact_email} business={s.business_name} owner={s.owner_name} />
        <canvas class="show-canvas" aria-hidden="true" data-field={FIELD_DATA} />
      </div>
      <script>{raw(SHOW_JS)}</script>
      <script>{raw(FIELD_JS)}</script>
    </SiteLayout>,
  );
});

/* ---------------- Work ---------------- */

publicRoutes.get("/work", (c) => {
  const categories = [...new Set(PORTFOLIO.map((p) => p.category))];
  const picked = categories.find((cat) => cat === c.req.query("type"));
  // The filter leaves cards out rather than dropping them, so it can sort them in place afterwards.
  const left = (p: (typeof PORTFOLIO)[number]) => Boolean(picked) && p.category !== picked;
  const groups = [
    { title: "For teams and businesses", items: PORTFOLIO.filter((p) => !p.everyday) },
    { title: "For everyday life", items: PORTFOLIO.filter((p) => p.everyday) },
  ].filter((g) => g.items.length > 0);
  return c.html(
    <SiteLayout meta={meta(c, "Work", "Problems we’ve solved for businesses and teams: the problem, what we built, and the results.")}>
      <PageBand
        scene="skyline"
        eyebrow="Work"
        title="Problems, solved"
        lead="What was slowing each team down, and what we built to fix it."
        foot={
          <div class="band-apps" data-rise="0">
            <AppStats class="band-stats" />
            <div class="band-icons" aria-hidden="true">
              {PORTFOLIO.filter((p) => p.icon)
                .slice(0, 8)
                .map((p) => (
                  <img src={p.icon ?? ""} alt="" width="48" height="48" />
                ))}
            </div>
          </div>
        }
      />
      {!picked && (
        <section class="section section-first">
          <div class="wrap">
            <SectionHead eyebrow="Featured" title="Selected projects" intro="The problem each one started with, and what we built." />
            <WorkFeature />
          </div>
        </section>
      )}
      <section class={picked ? "section section-first" : "section section-tint"} id="all">
        <div class="wrap">
          <SectionHead eyebrow="Portfolio" title="All projects" />
          {categories.length > 1 && (
            <nav class="chips chip-filter work-filter" aria-label="Filter by type">
              <a href="/work" class={picked ? "chip chip-quiet" : "chip"} data-type="" aria-current={picked ? undefined : "page"}>
                All <small>{PORTFOLIO.length}</small>
              </a>
              {categories.map((cat) => (
                <a
                  href={`/work?type=${encodeURIComponent(cat)}`}
                  class={picked === cat ? "chip" : "chip chip-quiet"}
                  data-type={cat}
                  aria-current={picked === cat ? "page" : undefined}
                >
                  {cat} <small>{PORTFOLIO.filter((p) => p.category === cat).length}</small>
                </a>
              ))}
            </nav>
          )}
          {groups.map((g) => (
            <div class="work-group" hidden={g.items.every(left)}>
              <h3 class="work-group-title">{g.title}</h3>
              <div class="work-grid">
                {g.items.map((item) => (
                  <WorkCard item={item} headingLevel={3} hidden={left(item)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <CtaBand />
      <script>{raw(WORK_JS)}</script>
      <script>{raw(MOTION_JS)}</script>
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
        <section class="page-band case-band">
          <div class="band-main">
            <canvas class="band-scene" data-scene="skyline" aria-hidden="true" />
            <div class="wrap page-band-grid">
              <div class="page-band-copy">
                <a href="/work" class="link-back">
                  ← All work
                </a>
                <p class="case-name">
                  {item.icon && <img class="case-icon" src={item.icon} alt="" />}
                  <span>
                    {item.name}
                    <small>
                      {item.category} · {item.status} · {item.year}
                    </small>
                  </span>
                </p>
                <h1 class="case-h1">{item.outcome}</h1>
                <p class="lead">{item.tagline}</p>
              </div>
            </div>
          </div>
        </section>
        <section class="wrap case-art" data-rise="0">
          <WorkMedia item={item} eager />
        </section>
        {item.numbers && item.numbers.length > 0 && (
          <section class="wrap">
            <ul class="stats">
              {item.numbers.map((n) => {
                const m = n.match(/^([~$]?[\d,.]+\+?)[\s-]+(.+)$/);
                return m ? (
                  <li class="stat">
                    <strong data-count>{m[1]}</strong>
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
      <script>{raw(MOTION_JS)}</script>
    </SiteLayout>,
  );
});

/* ---------------- Process ---------------- */

publicRoutes.get("/process", (c) => {
  return c.html(
    <SiteLayout meta={meta(c, "Process", "How a project runs: a discovery call, a written brief, a plan with dates, a quote by phase, then build, launch and upkeep.")}>
      <PageBand
        scene="order"
        eyebrow="Process"
        title="How it works"
        lead="Five steps from first call to launch. You’ll always know what’s next."
        foot={
          <ul class="band-facts">
            <li data-rise="0">
              <strong>One team</strong> on your project from start to finish
            </li>
            <li data-rise="1">
              <strong>2 days</strong> to your brief, plan and quote
            </li>
            <li data-rise="2">
              <strong>Fixed prices</strong> paid as each phase starts
            </li>
          </ul>
        }
      />
      <section class="section section-first">
        <div class="wrap plan-grid">
          <ol class="process">
            {PROCESS.map(([title, body, get], i) => (
              <li>
                <span class="step-icon" aria-hidden="true">
                  <Glyph d={STEP_GLYPHS[i] ?? GLYPHS.process} />
                </span>
                <div>
                  <span class="step">Step {i + 1}</span>
                  <h2 class="h3">{title}</h2>
                  <p class="muted">{body}</p>
                  <p class="step-get">
                    <span>You get</span> {get}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <div class="plan-visual">
            <ExampleProposal />
          </div>
        </div>
      </section>
      <section class="section section-tint">
        <div class="wrap">
          <SectionHead eyebrow="Your part" title="What we need from you" intro="We do the work around your schedule." />
          <ol class="needs">
            {NEEDS.map(([title, body]) => (
              <li>
                <h3>{title}</h3>
                <p class="muted">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section class="section">
        <div class="wrap faq-grid">
          <h2 data-rise="0">Common questions</h2>
          <div class="faq">
            {QUESTIONS.map(([question, answer], i) => (
              <details name="faq" open={i === 0} data-rise={String(i)}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <CtaBand scene="skyline" />
      <script>{raw(PROCESS_JS)}</script>
      <script>{raw(MOTION_JS)}</script>
    </SiteLayout>,
  );
});

/* ---------------- Services ---------------- */

/** What moves on Services. The group names stay pinned under the header, with the group on screen underlined; each
 *  part of the page rises in once as it's reached (MOTION_JS); and the bill counts seats for the team size on its slider.
 *  Without it everything simply shows. Reduced motion keeps the bar and the slider. */
const SERVICES_JS = `(function(){
var root=document.documentElement,reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function all(s,el){return [].slice.call((el||document).querySelectorAll(s));}
/* The pinned bar. A group is the one on screen once its rule passes just under the bar. */
(function(){
var bar=document.querySelector(".group-bar"),header=document.querySelector(".site-header"),row=bar&&bar.querySelector(".group-bar-row");if(!row||!header)return;
var links=all("a",row),sets=links.map(function(a){return document.getElementById(a.getAttribute("href").slice(1));}),line=row.querySelector("i"),cur=-1,queued=false;
function under(){var a=links[cur];line.style.width=a.offsetWidth+"px";line.style.transform="translateX("+a.offsetLeft+"px)";}
function frame(){queued=false;var hh=header.offsetHeight,bh=bar.offsetHeight,k=0;
bar.classList.toggle("is-stuck",bar.getBoundingClientRect().top<=hh+1);
sets.forEach(function(s,j){if(s.getBoundingClientRect().top<=hh+bh+64)k=j;});
if(k===cur)return;cur=k;links.forEach(function(a,j){if(j===k)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current");});
sets.forEach(function(s,j){s.classList.toggle("is-now",j===k);});under();
if(row.scrollWidth>row.clientWidth)row.scrollTo({left:links[k].offsetLeft-(row.clientWidth-links[k].offsetWidth)/2,behavior:reduce?"auto":"smooth"});}
function queue(){if(!queued){queued=true;requestAnimationFrame(frame);}}
function measure(){root.style.setProperty("--header-h",header.offsetHeight+"px");root.style.setProperty("--bar-h",bar.offsetHeight+"px");frame();under();}
window.addEventListener("scroll",queue,{passive:true});window.addEventListener("resize",measure);window.addEventListener("load",measure);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(measure);
measure();
})();
/* The bill, for any size of team. It runs up from one person the first time it comes into view. */
var runBill=function(){};
(function(){
var box=document.querySelector(".own-size");if(!box)return;
var input=box.querySelector("input"),num=box.querySelector(".own-size-n"),seats=all("[data-seats]"),total=document.querySelector("[data-total]"),people=document.querySelector("[data-people]"),max=+input.max,touched=false;
function show(n){num.textContent=n;seats.forEach(function(el){el.textContent=n+(n===1?" seat":" seats");});total.textContent=n*seats.length;people.textContent=n+(n===1?" person":" people");input.style.setProperty("--f",((n-1)/(max-1)*100).toFixed(2)+"%");}
input.addEventListener("input",function(){touched=true;show(+input.value);});
box.hidden=false;show(+input.value);
runBill=function(){var end=+input.value,t0=0;if(touched)return;
function step(ts){if(touched)return;if(!t0)t0=ts;var p=Math.min(1,(ts-t0)/1500),n=Math.max(1,Math.round(end*(1-Math.pow(1-p,3))));input.value=n;show(n);if(p<1)requestAnimationFrame(step);}
requestAnimationFrame(step);};
})();
var rent=document.querySelector(".own-rent");if(rent)rent.addEventListener("risen",function(){runBill();});
})();`;

publicRoutes.get("/services", (c) => {
  const s = c.get("settings");
  return c.html(
    <SiteLayout
      meta={meta(c, "Services", "The problems we solve for agencies and small teams, from one-off fixes, websites and advertising to custom platforms, apps and automations.")}
    >
      <PageBand
        scene="waves"
        eyebrow="Services"
        title="Better ways to run your business"
        lead="Find the problem that costs you the most time. We’ll solve it, from a full system to a single repair, and you’ll have the price before work begins."
        aside={
          <div class="band-card">
            <h2 class="h3">Not sure what to fix first?</h2>
            <p>Walk us through a normal week. You’ll get a list of what to fix first, and how much time each one should give you back.</p>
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
            title="Every part of your business"
            intro="Common problems and how we solve them. Choose one to get started."
          />
        </div>
        <nav class="group-bar" aria-label="Jump to a part of the business">
          <div class="wrap">
            <div class="group-bar-row">
              {PLAY_GROUPS.map((g) => (
                <a href={`#group-${g.key}`}>{g.name}</a>
              ))}
              <i aria-hidden="true" />
            </div>
          </div>
        </nav>
        <div class="wrap">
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
          <SectionHead eyebrow="How we help" title="What we can do for you" intro="You may need one of these, or several working together." />
          <ServiceCards />
        </div>
      </section>
      <OwnItSection />
      <section class="section section-tint">
        <div class="wrap two-col">
          <div>
            <p class="eyebrow">Pricing</p>
            <h2>Clear pricing from the start</h2>
            <p class="muted">
              You see the full price before any work starts. A small job is one price. A bigger project is split into phases, and you pay for
              each one as it starts, so you’re never paying far ahead and you can stop at the end of any phase.
            </p>
            {s.show_prices && (
              <p class="muted">
                Most estimates are based on {formatMoney(s.hourly_rate_cents)}/hour of focused work, rounded into clean phase prices. Small sites often land
                in the low thousands; custom apps vary with scope.
              </p>
            )}
          </div>
          <ul class="checks checks-big">
            <li>You check the plan in writing before we quote</li>
            <li>You know what happens when, with real dates</li>
            <li>You can ask for a round of changes in every phase</li>
            <li>You own it, with no fee per person</li>
            <li>You pay online, by card or bank</li>
          </ul>
        </div>
      </section>
      <section class="section">
        <div class="wrap">
          <SectionHead
            eyebrow="After launch"
            title="Care plans"
            intro="You get it finished, tested and in your name. If you’d like someone on call for changes and new features, pick a monthly plan. Cancel anytime."
          />
          <TierCards showPrices={s.show_prices} tiers={s.maintenance_tiers} />
        </div>
      </section>
      <CtaBand />
      <script>{raw(SERVICES_JS)}</script>
      <script>{raw(MOTION_JS)}</script>
    </SiteLayout>,
  );
});

/* ---------------- Start a project: create a portal account and send the brief ---------------- */

/** What someone can ask for: the services, plus two for when they're not sure. The labels sit on small tiles, so they're short. */
const START_CHOICES: QuizChoice[] = [
  ...SERVICES.map((s) => ({ value: s.key, label: s.key === "web_app" ? "Platforms" : s.name, note: s.want, glyph: SERVICE_GLYPHS[s.key] ?? GLYPHS.services })),
  { value: "process_audit", label: "Process review", note: "Find out what to fix first", glyph: SERVICE_GLYPHS.process_audit ?? GLYPHS.services },
  { value: "other", label: "Something else", note: "Tell us about it", glyph: "M12 5v14M5 12h14" },
  { value: "unsure", label: "Not sure yet", note: "We’ll help you work it out", glyph: "M9 9a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8v.5M12 17.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" },
];

function StartPage({ c, ...quiz }: { c: Context<AppEnv>; values: Record<string, string>; type?: string; business?: string; error?: any; errorStep?: QuizStep }) {
  const s = c.get("settings");
  return (
    <SiteLayout
      meta={meta(c, "Start a project", "Tell us what you need in eight short questions. You’ll get a plan, a timeline and a price.", quiz.error ? { noindex: true } : {})}
    >
      <StartQuiz
        {...quiz}
        verify={emailConfigured(c.env)}
        choices={START_CHOICES}
        contact={
          <p>
            Prefer email? <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
            {s.booking_url && (
              <>
                {" "}
                or <a href={s.booking_url}>book a call</a>
              </>
            )}
            . Already a client? <a href="/portal/login">Sign in</a>.
          </p>
        }
      />
      <section class="section section-first" id="next">
        <div class="wrap">
          <SectionHead eyebrow="After you send it" title="What happens next" intro="You’ll hear from us within two business days." />
          <ol class="next-steps">
            <li>
              <h3>We talk for 30 minutes</h3>
              <p>We go over your answers together and fill in what’s missing.</p>
            </li>
            <li>
              <h3>You get a plan and a price</h3>
              <p>What we’ll build, when each part will be ready and a fixed price for each phase.</p>
            </li>
            <li>
              <h3>You follow it in your portal</h3>
              <p>See progress, pay invoices, send requests and invite your team, all in one place.</p>
            </li>
          </ol>
        </div>
      </section>
    </SiteLayout>
  );
}

publicRoutes.get("/start", (c) => {
  const types = projectTypes(c.req.query("type"));
  const business = c.req.query("business");
  if (c.get("clientUser")) return c.redirect(`/portal/projects/new${types.length ? `?type=${types[0]}` : ""}`, 303);
  return c.html(<StartPage c={c} values={{}} type={types.join(",") || undefined} business={isBusiness(business) ? business : undefined} />);
});

publicRoutes.post("/start", async (c) => {
  if (!sameOrigin(c)) return c.text("Cross-site request blocked.", 403);
  if (c.get("clientUser")) return c.redirect("/portal/projects/new", 303);
  const body = await c.req.parseBody({ all: true });
  const all = (k: string, by: string) => [body[k] ?? []].flat().filter((x) => typeof x === "string").join(by).slice(0, 10000);
  const values: Record<string, string> = { ...formValues(body), type: all("type", ","), need: all("need", "\n") };

  // Honeypot: bots fill every field. Pretend it worked.
  if (values.company_url) return c.redirect("/start/thanks", 303);
  delete values.company_url;

  const db = c.env.DB;
  const s = c.get("settings");
  const verify = emailConfigured(c.env);
  const email = normalizeEmail(values.email ?? "");
  const loginLink = `/portal/login?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/portal/projects/new")}`;
  const answers = foldAnswers(values);
  let error: any;
  let errorStep: QuizStep = "email";
  if (!answers.needs && (answers.details ?? "").length < 10) {
    error = "Please choose what you need, or tell us in a few words.";
    errorStep = "details";
  } else if (!values.name) {
    error = "Please add your name.";
    errorStep = "name";
  } else if (!email || !isEmail(email)) error = "Please add a valid email.";
  else if (!verify && (await emailTaken(db, email)))
    error = (
      <>
        There’s already a portal account for {email}. <a href={loginLink}>Sign in</a> to start a new project.
      </>
    );

  const details = { ...answers, email } as SignupDetails;
  if (!error && verify) {
    // Nothing is created until they confirm the email: then the account and project are made (lib/signin.ts).
    const sent = await sendSignupConfirmation(c, details);
    if (sent === "sent") return c.redirect(`/portal/check?for=signup&email=${encodeURIComponent(email)}`, 303);
    if (sent === "limited") error = "We’ve sent several emails to that address in the last hour. Use the newest one, or try again later.";
    else if (await emailTaken(db, email))
      error = (
        <>
          We couldn’t send the confirmation email just now. Try again in a minute, or write to <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>.
        </>
      );
    // Otherwise email failed for a new address: don't lose the lead, make the account now (below).
  }

  if (error) return c.html(<StartPage c={c} values={values} error={error} errorStep={errorStep} />, 422);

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
            We’ll read it closely and reply within two business days with a few questions and times to talk. In the meantime, have a look at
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

/** The opening of a post as plain text: no headings, list marks or link addresses. */
function excerpt(markdown: string, max: number): string {
  const text = markdown
    .replace(/^\s*#.*$/gm, "")
    .replace(/^\s*(?:[-*>]|\d+\.)\s+/gm, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clampText(text, max);
}

publicRoutes.get("/insights", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM content WHERE status = 'published' AND kind IN ('case_study', 'article') AND slug IS NOT NULL ORDER BY published_at DESC LIMIT 50",
  ).all<Content>();
  const posts = results ?? [];
  return c.html(
    <SiteLayout meta={meta(c, "Insights", "Work out what repeated work costs your business, and read short guides on websites, software and automation.")}>
      <PageBand scene="bars" eyebrow="Insights" title="Practical advice for owners" lead="Find out what repeated work is costing you, and what to do about it." />
      <section class="section section-first" id="cost">
        <div class="wrap">
          <SectionHead eyebrow="Calculator" title="What is repeated work costing you?" intro="Think of one task your team does by hand, and set the numbers." />
          <CostCalculator />
        </div>
      </section>
      <section class="section section-tint" id="guides">
        <div class="wrap">
          <SectionHead eyebrow="Reading" title={posts.length > 0 ? "Case studies and guides" : "Short guides"} intro="Each one takes a couple of minutes." />
          <div class="post-list">
            {posts.map((p) => (
              <PostCard
                href={`/insights/${p.slug}`}
                kind={p.kind === "case_study" ? "Case study" : "Article"}
                title={p.title}
                summary={excerpt(p.body, 140)}
                art={p.kind === "case_study" ? "bars" : "waves"}
                note={formatDate(p.published_at, "long")}
              />
            ))}
            {GUIDES.map((g) => (
              <PostCard href={`/insights/${g.slug}`} kind="Guide" title={g.title} summary={g.summary} art={g.art} note={readingNote(g.body)} />
            ))}
          </div>
        </div>
      </section>
      <CtaBand scene="skyline" />
      <script>{raw(CALC_JS)}</script>
      <script>{raw(MOTION_JS)}</script>
    </SiteLayout>,
  );
});

publicRoutes.get("/insights/:slug", async (c) => {
  const slug = c.req.param("slug");
  const post = await c.env.DB.prepare("SELECT * FROM content WHERE slug = ? AND status = 'published'").bind(slug).first<Content>();
  const guide = post ? undefined : guideBySlug(slug);
  const page = post
    ? { title: post.title, body: post.body, kind: post.kind === "case_study" ? "Case study" : "Article", note: formatDate(post.published_at, "long"), lead: "" }
    : guide && { title: guide.title, body: guide.body, kind: "Guide", note: readingNote(guide.body), lead: guide.summary };
  if (!page) return c.notFound();
  const more = GUIDES.filter((g) => g.slug !== slug).slice(0, 3);
  return c.html(
    <SiteLayout meta={meta(c, page.title, page.lead || excerpt(page.body, 160), { type: "article" })}>
      <article>
        <PageBand scene="waves" eyebrow={`${page.kind} · ${page.note}`} title={page.title} lead={page.lead} />
        <div class="wrap narrow prose">
          <div dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }} />
          <p class="post-back">
            <a href="/insights#guides">← All guides</a>
          </p>
        </div>
      </article>
      <section class="section section-tint">
        <div class="wrap">
          <SectionHead eyebrow="Reading" title="More guides" />
          <div class="post-list">
            {more.map((g) => (
              <PostCard href={`/insights/${g.slug}`} kind="Guide" title={g.title} summary={g.summary} art={g.art} note={readingNote(g.body)} />
            ))}
          </div>
        </div>
      </section>
      <CtaBand scene="skyline" />
      <script>{raw(MOTION_JS)}</script>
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
    ...GUIDES.map((g) => `/insights/${g.slug}`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${base}${u}</loc></url>`)
    .join("\n")}\n</urlset>\n`;
  return c.body(xml, 200, { "Content-Type": "application/xml; charset=utf-8" });
});
