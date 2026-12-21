import type { ProjectType } from "../lib/requirements";

/*
 * Problems we solve ("plays"), across every part of a business: winning work,
 * serving customers, day-to-day operations, people, money, oversight and growth.
 * `proof` names a similar past project, when there is one. The public site never
 * names it, because every build is designed around the client and shouldn't read
 * as a copy of another.
 *
 * The home page leads with HELPS: six broad ways we help, from the client's side,
 * each drawing on a few of these plays. Services lists every play by group.
 * Admin → Marketing → Plays shows all of them, with the signs that a prospect
 * needs one and a pitch line for outreach.
 */

export const PLAY_GROUPS = [
  { key: "sales", name: "Sales", intro: "Win more of the work you're already chasing." },
  { key: "customers", name: "Customers", intro: "Make it easy to book, buy and keep in touch." },
  { key: "operations", name: "Operations", intro: "Less copying, fewer workarounds, tools that fit." },
  { key: "people", name: "People", intro: "Hire, schedule and train without the juggling." },
  { key: "money", name: "Money", intro: "Know where the money is, and get paid on time." },
  { key: "oversight", name: "Oversight", intro: "See how things are going without building a report." },
  { key: "growth", name: "Growth", intro: "New ways to earn from what you already know and do." },
] as const;

export type PlayGroup = (typeof PLAY_GROUPS)[number]["key"];

export interface Play {
  key: string;
  /** The part of the business it belongs to. */
  group: PlayGroup;
  /** Short name of the area of work, 1-3 words. */
  area: string;
  /** The problem as a client would name it, 2-4 words. */
  problem: string;
  /** The kind of project that usually fixes it (preselected on Start a project). */
  service: ProjectType;
  /** How it works before: the slow, manual version. */
  before: string;
  /** What we'd build, in eight words or fewer: the whole line on a problem card. */
  after: string;
  /** A similar past project (portfolio slug), for outreach; not shown on the public site. */
  proof?: string;
  /** True when AI does part of the work. */
  ai: boolean;
  /** What to look for in a prospect that says this would help them. */
  signs: string[];
  /** Kinds of businesses it suits. */
  fits: string;
  /** One sentence for outreach, written to the prospect. */
  pitch: string;
  /** Words in prospect notes that suggest this play. */
  keywords: string[];

}

export const PLAYS: Play[] = [
  /* ---------- Sales ---------- */
  {
    key: "followups",
    group: "sales",
    area: "Follow-ups",
    problem: "Leads going cold",
    service: "automation",
    before: "Business cards and inquiries wait days for a reply, then go quiet",
    after: "Follow-ups drafted for you, sent when you approve",
    proof: "please-follow-up",
    ai: true,
    signs: [
      "They go to events, conferences or trade shows",
      "Website inquiries wait days for a reply",
      "Sales live in one person's inbox",
    ],
    fits: "Consultants, agencies, B2B services, real estate, anyone who networks",
    pitch: "Every lead could get a follow-up drafted from your notes the same day, with a nudge when someone goes quiet.",
    keywords: ["leads", "sales", "events", "networking", "conference", "follow up", "follow-up", "inquiries", "pipeline"],
  },
  {
    key: "quotes",
    group: "sales",
    area: "Quotes & estimates",
    problem: "Slow quotes",
    service: "web_app",
    before: "Estimates rebuilt in Word from scratch and sent days after the visit",
    after: "Quotes from your price list, signed online",
    ai: false,
    signs: [
      "Quotes or estimates built in Word or Excel",
      "Days between a site visit and the quote",
      "No record of which quotes turned into jobs",
    ],
    fits: "Contractors and trades, agencies, event and creative businesses",
    pitch: "Your quotes could go out the same day, built from your own price list, and get accepted and paid online.",
    keywords: ["quote", "quotes", "estimate", "estimates", "bid", "bids", "proposal", "proposals"],
  },
  {
    key: "referrals",
    group: "sales",
    area: "Referral tracking",
    problem: "Outreach you can't measure",
    service: "web_app",
    before: "Visits and calls never tied to the business they bring in",
    after: "Every visit traced to the business it brings",
    proof: "vitaltouch-field",
    ai: true,
    signs: [
      "Outreach reps or business development staff",
      "Referrals tracked in a spreadsheet",
      "No clear view of which relationships bring in revenue",
    ],
    fits: "Home care and healthcare, staffing, B2B services",
    pitch: "You could see which visits and relationships actually turn into referrals and revenue.",
    keywords: ["referral", "referrals", "outreach", "reps", "marketers", "business development", "crm", "relationships"],
  },

  /* ---------- Customers ---------- */
  {
    key: "updates",
    group: "customers",
    area: "Client updates",
    problem: "Customers chasing updates",
    service: "web_app",
    before: "The same “where are we on this?” calls and emails every week",
    after: "A portal that answers before they ask",
    proof: "program-dashboards",
    ai: false,
    signs: [
      "Clients call or email to ask where things stand",
      "Updates sent by hand from a spreadsheet",
      "Staff time lost to check-in calls",
    ],
    fits: "Agencies, consultants, contractors, law and accounting firms",
    pitch: "Your clients could see where their work stands any time, without calling or emailing to ask.",
    keywords: ["portal", "client portal", "client updates", "customer updates", "status page", "check-ins", "check-in calls"],
  },
  {
    key: "booking",
    group: "customers",
    area: "Booking",
    problem: "Booking by phone tag",
    service: "web_app",
    before: "Appointments set over calls and texts, and no-shows nobody saw coming",
    after: "Online booking with automatic text reminders",
    ai: false,
    signs: ["Bookings only by phone or email", "Frequent no-shows or double bookings", "Staff calendars kept separately"],
    fits: "Clinics, salons and studios, home services, tutors, consultants",
    pitch: "Customers could book themselves online and get a reminder by text, so fewer appointments slip.",
    keywords: ["booking", "bookings", "appointment", "appointments", "no-shows", "reservations", "calendar"],
  },
  {
    key: "intake",
    group: "customers",
    area: "Paperwork & intake",
    problem: "Paperwork typed twice",
    service: "web_app",
    before: "PDF forms, re-typing and chasing signatures",
    after: "Online forms that fill in the record",
    proof: "vitaltouch-ops",
    ai: false,
    signs: [
      "Downloadable PDF forms on their website",
      "Staff re-type form answers into another system",
      "Signatures collected on paper or by email",
    ],
    fits: "Home care and clinics, nonprofits, property managers, schools, contractors",
    pitch: "Your intake forms could fill in your records, collect signatures and file themselves, so nobody types anything twice.",
    keywords: ["form", "forms", "pdf", "paperwork", "intake", "signature", "onboarding", "application"],
  },

  {
    key: "presence",
    group: "customers",
    area: "Domains & search",
    problem: "Different details everywhere",
    service: "website",
    before: "Old web addresses, mixed email domains and listings that disagree about hours and services",
    after: "Site, listings and AI answers kept in step",
    ai: false,
    signs: [
      "More than one website, or old domains still live",
      "Staff email on personal or mixed domains",
      "The website, Google and directories show different hours or services",
    ],
    fits: "Any local business, clinic, nonprofit or firm that people search for",
    pitch: "Your site, email and listings could all sit on one domain and say the same thing, so search engines and AI assistants describe you correctly.",
    keywords: ["seo", "aeo", "domain", "domains", "listings", "google business", "directories", "ai search", "search engines"],
  },

  /* ---------- Operations ---------- */
  {
    key: "connected",
    group: "operations",
    area: "Connected tools",
    problem: "Tools that don't talk",
    service: "automation",
    before: "The same customer or order typed into the CRM, the spreadsheet and the invoice",
    after: "Enter it once, updated everywhere",
    proof: "war-room",
    ai: false,
    signs: ["Data copied between apps by hand", "Spreadsheets used as glue between systems", "Records that don't match from one tool to the next"],
    fits: "Any business running on several off-the-shelf tools",
    pitch: "The tools you already pay for could share their data, so nothing gets typed in twice.",
    keywords: ["integration", "integrations", "sync", "api", "double entry", "copy and paste", "copy paste", "zapier", "disconnected"],
  },
  {
    key: "outgrown",
    group: "operations",
    area: "Custom platform",
    problem: "Subscriptions piling up",
    service: "web_app",
    before: "Five apps that each do part of the job, billed per person every month",
    after: "One platform you own, with no per-seat fees",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Several subscriptions that overlap", "Spreadsheets filling the gaps between tools", "Paying per seat for features nobody uses"],
    fits: "Growing businesses whose way of working no longer fits off-the-shelf software",
    pitch: "Your scattered subscriptions could become one platform built around how your team works. You'd own it, so the cost stops growing with every hire.",
    keywords: ["subscriptions", "subscription", "per seat", "licenses", "saas", "outgrown", "workarounds", "notion", "airtable", "legacy", "custom software", "platform"],
  },
  {
    key: "meetings",
    group: "operations",
    area: "Meetings to tasks",
    problem: "Meetings without follow-through",
    service: "automation",
    before: "Decisions live in someone's notes",
    after: "Notes turned into tasks with owners and dates",
    proof: "war-room",
    ai: true,
    signs: [
      "A calendar full of recurring meetings",
      "Tasks tracked in spreadsheets, email or memory",
      "Things fall through between meetings",
    ],
    fits: "Project teams, nonprofits, agencies, operations teams",
    pitch: "Your meeting notes could turn into a task list with owners and due dates before the meeting ends.",
    keywords: ["meetings", "tasks", "project", "smartsheet", "action items", "deadlines", "team"],
  },

  {
    key: "cleanup",
    group: "operations",
    area: "Clean data",
    problem: "Duplicates in every list",
    service: "automation",
    before: "The same customer entered three times, half-filled fields and nobody sure which copy is right",
    after: "One clean list that stays that way",
    ai: false,
    signs: [
      "Several spreadsheets of the same customers or clients",
      "Mailings that reach one person twice",
      "Reports nobody trusts because the data is messy",
    ],
    fits: "Teams that grew on spreadsheets: nonprofits, agencies, clinics, sales teams",
    pitch: "Your lists could become one clean record per customer, with checks that keep new mistakes out.",
    keywords: ["duplicates", "duplicate", "clean up", "cleanup", "messy data", "data quality", "merge"],
  },

  /* ---------- People ---------- */
  {
    key: "shifts",
    group: "people",
    area: "Scheduling",
    problem: "Shifts in group texts",
    service: "web_app",
    before: "Shifts and coverage worked out in group texts and spreadsheets",
    after: "One shared schedule that flags gaps early",
    ai: false,
    signs: ["Shifts planned in spreadsheets or group chats", "Last-minute call-outs leave gaps", "Managers don't know who's available"],
    fits: "Home care and healthcare, restaurants, retail, cleaning and field crews",
    pitch: "Your schedule could show who's available, handle swaps and flag a coverage gap before it turns into a scramble.",
    keywords: ["shift", "shifts", "schedule", "scheduling", "coverage", "call-outs", "rota", "availability", "staffing"],
  },
  {
    key: "hiring",
    group: "people",
    area: "Hiring",
    problem: "Hiring in your inbox",
    service: "web_app",
    before: "Applications, interviews and offer letters scattered across email",
    after: "One pipeline from application to signed offer",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Applications arrive by email or on paper", "No record of where each candidate stands", "Offer letters signed on paper"],
    fits: "Anyone hiring often: care agencies, restaurants, retail, trades",
    pitch: "Applicants could move from application to signed offer in one place, with no email thread to dig through.",
    keywords: ["hiring", "recruiting", "applicants", "candidates", "interviews", "offer letters", "job posting"],
  },
  {
    key: "training",
    group: "people",
    area: "Training",
    problem: "Out-of-date training",
    service: "elearning",
    before: "Slide decks and binders that lag behind how the work is done now, and weeks of shadowing",
    after: "Role-based courses that stay current, with tracking",
    proof: "training-library",
    ai: false,
    signs: [
      "A move to a new system or software",
      "High turnover or seasonal hiring",
      "One person everyone goes to with questions",
    ],
    fits: "Agencies, clinics, nonprofits, retail and service teams",
    pitch: "New staff could learn your systems from step-by-step trainings for their role, without pulling someone off their work.",
    keywords: ["training", "onboarding", "new hires", "turnover", "new system", "how-to", "sop", "procedures"],
  },

  /* ---------- Money ---------- */
  {
    key: "spending",
    group: "money",
    area: "Budgets & cash flow",
    problem: "Spending seen too late",
    service: "dashboard",
    before: "You find out you're over budget after the month closes",
    after: "Budget against actual, updated as you spend",
    proof: "ledger",
    ai: false,
    signs: ["A budget spreadsheet updated once a month", "Surprises at month or quarter end", "No forecast beyond the next payroll"],
    fits: "Small businesses, grant-funded nonprofits, multi-location teams",
    pitch: "You could see spending against budget as it happens, with your cash runway and a few what-if plans.",
    keywords: ["budget", "budgets", "spending", "expenses", "cash flow", "cashflow", "runway", "forecast", "forecasting"],
  },
  {
    key: "billing",
    group: "money",
    area: "Billing",
    problem: "Manual billing",
    service: "automation",
    before: "Invoices typed into QuickBooks by hand",
    after: "Invoices that sync to QuickBooks on their own",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Invoices built in Word or a spreadsheet", "Someone re-enters billing into QuickBooks", "Late or missed invoices"],
    fits: "Service businesses that bill by visit, hour or project",
    pitch: "Your invoices could go straight from your records into QuickBooks without anyone re-typing them.",
    keywords: ["billing", "invoice", "invoices", "quickbooks", "accounting", "payments", "bookkeeping"],
  },
  {
    key: "timesheets",
    group: "money",
    area: "Timesheets & payroll",
    problem: "Timesheets by hand",
    service: "automation",
    before: "Hours collected from paper and texts, then re-typed into payroll",
    after: "Hours logged once, ready for payroll",
    ai: false,
    signs: ["Paper or spreadsheet timesheets", "Someone re-enters hours into payroll", "Pay errors and disputes about hours"],
    fits: "Hourly teams: care agencies, field crews, restaurants, staffing",
    pitch: "Hours could be logged once and flow into payroll and billing, with nothing added up by hand.",
    keywords: ["payroll", "timesheet", "timesheets", "hours worked", "overtime", "time tracking", "clock in", "wages"],
  },

  /* ---------- Oversight ---------- */
  {
    key: "reporting",
    group: "oversight",
    area: "Reporting",
    problem: "Reports rebuilt by hand",
    service: "dashboard",
    before: "Hours every week copying numbers into decks and spreadsheets",
    after: "Dashboards that update themselves",
    proof: "program-dashboards",
    ai: false,
    signs: [
      "Weekly or monthly reports put together by hand",
      "Leaders keep asking where things stand",
      "The same numbers live in several spreadsheets",
    ],
    fits: "Program teams, grant-funded nonprofits, multi-location businesses",
    pitch: "The report you rebuild every week could update itself, with a private link for each person who needs it.",
    keywords: ["report", "reports", "reporting", "dashboard", "metrics", "kpi", "spreadsheet", "excel", "funders", "grant"],
  },
  {
    key: "status",
    group: "oversight",
    area: "Weekly updates",
    problem: "Status chasing",
    service: "web_app",
    before: "Managers spend Fridays collecting updates by email",
    after: "Updates collected and rolled up for you",
    proof: "status-reporting",
    ai: true,
    signs: ["Managers collect status by email", "Directors have no view across projects", "Monthly summaries written from scratch"],
    fits: "Consulting firms, project offices, departments with many projects",
    pitch: "Weekly updates could collect themselves and roll up into the view your directors want, with the monthly summary drafted for you.",
    keywords: ["status", "updates", "weekly", "portfolio", "directors", "managers", "projects", "consulting"],
  },
  {
    key: "reminders",
    group: "oversight",
    area: "Reminders & compliance",
    problem: "Missed renewals",
    service: "automation",
    before: "Renewals and expiring documents tracked from memory",
    after: "Automatic reminders before anything lapses",
    proof: "vitaltouch-ops",
    ai: false,
    signs: [
      "Licenses, certifications or authorizations that expire",
      "Audits or inspections",
      "Someone whose job is chasing paperwork",
    ],
    fits: "Healthcare and home care, childcare, contractors, transportation",
    pitch: "Expiring licenses and documents could flag themselves weeks ahead, instead of turning up at audit.",
    keywords: ["compliance", "audit", "license", "licenses", "certification", "expire", "renewal", "inspection", "state"],
  },

  {
    key: "policies",
    group: "oversight",
    area: "Policies",
    problem: "Policy changes nobody sees",
    service: "web_app",
    before: "A handbook sent once a year, with no record of who has read it",
    after: "Sent once, signed by everyone, tracked by name",
    ai: false,
    signs: [
      "Policies live in a shared drive or a binder",
      "Acknowledgments signed on paper, if at all",
      "Audits mean digging for proof of training",
    ],
    fits: "Care agencies, clinics, schools, nonprofits and other regulated teams",
    pitch: "Every policy change could reach each person, get signed and show you who still hasn't.",
    keywords: ["policy", "policies", "handbook", "acknowledgment", "acknowledgement", "sign-off", "audit"],
  },

  /* ---------- Growth ---------- */
  {
    key: "courses",
    group: "growth",
    area: "Courses & memberships",
    problem: "Know-how you could sell",
    service: "elearning",
    before: "Your expertise lives in your head and your calendar, one session at a time",
    after: "A paid course built from what you know",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["They teach the same thing over and over", "Workshops or coaching sold one to one", "An audience that keeps asking for more"],
    fits: "Consultants, coaches, trainers, associations, specialists",
    pitch: "What you teach one client at a time could become a course people pay to join.",
    keywords: ["course", "courses", "coaching", "workshop", "workshops", "membership", "teach", "curriculum"],
  },
  {
    key: "regulars",
    group: "growth",
    area: "Customer app",
    problem: "Customers who drift away",
    service: "mobile_app",
    before: "Customers find you once, then forget you",
    after: "Your own app for booking, rewards and news",
    ai: false,
    signs: ["Lots of one-time customers", "Loyalty kept on punch cards", "Updates sent by mass email"],
    fits: "Gyms and studios, restaurants and cafes, shops, clubs and memberships",
    pitch: "Your regulars could have your app on their phone, to book, order and come back more often.",
    keywords: ["loyalty", "rewards", "repeat customers", "retention", "regulars", "punch card", "mobile app"],
  },
  {
    key: "online",
    group: "growth",
    area: "Selling online",
    problem: "Earning only when open",
    service: "website",
    before: "Sales only happen in person or over the phone",
    after: "An online store that sells around the clock",
    ai: false,
    signs: ["No way to buy or pay online", "Orders taken by phone or email", "Products or services that could be sold as packages or subscriptions"],
    fits: "Shops, makers, food businesses, service providers with packages",
    pitch: "Customers could order and pay online any time, not only when someone picks up the phone.",
    keywords: ["online store", "ecommerce", "e-commerce", "shop", "orders", "sell online", "online orders"],
  },
];

/** One way we help, as the client would put it: shown on the home page beside a short before and after. */
export interface Help {
  key: string;
  /** What the client gets, as a short phrase. */
  title: string;
  /** How, in a few words. */
  line: string;
  /** Where they are now. */
  today: string;
  /** What we do about it. */
  help: string;
  /** The project type Start a project opens with. */
  service: ProjectType;
  /** The plays it draws on. */
  plays: string[];
}

export const HELPS: Help[] = [
  {
    key: "audit",
    title: "Stay ready for an audit",
    line: "Policies, training and renewals kept current and on record",
    today: "Policies, certifications and training records are spread across folders, inboxes and binders.",
    help: "We bring them into one place that sends updates, collects sign-offs and reminds people before anything expires.",
    service: "web_app",
    plays: ["policies", "reminders", "training"],
  },
  {
    key: "onboard",
    title: "Bring new people up to speed",
    line: "Onboarding and training that run without you",
    today: "Every new hire means the same forms, the same questions and weeks of shadowing.",
    help: "We set up onboarding and training for each role, so new people learn how you work without pulling others off theirs.",
    service: "elearning",
    plays: ["training", "hiring"],
  },
  {
    key: "hours",
    title: "Get hours back every week",
    line: "Less re-typing, chasing and paper",
    today: "Details get typed into several tools, and paperwork gets chased by email.",
    help: "We move your forms online and connect your tools, so information is entered once and goes where it's needed.",
    service: "automation",
    plays: ["intake", "connected", "timesheets"],
  },
  {
    key: "numbers",
    title: "Trust your numbers",
    line: "Clean records and reports that stay current",
    today: "Reports are rebuilt by hand from lists that don't agree.",
    help: "We clean up your records and build dashboards that keep themselves up to date.",
    service: "dashboard",
    plays: ["cleanup", "reporting", "spending"],
  },
  {
    key: "found",
    title: "Be found and described correctly",
    line: "Your site, listings and AI answers in step",
    today: "Your website, email, listings and AI answers each say something a little different about you.",
    help: "We bring everything onto one domain and keep the details consistent, so search engines and AI assistants get you right.",
    service: "website",
    plays: ["presence"],
  },
  {
    key: "grow",
    title: "Grow without adding admin",
    line: "Software that takes on the extra work",
    today: "More customers usually means more admin, more subscriptions and more people to manage it all.",
    help: "We build software around how you already work, so you can take on more without the overhead growing with it.",
    service: "web_app",
    plays: ["outgrown", "updates", "booking"],
  },
];

export function playByKey(key: string): Play | undefined {
  return PLAYS.find((p) => p.key === key);
}

/** The play whose keywords best match free text about a prospect; the first play when nothing matches. */
export function suggestPlay(text: string): Play {
  const lower = text.toLowerCase();
  const has = (k: string) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower);
  let best = PLAYS[0];
  let bestScore = 0;
  for (const play of PLAYS) {
    const score = play.keywords.filter(has).length;
    if (score > bestScore) {
      best = play;
      bestScore = score;
    }
  }
  return best;
}
