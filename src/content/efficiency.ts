import type { ProjectType } from "../lib/requirements";

/*
 * Problems we solve ("plays"), across every part of a business: winning work,
 * serving customers, day-to-day operations, people, money, oversight and growth.
 * `proof` names a similar past project, when there is one. It's for outreach and
 * the admin Plays tab only: the public site doesn't show it, because every build
 * is designed around the client and shouldn't read as a copy of another.
 *
 * The home page leads with the featured problems; Services lists them all by group.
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
  /** The same problem as an item on someone's to-do list. */
  chore: string;
  /** Two or three words for how it's handled once the fix is in. */
  handled: string;
  /** The kind of project that usually fixes it (preselected on Start a project). */
  service: ProjectType;
  /** How it works before: the slow, manual version. */
  before: string;
  /** How it works after. */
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
  /** Shown on the home page: one from each of six groups. */
  featured?: boolean;
}

export const PLAYS: Play[] = [
  /* ---------- Sales ---------- */
  {
    key: "followups",
    group: "sales",
    area: "Follow-ups",
    problem: "Leads going cold",
    chore: "Follow up with last week's leads",
    handled: "Drafted for you",
    service: "automation",
    before: "Business cards and inquiries wait days for a reply, then go quiet",
    after: "A follow-up drafted from your notes for every lead, sent once you approve it, with replies tracked",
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
    featured: true,
  },
  {
    key: "quotes",
    group: "sales",
    area: "Quotes & estimates",
    problem: "Slow quotes",
    chore: "Write up the quote from Tuesday's visit",
    handled: "Sent same day",
    service: "web_app",
    before: "Estimates rebuilt in Word from scratch and sent days after the visit",
    after: "Quotes built from your own price list in minutes, then accepted, signed and paid online",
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
    chore: "Log the reps' referral visits",
    handled: "Traced for you",
    service: "web_app",
    before: "Visits and calls never tied to the business they bring in",
    after: "Every relationship traced from first visit to referrals and revenue",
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
    chore: "Answer “any update?” for the fifth time",
    handled: "The portal answers",
    service: "web_app",
    before: "The same “where are we on this?” calls and emails every week",
    after: "A client portal or private status page that answers before they ask",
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
    featured: true,
  },
  {
    key: "booking",
    group: "customers",
    area: "Booking",
    problem: "Booking by phone tag",
    chore: "Confirm tomorrow's appointments",
    handled: "Reminders sent",
    service: "web_app",
    before: "Appointments set over calls and texts, and no-shows nobody saw coming",
    after: "Online booking with text reminders, and one calendar the whole team can see",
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
    chore: "Re-type this week's intake forms",
    handled: "Files itself",
    service: "web_app",
    before: "PDF forms, re-typing and chasing signatures",
    after: "Online forms that fill the record, get signed and file themselves",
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

  /* ---------- Operations ---------- */
  {
    key: "connected",
    group: "operations",
    area: "Connected tools",
    problem: "Tools that don't talk",
    chore: "Copy new orders into three systems",
    handled: "Synced everywhere",
    service: "automation",
    before: "The same customer or order typed into the CRM, the spreadsheet and the invoice",
    after: "Your tools connected, so one entry updates everywhere it's needed",
    proof: "war-room",
    ai: false,
    signs: ["Data copied between apps by hand", "Spreadsheets used as glue between systems", "Records that don't match from one tool to the next"],
    fits: "Any business running on several off-the-shelf tools",
    pitch: "The tools you already pay for could share their data, so nothing gets typed in twice.",
    keywords: ["integration", "integrations", "sync", "api", "double entry", "copy and paste", "copy paste", "zapier", "disconnected"],
    featured: true,
  },
  {
    key: "outgrown",
    group: "operations",
    area: "Custom platform",
    problem: "Software you've outgrown",
    chore: "Work around the software again",
    handled: "One platform",
    service: "web_app",
    before: "Five subscriptions that each do part of the job, held together with workarounds",
    after: "One platform built around how your team actually works, and you own it",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Several subscriptions that overlap", "Spreadsheets filling the gaps between tools", "Paying per seat for features nobody uses"],
    fits: "Growing businesses whose way of working no longer fits off-the-shelf software",
    pitch: "Your scattered subscriptions could become one platform built around how your team works, and you'd own it.",
    keywords: ["subscriptions", "outgrown", "workarounds", "notion", "airtable", "legacy", "custom software", "platform"],
  },
  {
    key: "meetings",
    group: "operations",
    area: "Meetings to tasks",
    problem: "Meetings without follow-through",
    chore: "Turn meeting notes into tasks",
    handled: "Tasks made for you",
    service: "automation",
    before: "Decisions live in someone's notes",
    after: "Notes and transcripts become tasks with owners and due dates, plus a daily deadline digest",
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

  /* ---------- People ---------- */
  {
    key: "shifts",
    group: "people",
    area: "Scheduling",
    problem: "Shifts in group texts",
    chore: "Find someone to cover Saturday",
    handled: "Gaps flagged early",
    service: "web_app",
    before: "Shifts and coverage worked out in group texts and spreadsheets",
    after: "One schedule with availability and swaps, and coverage gaps flagged before they happen",
    ai: false,
    signs: ["Shifts planned in spreadsheets or group chats", "Last-minute call-outs leave gaps", "Managers don't know who's available"],
    fits: "Home care and healthcare, restaurants, retail, cleaning and field crews",
    pitch: "Your schedule could show who's available, handle swaps and flag a coverage gap before it turns into a scramble.",
    keywords: ["shift", "shifts", "schedule", "scheduling", "coverage", "call-outs", "rota", "availability", "staffing"],
    featured: true,
  },
  {
    key: "hiring",
    group: "people",
    area: "Hiring",
    problem: "Hiring in your inbox",
    chore: "Find that applicant's resume again",
    handled: "One pipeline",
    service: "web_app",
    before: "Applications, interviews and offer letters scattered across email",
    after: "An online hiring pipeline from application to interview to signed offer",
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
    problem: "Slow onboarding",
    chore: "Show the new hire how everything works",
    handled: "Self-serve training",
    service: "elearning",
    before: "New staff shadow for weeks and ask the same questions",
    after: "Step-by-step trainings by role that people follow on their own",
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
    chore: "Check if we're still on budget",
    handled: "Tracked live",
    service: "dashboard",
    before: "You find out you're over budget after the month closes",
    after: "Budget against actual as it happens, with cash runway and what-if plans",
    proof: "ledger",
    ai: false,
    signs: ["A budget spreadsheet updated once a month", "Surprises at month or quarter end", "No forecast beyond the next payroll"],
    fits: "Small businesses, grant-funded nonprofits, multi-location teams",
    pitch: "You could see spending against budget as it happens, with your cash runway and a few what-if plans.",
    keywords: ["budget", "budgets", "spending", "expenses", "cash flow", "cashflow", "runway", "forecast", "forecasting"],
    featured: true,
  },
  {
    key: "billing",
    group: "money",
    area: "Billing",
    problem: "Manual billing",
    chore: "Enter invoices into QuickBooks",
    handled: "Syncs itself",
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
    chore: "Add up timesheets for payroll",
    handled: "Ready for payroll",
    service: "automation",
    before: "Hours collected from paper and texts, then re-typed into payroll",
    after: "Hours logged once, checked against the schedule and sent on to payroll and billing",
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
    chore: "Rebuild the Monday report",
    handled: "Updates itself",
    service: "dashboard",
    before: "Hours every week copying numbers into decks and spreadsheets",
    after: "Dashboards that update themselves from the data you already keep",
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
    chore: "Chase everyone for their weekly update",
    handled: "Collects itself",
    service: "web_app",
    before: "Managers spend Fridays collecting updates by email",
    after: "Reminders go out, updates roll up for managers and the monthly summary drafts itself",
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
    chore: "Check whose license expires this month",
    handled: "Flags itself",
    service: "automation",
    before: "Renewals and expiring documents tracked from memory",
    after: "Nightly checks and automatic reminders before anything lapses",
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

  /* ---------- Growth ---------- */
  {
    key: "courses",
    group: "growth",
    area: "Courses & memberships",
    problem: "Know-how you could sell",
    chore: "Teach the same process again",
    handled: "Now a paid course",
    service: "elearning",
    before: "Your expertise lives in your head and your calendar, one session at a time",
    after: "A course or membership people pay to join, with lessons, quizzes and certificates",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["They teach the same thing over and over", "Workshops or coaching sold one to one", "An audience that keeps asking for more"],
    fits: "Consultants, coaches, trainers, associations, specialists",
    pitch: "What you teach one client at a time could become a course people pay to join.",
    keywords: ["course", "courses", "coaching", "workshop", "workshops", "membership", "teach", "curriculum"],
    featured: true,
  },
  {
    key: "regulars",
    group: "growth",
    area: "Customer app",
    problem: "Customers who drift away",
    chore: "Remind regulars to come back",
    handled: "The app does it",
    service: "mobile_app",
    before: "Customers find you once, then forget you",
    after: "Your own app on their phone for booking, ordering, rewards and news",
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
    chore: "Take another order over the phone",
    handled: "Orders come in online",
    service: "website",
    before: "Sales only happen in person or over the phone",
    after: "An online store, booking page or subscription that takes orders and payments around the clock",
    ai: false,
    signs: ["No way to buy or pay online", "Orders taken by phone or email", "Products or services that could be sold as packages or subscriptions"],
    fits: "Shops, makers, food businesses, service providers with packages",
    pitch: "Customers could order and pay online any time, not only when someone picks up the phone.",
    keywords: ["online store", "ecommerce", "e-commerce", "shop", "orders", "sell online", "online orders"],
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
