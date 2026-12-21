/**
 * Drawn screens for the apps on the home page's globe: the inside of each app we've built that has no
 * publishable screenshot, and a few apps we could build for a business. Every one uses sample data only.
 * Each sits in a <template id="mock-SLUG"> that the globe's card copies in when that app is spotlit.
 */

/** Apps we could build, shown on the globe beside the ones we have built. type is the /start project type. The
 * globe names no app: each card says what the app does. */
export const CONCEPTS = [
  {
    slug: "idea-shifts",
    cat: "Scheduling",
    tagline: "Drag shifts onto the week and see gaps before they happen",
    type: "web_app",
    glyph: "M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M7 12h4v3H7z",
  },
  {
    slug: "idea-portal",
    cat: "Web app",
    tagline: "Clients sign in to see progress, files and invoices in one place",
    type: "web_app",
    glyph: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  },
  {
    slug: "idea-budget",
    cat: "Dashboard",
    tagline: "Spend against budget for every project, updated every day",
    type: "dashboard",
    glyph: "M5 20v-9M10 20V5M15 20v-6M20 20V8M3 20h18",
  },
  {
    slug: "idea-hours",
    cat: "Automation",
    tagline: "Timesheets in, approvals in between, payroll out on time",
    type: "automation",
    glyph: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  },
  {
    slug: "idea-hiring",
    cat: "Web app",
    tagline: "Every applicant from applied to hired on one board",
    type: "web_app",
    glyph: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 14a6 6 0 0 1 4 6",
  },
] as const;

function Win({ title, side, on, children }: { title: string; side?: string[]; on?: number; children: any }) {
  return (
    <div class="mk">
      <div class="mk-win">
        <div class="mk-top">
          <i />
          <i />
          <i />
          <span>{title}</span>
        </div>
        <div class="mk-app">
          {side && (
            <div class="mk-side">
              {side.map((s, k) => (k === 0 ? <b>{s}</b> : <span class={k === on ? "is-on" : undefined}>{s}</span>))}
            </div>
          )}
          <div class="mk-main">{children}</div>
        </div>
      </div>
    </div>
  );
}

function Phone({ left, right, children }: { left: [string, string]; right: [string, string]; children: any }) {
  return (
    <div class="mk is-phone">
      <div class="mk-phone">
        <div class="mk-screen">{children}</div>
      </div>
      <p class="mk-float is-left">
        <b>{left[0]}</b>
        <small>{left[1]}</small>
      </p>
      <p class="mk-float is-right">
        <b>{right[0]}</b>
        <small>{right[1]}</small>
      </p>
    </div>
  );
}

function Head({ title, note, chip }: { title: string; note?: string; chip?: string }) {
  return (
    <div class="mk-h">
      <b>{title}</b>
      {note && <small>{note}</small>}
      {chip && <em>{chip}</em>}
    </div>
  );
}

function Kpis({ items }: { items: [string, string, string?][] }) {
  return (
    <div class="mk-kpis" style={`--n:${items.length}`}>
      {items.map(([label, value, delta]) => (
        <div>
          <small>{label}</small>
          <b>{value}</b>
          {delta && <em>{delta}</em>}
        </div>
      ))}
    </div>
  );
}

const Bar = ({ v }: { v: number }) => (
  <span class="mk-prog">
    <i style={`--v:${v}%`} />
  </span>
);

const MOCKS: Record<string, () => any> = {
  iby: () => (
    <Phone left={["12 days", "Habit streak"]} right={["Grocery list", "14 items from this week"]}>
      <div class="mk-h">
        <b>Today</b>
        <small>Thursday</small>
      </div>
      <div class="mk-rings">
        {[
          [67, "2/3", "Meals"],
          [80, "45m", "Train"],
          [60, "3/5", "Habits"],
        ].map(([v, n, l]) => (
          <span class="mk-ring-wrap">
            <span class="mk-ring" style={`--v:${v}`}>
              <b>{n}</b>
            </span>
            <small>{l}</small>
          </span>
        ))}
      </div>
      <div class="mk-card">
        <b>Push day</b>
        <small>Set 3 of 4 · Bench press</small>
        <Bar v={68} />
      </div>
      <div class="mk-card">
        <b>Dinner</b>
        <small>Salmon rice bowl · 38g protein</small>
      </div>
      <p class="mk-bubble">Coach: add a protein snack after training.</p>
    </Phone>
  ),

  "ez-reader": () => (
    <Win title="Reader">
      <Head title="Chapter 4 · Choices" note="12 min left" chip="Listen" />
      <div class="mk-read">
        <p>
          Every choice has a price beyond money. An hour spent on one task is an hour taken from the next best thing,
          and that loss is the <mark>opportunity cost</mark> of the choice.
        </p>
        <p class="mk-lines">
          <i style="--w:96%" />
          <i style="--w:88%" />
          <i style="--w:92%" />
          <i style="--w:60%" />
        </p>
        <div class="mk-pop">
          <b>Explain</b>
          <small>What you give up when you pick one option over another.</small>
          <span>
            <em>Define</em>
            <em>Quiz me</em>
            <em>Save</em>
          </span>
        </div>
      </div>
    </Win>
  ),

  "status-reporting": () => (
    <Win title="Weekly status" side={["Reports", "My week", "Review", "Portfolio", "History"]} on={2}>
      <Head title="Manager review" note="Week 12" chip="6 submitted" />
      <div class="mk-rows">
        <div class="mk-hd">
          <span>Project</span>
          <span>Status</span>
          <span>Review</span>
        </div>
        {[
          ["Data migration", "ok", "On track", "Approved"],
          ["Grant portal", "info", "Needs input", "Waiting"],
          ["Training rollout", "ok", "On track", "Approved"],
          ["Vendor onboarding", "bad", "Behind", "Returned"],
        ].map(([n, c, s, r]) => (
          <div>
            <span>{n}</span>
            <i class={`mk-chip ${c}`}>{s}</i>
            <span>{r}</span>
          </div>
        ))}
      </div>
    </Win>
  ),

  "vitaltouch-field": () => (
    <Win title="Referral pipeline" side={["Outreach", "Pipeline", "Visits", "Sources", "Reports"]} on={1}>
      <Kpis items={[["Visits", "38", "+6"], ["Referrals", "11", "+3"], ["Starts", "6"], ["Billed hours", "412"]]} />
      <div class="mk-rows">
        {[
          ["RM", "Riverside Medical", "4 referrals", "Visit today"],
          ["LR", "Lakeview Rehab", "3 referrals", "Follow up Tue"],
          ["MS", "Maple Senior Living", "2 referrals", "First call"],
        ].map(([a, n, r, s]) => (
          <div>
            <i class="mk-av">{a}</i>
            <span>{n}</span>
            <span>{r}</span>
            <i class="mk-chip info">{s}</i>
          </div>
        ))}
      </div>
    </Win>
  ),

  "vitaltouch-website": () => (
    <Win title="Home care website">
      <div class="mk-site">
        <div class="mk-nav">
          <b>Home Care</b>
          <span>Services</span>
          <span>Guides</span>
          <span>Careers</span>
          <em>Request care</em>
        </div>
        <div class="mk-hero">
          <div>
            <b>Home care across Chicagoland</b>
            <small>Help at home for seniors and families, in every town we serve.</small>
            <span class="mk-btn">Check your options</span>
          </div>
          <i class="mk-photo" />
        </div>
        <div class="mk-tiles">
          <span>Care guides</span>
          <span>Find free help</span>
          <span>Join our team</span>
        </div>
      </div>
    </Win>
  ),

  ringleader: () => (
    <Phone left={["Alarm", "2 min before"]} right={["2 calendars", "Work and personal"]}>
      <div class="mk-h">
        <b>Today</b>
        <small>4 meetings</small>
      </div>
      <div class="mk-next">
        <small>Up next · in 8 min</small>
        <b>Team standup</b>
        <span class="mk-btn">Join</span>
      </div>
      {[
        ["9:58", "Team standup", true],
        ["1:28", "Client review", true],
        ["3:00", "Budget sync", false],
      ].map(([t, n, on]) => (
        <div class={on ? "mk-alarm" : "mk-alarm is-off"}>
          <b>{t}</b>
          <small>{on ? n : `${n} · declined`}</small>
          <i class="mk-toggle" />
        </div>
      ))}
    </Phone>
  ),

  "ez-voter": () => (
    <Phone left={["6 of 9", "Races picked"]} right={["Wallet pass", "Picks and polling place"]}>
      <div class="mk-h">
        <b>Your ballot</b>
      </div>
      <Bar v={67} />
      {[
        ["U.S. House", "District 5", "Picked"],
        ["State Senate", "District 12", "Picked"],
        ["Measure A", "Parks funding", "Read"],
        ["County Board", "Seat 3", "Open"],
      ].map(([r, d, s]) => (
        <div class="mk-card is-row">
          <span>
            <b>{r}</b>
            <small>{d}</small>
          </span>
          <i class={s === "Picked" ? "mk-chip ok" : "mk-chip"}>{s}</i>
        </div>
      ))}
      <span class="mk-btn is-dark">Add to Wallet</span>
    </Phone>
  ),

  ledger: () => (
    <Win title="Finances" side={["Finances", "Overview", "Forecast", "Rules", "Review"]} on={1}>
      <Kpis items={[["Cash runway", "14 mo", "+2 mo"], ["Monthly burn", "$2,140"], ["Saved", "18%"]]} />
      <div class="mk-card">
        <small>Balance and forecast</small>
        <svg class="mk-line" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
          <path class="a" d="M0 24 L12 21 L24 22 L36 17 L48 18 L60 13 L60 30 L0 30Z" />
          <path class="s" d="M0 24 L12 21 L24 22 L36 17 L48 18 L60 13" />
          <path class="s f" d="M60 13 L72 11 L84 9 L100 6" />
        </svg>
      </div>
    </Win>
  ),

  "training-library": () => (
    <Win title="Training">
      <div class="mk-h">
        <b>Add a case note</b>
        <small>Step 3 of 8</small>
        <em>Case worker</em>
      </div>
      <Bar v={38} />
      <div class="mk-split">
        <div class="mk-inner">
          <span class="mk-lines">
            <i style="--w:70%" />
            <i style="--w:90%" />
            <i style="--w:80%" />
          </span>
          <span class="mk-btn is-pulse">Save case note</span>
        </div>
        <ul class="mk-check">
          <li class="is-done">Open the case</li>
          <li class="is-done">Write the note</li>
          <li>Save and close</li>
        </ul>
      </div>
    </Win>
  ),

  "idea-shifts": () => (
    <Win title="Schedule">
      <Head title="Week of March 9" chip="1 open shift" />
      <div class="mk-cal">
        <span />
        {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
          <b>{d}</b>
        ))}
        {[
          ["AR", ["7a–3p", "7a–3p", "", "7a–3p", "7a–3p"]],
          ["JC", ["", "3p–11p", "3p–11p", "3p–11p", ""]],
          ["MO", ["3p–11p", "", "open", "", "3p–11p"]],
          ["KD", ["11p–7a", "11p–7a", "11p–7a", "", "11p–7a"]],
        ].map(([who, days], r) => (
          <>
            <span>
              <i class="mk-av">{who}</i>
            </span>
            {(days as string[]).map((d) =>
              d === "open" ? <i class="open">Open</i> : d ? <i style={`--k:${r}`}>{d}</i> : <i class="off" />,
            )}
          </>
        ))}
      </div>
    </Win>
  ),

  "idea-portal": () => (
    <Win title="Client portal" side={["Portal", "Overview", "Files", "Invoices", "Messages"]} on={1}>
      <div class="mk-card">
        <span class="mk-row">
          <b>Website rebuild</b>
          <small>Phase 2 of 3</small>
        </span>
        <Bar v={64} />
      </div>
      <div class="mk-rows">
        {[
          ["Brand guide.pdf", "Shared Mon", "", ""],
          ["Sitemap v2", "Needs your review", "info", "Review"],
          ["Invoice 0042", "Phase 2", "ok", "Paid"],
        ].map(([n, s, c, chip]) => (
          <div>
            <span>{n}</span>
            <span>{s}</span>
            {chip && <i class={`mk-chip ${c}`}>{chip}</i>}
          </div>
        ))}
      </div>
    </Win>
  ),

  "idea-budget": () => (
    <Win title="Budgets" side={["Budgets", "Overview", "Projects", "Vendors", "Reports"]} on={1}>
      <Kpis items={[["Spent", "62%", "of budget"], ["Forecast", "On target"], ["Projects", "8"]]} />
      <div class="mk-card">
        <small>Budget and actual by project</small>
        <div class="mk-bars">
          {[
            [90, 70, "Outreach"],
            [70, 64, "Training"],
            [100, 82, "IT"],
            [60, 30, "Facilities"],
            [80, 58, "Events"],
          ].map(([b, a, n]) => (
            <span>
              <i class="is-ghost" style={`--h:${b}%`} />
              <i style={`--h:${a}%`} />
              <small>{n}</small>
            </span>
          ))}
        </div>
      </div>
    </Win>
  ),

  "idea-hours": () => (
    <Win title="Timesheets">
      <Head title="Timesheets" note="Pay period ending Friday" chip="Send to payroll" />
      <div class="mk-rows">
        <div class="mk-hd">
          <span>Name</span>
          <span>Hours</span>
          <span>Status</span>
        </div>
        {[
          ["AR", "A. Rivera", "38.5", "ok", "Approved"],
          ["JC", "J. Chen", "41.0", "info", "Overtime"],
          ["MO", "M. Okafor", "36.0", "", "Waiting"],
          ["KD", "K. Diaz", "40.0", "ok", "Approved"],
        ].map(([a, n, h, c, s]) => (
          <div>
            <i class="mk-av">{a}</i>
            <span>{n}</span>
            <span>{h}</span>
            <i class={`mk-chip ${c}`}>{s}</i>
          </div>
        ))}
      </div>
    </Win>
  ),

  "idea-hiring": () => (
    <Win title="Hiring">
      <Head title="Open roles" note="3 roles" chip="Post a role" />
      <div class="mk-cols">
        {[
          ["Applied", [["TS", "T. Soto", "Caregiver"], ["LB", "L. Brooks", "Caregiver"], ["RP", "R. Patel", "Coordinator"]]],
          ["Interview", [["NW", "N. Wong", "Coordinator"], ["EH", "E. Hill", "Caregiver"]]],
          ["Offer", [["DM", "D. Moore", "Nurse"]]],
          ["Hired", [["AK", "A. Khan", "Caregiver"]]],
        ].map(([col, people]) => (
          <div>
            <h6>
              {col}
              <span>{people.length}</span>
            </h6>
            {(people as string[][]).map(([a, n, role]) => (
              <p>
                <i class="mk-av">{a}</i>
                <span>
                  {n}
                  <small>{role}</small>
                </span>
              </p>
            ))}
          </div>
        ))}
      </div>
    </Win>
  ),
};

/** True when the globe has a drawn screen for this app. */
export const hasMock = (slug: string) => slug in MOCKS;

/** The drawn screens, each in a template the globe's card copies from. */
export function MockTemplates() {
  return (
    <>
      {Object.entries(MOCKS).map(([slug, Mock]) => (
        <template id={`mock-${slug}`}>
          <Mock />
        </template>
      ))}
    </>
  );
}
