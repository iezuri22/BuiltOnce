import type { ProjectType } from "../lib/requirements";

/*
 * Problems we solve ("plays"), for outreach: Admin → Marketing → Plays shows each
 * one with the signs that a prospect needs it and a pitch line. They cover
 * agencies, construction, restaurants and other small businesses. The public site
 * talks about the owner's day instead (src/content/owners.ts).
 * `proof` names a similar past project, when there is one.
 */

export interface Play {
  key: string;
  /** Short name of the area of work, 1-3 words. */
  area: string;
  /** The problem as a client would say it out loud: a plain sentence, nine words or fewer. */
  problem: string;
  /** The kind of project that usually fixes it (preselected on Start a project). */
  service: ProjectType;
  /** How it works before: the slow, manual version. */
  before: string;
  /** What changes for them, in plain words, eleven or fewer. */
  after: string;
  /** A similar past project (portfolio slug). */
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
  /* ---------- Staff ---------- */
  {
    key: "hiring",
    area: "Hiring",
    problem: "Hiring takes too long",
    service: "web_app",
    before: "Applications, interviews and offer letters scattered across email",
    after: "Applicants apply, sign and finish paperwork online",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Applications arrive by email or on paper", "No record of where each candidate stands", "Offer letters signed on paper"],
    fits: "Anyone hiring often: care agencies, restaurants, retail, trades",
    pitch: "Applicants could move from application to signed offer in one place, with no email thread to dig through.",
    keywords: ["hiring", "recruiting", "applicants", "candidates", "interviews", "offer letters", "job posting"],
  },
  {
    key: "shifts",
    area: "Scheduling",
    problem: "Shifts go uncovered when someone calls out",
    service: "web_app",
    before: "Shifts and coverage worked out in group texts and spreadsheets",
    after: "Available staff get a text and can take the shift",
    ai: false,
    signs: ["Shifts planned in spreadsheets or group chats", "Last-minute call-outs leave gaps", "Managers don’t know who’s available"],
    fits: "Home care and healthcare, restaurants, retail, cleaning and field crews",
    pitch: "When someone calls out, everyone who’s free could get a text, so you’re not the one on the phone finding cover.",
    keywords: ["shift", "shifts", "schedule", "scheduling", "coverage", "call-outs", "rota", "availability", "staffing"],
  },
  {
    key: "training",
    area: "Training",
    problem: "Training new staff takes too much time",
    service: "elearning",
    before: "Slide decks and binders that lag behind how the work is done now, and weeks of shadowing",
    after: "Short online lessons that show you who has finished",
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

  /* ---------- Compliance ---------- */
  {
    key: "audit",
    area: "Audit readiness",
    problem: "Getting ready for an audit takes weeks",
    service: "web_app",
    before: "Files checked one by one against a list in the weeks before an audit",
    after: "See which files are missing at any time",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["An audit, survey or inspection on the calendar", "Staff and client files kept in folders, binders and inboxes", "One person who knows where everything is"],
    fits: "Care agencies, clinics, childcare, any licensed business",
    pitch: "Every file could check itself for what’s missing, so an audit is a normal week.",
    keywords: ["audit", "audits", "survey", "inspection", "inspections", "state", "compliance", "binders"],
  },
  {
    key: "reminders",
    area: "Reminders & compliance",
    problem: "Licenses expire before anyone notices",
    service: "automation",
    before: "Renewals and expiring documents tracked from memory",
    after: "You and your staff get reminders weeks ahead",
    proof: "vitaltouch-ops",
    ai: false,
    signs: [
      "Licenses, certifications or authorizations that expire",
      "Audits or inspections",
      "Someone whose job is chasing paperwork",
    ],
    fits: "Healthcare and home care, childcare, contractors, transportation",
    pitch: "Expiring licenses and documents could flag themselves weeks ahead, instead of turning up at audit.",
    keywords: ["license", "licenses", "certification", "certifications", "expire", "expired", "expiring", "renewal", "renewals", "background checks"],
  },
  {
    key: "policies",
    area: "Policies",
    problem: "You can’t prove staff read a policy",
    service: "web_app",
    before: "A handbook sent once a year, with no record of who has read it",
    after: "Staff sign online and you keep the record",
    ai: false,
    signs: [
      "Policies live in a shared drive or a binder",
      "Acknowledgments signed on paper, if at all",
      "Audits mean digging for proof of training",
    ],
    fits: "Care agencies, clinics, schools, nonprofits and other regulated teams",
    pitch: "Every policy change could reach each person, get signed and show you who still hasn’t.",
    keywords: ["policy", "policies", "handbook", "acknowledgment", "acknowledgement", "sign-off"],
  },

  /* ---------- Clients ---------- */
  {
    key: "intake",
    area: "Paperwork & intake",
    problem: "New client paperwork takes too long",
    service: "web_app",
    before: "PDF forms, re-typing and chasing signatures",
    after: "Clients fill out and sign their forms online",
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
    key: "updates",
    area: "Client updates",
    problem: "Clients call all day for updates",
    service: "web_app",
    before: "The same “where are we on this?” calls and emails every week",
    after: "Clients can check for updates online",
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
    key: "notes",
    area: "Notes from the field",
    problem: "Staff turn in their notes late",
    service: "mobile_app",
    before: "Notes written up at the end of the week, on paper or from memory",
    after: "Staff speak their notes and the app writes them",
    proof: "vitaltouch-ops",
    ai: true,
    signs: ["Notes on paper or in texts", "Someone in the office chasing missing notes", "Billing held up until the notes arrive"],
    fits: "Care agencies, field crews, inspectors, anyone who works at the client’s place",
    pitch: "Your staff could say what happened and have the note written for them to check, so nobody in the office has to chase it.",
    keywords: ["notes", "visit notes", "documentation", "charting", "field staff", "missing notes"],
  },

  /* ---------- Billing & payroll ---------- */
  {
    key: "billing",
    area: "Billing",
    problem: "Some of your work never gets billed",
    service: "automation",
    before: "Invoices typed into QuickBooks by hand, then checked against the schedule",
    after: "Invoices are created from the hours worked",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Invoices built in Word or a spreadsheet", "Someone re-enters billing into QuickBooks", "Late or missed invoices"],
    fits: "Service businesses that bill by visit, hour or project",
    pitch: "Your invoices could go straight from your records into QuickBooks without anyone re-typing them.",
    keywords: ["billing", "invoice", "invoices", "quickbooks", "accounting", "payments", "bookkeeping"],
  },
  {
    key: "timesheets",
    area: "Timesheets & payroll",
    problem: "Payroll takes all day",
    service: "automation",
    before: "Hours collected from paper and texts, then re-typed into payroll",
    after: "Hours are added up, ready for you to approve",
    ai: false,
    signs: ["Paper or spreadsheet timesheets", "Someone re-enters hours into payroll", "Pay errors and disputes about hours"],
    fits: "Hourly teams: care agencies, field crews, restaurants, staffing",
    pitch: "Hours could be logged once and flow into payroll and billing, with nothing added up by hand.",
    keywords: ["payroll", "timesheet", "timesheets", "hours worked", "overtime", "time tracking", "clock in", "wages"],
  },
  {
    key: "approved",
    area: "Approved hours",
    problem: "You go over the hours a client approved",
    service: "web_app",
    before: "Approved hours kept in a spreadsheet and checked after the work is done",
    after: "See how many hours are left before you schedule",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Work that can’t be billed because it went over", "Approvals or authorizations with end dates", "Hours used worked out by hand"],
    fits: "Care agencies, staffing, consultants and anyone on a retainer",
    pitch: "Your schedule could show how many approved hours are left, so nobody works time you can’t bill.",
    keywords: ["authorization", "authorizations", "authorized", "approved hours", "units", "retainer", "over hours"],
  },

  /* ---------- Back office ---------- */
  {
    key: "outgrown",
    area: "Custom platform",
    problem: "You pay for too many apps",
    service: "web_app",
    before: "Five apps that each do part of the job, billed per person every month",
    after: "One system you own, with no fee per person",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["Several subscriptions that overlap", "Spreadsheets filling the gaps between tools", "Paying per seat for features nobody uses"],
    fits: "Growing businesses whose way of working no longer fits off-the-shelf software",
    pitch: "Your scattered subscriptions could become one platform built around how your team works. You’d own it, so the cost stops growing with every hire.",
    keywords: ["subscriptions", "subscription", "per seat", "licenses", "saas", "outgrown", "workarounds", "notion", "airtable", "legacy", "custom software", "platform"],
  },
  {
    key: "connected",
    area: "Connected tools",
    problem: "The same information gets typed in twice",
    service: "automation",
    before: "The same customer or order typed into the CRM, the spreadsheet and the invoice",
    after: "Enter it once and it updates everywhere",
    proof: "war-room",
    ai: false,
    signs: ["Data copied between apps by hand", "Spreadsheets used as glue between systems", "Records that don’t match from one tool to the next"],
    fits: "Any business running on several off-the-shelf tools",
    pitch: "The tools you already pay for could share their data, so nothing gets typed in twice.",
    keywords: ["integration", "integrations", "sync", "api", "double entry", "copy and paste", "copy paste", "zapier", "disconnected"],
  },
  {
    key: "reporting",
    area: "Reporting",
    problem: "You only see your numbers at month end",
    service: "dashboard",
    before: "Someone copies the numbers into a spreadsheet every week or month",
    after: "See hours, billing and payments at any time",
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

  /* ---------- New business ---------- */
  {
    key: "referrals",
    area: "Referral tracking",
    problem: "You don’t know where clients come from",
    service: "web_app",
    before: "Visits and calls never tied to the business they bring in",
    after: "See who refers clients to you, and how often",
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
  {
    key: "found",
    area: "Getting found",
    problem: "People in your area can’t find you online",
    service: "website",
    before: "A website that doesn’t say where you work or what you do",
    after: "A website that shows up in local searches",
    proof: "vitaltouch-website",
    ai: false,
    signs: ["No website, or one nobody has touched in years", "They don’t show up for their own town", "New clients only come by word of mouth"],
    fits: "Any business that serves an area",
    pitch: "Someone searching in your town could land on a page that answers their question and shows them how to reach you.",
    keywords: ["website", "local search", "google", "ranking", "found online", "word of mouth"],
  },
  {
    key: "ads",
    area: "Advertising",
    problem: "Your ads aren’t bringing in calls",
    service: "advertising",
    before: "Money goes to ads every month with no idea which ones bring in work",
    after: "Better ads, and you see which ones bring calls",
    ai: false,
    signs: ["They boost posts or run ads now and then", "Nobody tracks which calls came from ads", "An ad agency sends reports nobody understands"],
    fits: "Any business that needs a steady flow of new clients",
    pitch: "You could see which ads bring in calls and clients, and stop paying for the ones that don’t.",
    keywords: ["ads", "advertising", "google ads", "facebook ads", "ad spend", "marketing budget", "campaign", "ppc"],
  },

  /* ---------- Website ---------- */
  {
    key: "oldsite",
    area: "Website repair",
    problem: "Your website is slow or out of date",
    service: "website",
    before: "A site that takes too long to load and still lists last year’s details",
    after: "A fast website with the right information",
    ai: false,
    signs: ["Pages that take several seconds to load", "Old staff, services or prices on the site", "A site that’s hard to use on a phone"],
    fits: "Any business with a site that’s a few years old",
    pitch: "Your site could load fast on a phone and say what you do today, without starting over.",
    keywords: ["slow website", "slow site", "outdated", "out of date", "old website", "page speed", "redesign"],
  },
  {
    key: "ownsite",
    area: "Website ownership",
    problem: "A past developer still controls your website",
    service: "website",
    before: "The domain, hosting or logins belong to a past developer or an agency",
    after: "The website, domain and logins move into your name",
    ai: false,
    signs: ["They can’t change their own site", "A past developer holds the domain or logins", "They pay monthly for a site they can’t take with them"],
    fits: "Any business whose site was set up by someone else",
    pitch: "Your website, domain and logins could all be in your name, so you can change anything or take it anywhere.",
    keywords: ["domain", "hosting", "logins", "locked out", "past developer", "old developer", "ownership"],
  },
  {
    key: "presence",
    area: "Domains & search",
    problem: "Google shows the wrong phone number",
    service: "website",
    before: "Old web addresses, mixed email domains and listings that disagree about hours and services",
    after: "Correct details on Google and everywhere you’re listed",
    ai: false,
    signs: [
      "More than one website, or old domains still live",
      "Staff email on personal or mixed domains",
      "The website, Google and directories show different hours or services",
    ],
    fits: "Any local business, clinic, nonprofit or firm that people search for",
    pitch: "Your site, email and listings could all sit on one domain and say the same thing, so search engines and AI assistants describe you correctly.",
    keywords: ["seo", "aeo", "domains", "listings", "google business", "directories", "ai search", "search engines"],
  },

  /* ---------- Construction and trades ---------- */
  {
    key: "jobs",
    area: "Job tracking",
    problem: "You hear a job is behind too late",
    service: "web_app",
    before: "Progress lives in phone calls, texts and the foreman’s notebook",
    after: "Every job’s progress, photos and hours on one page",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["The owner calls each site for updates", "Photos and notes sit in text threads", "Several jobs running at once"],
    fits: "General contractors, builders, remodelers, landscapers, roofers",
    pitch: "You could see how every job is going on one page, without calling each site.",
    keywords: ["construction", "contractor", "contractors", "builder", "job site", "job sites", "foreman", "projects behind", "remodeling", "roofing"],
  },
  {
    key: "crews",
    area: "Crew schedules",
    problem: "Crews wait to hear where they’re going",
    service: "mobile_app",
    before: "Tomorrow’s plan goes out by group text the night before",
    after: "Each crew sees tomorrow’s job, address and tools",
    proof: "vitaltouch-field",
    ai: false,
    signs: ["Crews get the plan by text", "People turn up at the wrong site", "Hours are written down at the end of the week"],
    fits: "Contractors, landscapers, cleaning companies, installers",
    pitch: "Your crews could see tomorrow’s job on their phones and log their hours from the site.",
    keywords: ["crew", "crews", "subcontractors", "field crews", "dispatch", "landscaping", "installers"],
  },
  {
    key: "changes",
    area: "Change orders",
    problem: "Extra work gets done and never billed",
    service: "web_app",
    before: "Changes are agreed on site, then argued over at the end",
    after: "Clients approve changes on their phone before work starts",
    ai: false,
    signs: ["Change orders on paper or by email", "Disputes over the final bill", "Extras agreed out loud on site"],
    fits: "Contractors, builders, remodelers, event and print companies",
    pitch: "Clients could sign off on extra work from their phone, so it all makes it onto the bill.",
    keywords: ["change order", "change orders", "extras", "disputes", "estimates", "over budget"],
  },

  /* ---------- Restaurants and shops ---------- */
  {
    key: "takeout",
    area: "Online ordering",
    problem: "Delivery apps keep part of every order",
    service: "website",
    before: "Regulars order through apps that charge for each sale",
    after: "Regulars order from your own site and pay there",
    ai: false,
    signs: ["The website links to delivery apps", "Orders taken by phone during the rush", "The menu online is a PDF or a photo"],
    fits: "Restaurants, cafes, bakeries, caterers",
    pitch: "Your regulars could order from your own site, so you keep more of each sale.",
    keywords: ["restaurant", "restaurants", "cafe", "bakery", "takeout", "delivery apps", "doordash", "ubereats", "menu", "catering"],
  },
  {
    key: "stock",
    area: "Stock and costs",
    problem: "You find out you’re short mid-shift",
    service: "web_app",
    before: "Stock is counted by hand and ordered from memory",
    after: "You see what’s running low and what each item costs",
    ai: false,
    signs: ["Stock counted on paper", "Last-minute supply runs", "Nobody can say what each dish or product costs to make"],
    fits: "Restaurants, cafes, shops, auto shops, salons",
    pitch: "You could see what’s running low before it runs out, and what each item really costs you.",
    keywords: ["inventory", "stock", "food cost", "food costs", "suppliers", "waste", "ingredients", "reorder"],
  },

  /* ---------- Any kind of business ---------- */
  {
    key: "quotes",
    area: "Quotes & estimates",
    problem: "Quotes take days to send",
    service: "web_app",
    before: "Estimates rebuilt in Word from scratch and sent days after the visit",
    after: "Quotes built from your price list, signed online",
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
    key: "booking",
    area: "Booking",
    problem: "Booking takes too many calls and texts",
    service: "web_app",
    before: "Appointments set over calls and texts, and no-shows nobody saw coming",
    after: "Customers book online and get text reminders",
    ai: false,
    signs: ["Bookings only by phone or email", "Frequent no-shows or double bookings", "Staff calendars kept separately"],
    fits: "Clinics, salons and studios, home services, tutors, consultants",
    pitch: "Customers could book themselves online and get a reminder by text, so fewer appointments slip.",
    keywords: ["booking", "bookings", "appointment", "appointments", "no-shows", "reservations", "calendar"],
  },
  {
    key: "meetings",
    area: "Meetings to tasks",
    problem: "Things agreed in meetings don’t get done",
    service: "automation",
    before: "Decisions live in someone’s notes",
    after: "Notes become a task list with names and due dates",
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
    area: "Clean data",
    problem: "Your customer list is full of duplicates",
    service: "automation",
    before: "The same customer entered three times, half-filled fields and nobody sure which copy is right",
    after: "We clean it up and keep it that way",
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
  {
    key: "spending",
    area: "Budgets & cash flow",
    problem: "You find out you’re over budget too late",
    service: "dashboard",
    before: "You find out you’re over budget after the month closes",
    after: "See what’s left in the budget at any time",
    proof: "ledger",
    ai: false,
    signs: ["A budget spreadsheet updated once a month", "Surprises at month or quarter end", "No forecast beyond the next payroll"],
    fits: "Small businesses, grant-funded nonprofits, multi-location teams",
    pitch: "You could see spending against budget as it happens, with your cash runway and a few what-if plans.",
    keywords: ["budget", "budgets", "spending", "expenses", "cash flow", "cashflow", "runway", "forecast", "forecasting"],
  },
  {
    key: "status",
    area: "Weekly updates",
    problem: "Managers spend hours asking for updates",
    service: "web_app",
    before: "Managers spend Fridays collecting updates by email",
    after: "Everyone’s updates in one place, summed up for you",
    proof: "status-reporting",
    ai: true,
    signs: ["Managers collect status by email", "Directors have no view across projects", "Monthly summaries written from scratch"],
    fits: "Consulting firms, project offices, departments with many projects",
    pitch: "Weekly updates could collect themselves and roll up into the view your directors want, with the monthly summary drafted for you.",
    keywords: ["status", "updates", "weekly", "portfolio", "directors", "managers", "projects", "consulting"],
  },
  {
    key: "courses",
    area: "Courses & memberships",
    problem: "You only get paid for your time",
    service: "elearning",
    before: "Your expertise lives in your head and your calendar, one session at a time",
    after: "Turn what you know into a course people can buy",
    proof: "vitaltouch-ops",
    ai: false,
    signs: ["They teach the same thing over and over", "Workshops or coaching sold one to one", "An audience that keeps asking for more"],
    fits: "Consultants, coaches, trainers, associations, specialists",
    pitch: "What you teach one client at a time could become a course people pay to join.",
    keywords: ["course", "courses", "coaching", "workshop", "workshops", "membership", "teach", "curriculum"],
  },
  {
    key: "regulars",
    area: "Customer app",
    problem: "Customers buy once and don’t come back",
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
    area: "Selling online",
    problem: "You only make sales when you’re open",
    service: "website",
    before: "Sales only happen in person or over the phone",
    after: "An online store that takes orders any time",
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

/** What we pitch when a prospect's notes don't point at a play: one platform they own. */
const DEFAULT_PLAY = "outgrown";

/** The play whose keywords best match free text about a prospect; DEFAULT_PLAY when nothing matches. */
export function suggestPlay(text: string): Play {
  const lower = text.toLowerCase();
  const has = (k: string) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower);
  let best = playByKey(DEFAULT_PLAY) ?? PLAYS[0];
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
