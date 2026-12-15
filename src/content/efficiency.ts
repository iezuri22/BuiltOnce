/*
 * Ways we make a business run faster ("plays"). Each one is something already
 * built in a portfolio project, so the claim can be checked on its case page.
 *
 * The home page shows the featured plays. Admin → Marketing → Plays shows all
 * of them, with the signs that a prospect needs one and a pitch line for outreach.
 */

export interface Play {
  key: string;
  /** Short name of the area of work, 1-3 words. */
  area: string;
  /** How it works before: the slow, manual version. */
  before: string;
  /** How it works after. */
  after: string;
  /** Portfolio slug where this is already built. */
  proof: string;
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
  /** Shown on the home page. */
  featured?: boolean;
}

export const PLAYS: Play[] = [
  {
    key: "intake",
    area: "Paperwork & intake",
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
    featured: true,
  },
  {
    key: "followups",
    area: "Follow-ups",
    before: "Leads go cold after the first conversation",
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
    key: "meetings",
    area: "Meetings to tasks",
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
    featured: true,
  },
  {
    key: "reporting",
    area: "Reporting",
    before: "Decks and status spreadsheets rebuilt by hand",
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
    featured: true,
  },
  {
    key: "referrals",
    area: "Referral tracking",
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
    featured: true,
  },
  {
    key: "training",
    area: "Training",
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
    featured: true,
  },
  {
    key: "reminders",
    area: "Reminders & compliance",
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
  {
    key: "billing",
    area: "Billing",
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
    key: "status",
    area: "Weekly updates",
    before: "Chasing everyone for their weekly status",
    after: "Reminders go out, updates roll up for managers and the monthly summary drafts itself",
    proof: "status-reporting",
    ai: true,
    signs: ["Managers collect status by email", "Directors have no view across projects", "Monthly summaries written from scratch"],
    fits: "Consulting firms, project offices, departments with many projects",
    pitch: "Weekly updates could collect themselves and roll up into the view your directors want, with the monthly summary drafted for you.",
    keywords: ["status", "updates", "weekly", "portfolio", "directors", "managers", "projects", "consulting"],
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
