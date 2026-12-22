export interface Shot {
  src: string;
  alt: string;
  /** How to frame it: a browser window or a phone. */
  frame: "browser" | "phone";
}

export interface PortfolioItem {
  slug: string;
  name: string;
  tagline: string;
  /** The result, said plainly: the headline on work cards and case pages. */
  outcome: string;
  /** The problem it solved, in a few words: shown on work cards. */
  pain: string;
  /** An app for people in their own lives rather than for a business or team. */
  everyday?: boolean;
  category: "Web app" | "Mobile app" | "Dashboard" | "Website" | "Automation" | "AI tool" | "Internal tool";
  audience: string;
  problem: string;
  solution: string;
  features: string[];
  stack: string[];
  status: string;
  year: string;
  live_url?: string | null;
  /** App icon under /img/work/. */
  icon?: string | null;
  /** Real screenshots that are safe to publish (sample data or no data). */
  shots?: Shot[];
  /** Hard numbers, counted from the repo. */
  numbers?: string[];
  /** A short honesty note shown on the case page. */
  note?: string;
  /** Hue for the illustration and tinted backgrounds (0-360). */
  hue: number;
  featured?: boolean;
}

/*
 * Every entry was written from the project's own repository.
 * Rules followed:
 * - numbers come from the repo (not older marketing copy)
 * - no internal, login-gated URLs
 * - work done in a day job is described without naming the employer, the vendor or the client
 * - screenshots show sample data or no data
 */
export const PORTFOLIO: PortfolioItem[] = [
  {
    slug: "vitaltouch-ops",
    name: "VitalTouch Operations Platform",
    tagline: "The operations platform a licensed home care agency runs on",
    outcome: "From scattered forms to one operations platform",
    pain: "Hiring, visits and billing spread across forms, Notion and follow-up",
    category: "Web app",
    audience: "Office staff, caregivers, job applicants, clients and case managers at a home care agency",
    problem:
      "A licensed Illinois home care agency had hiring, compliance, care visits, documents, phones and billing spread across Notion, standalone forms and manual follow-up. State rules require specific training, documents and screening for every worker, and missing one is a finding at audit.",
    solution:
      "One Next.js and TypeScript codebase on Postgres serves an internal operations console plus separate portals for applicants, caregivers, clients and case managers. Forms generate PDFs, collect e-signatures and file themselves into SharePoint. Calls and texts run through Twilio and are logged to the right record. Scheduled jobs send care and authorization reminders, check documents nightly and run monthly exclusion screening. Invoices sync to QuickBooks.",
    features: [
      "Role-based portals for staff, caregivers, applicants, clients and case managers",
      "Forms that generate PDFs, capture e-signatures and file into SharePoint automatically",
      "Scheduled reminders, nightly document checks and monthly exclusion-list screening",
      "Calls and texts logged to records, with an AI receptionist fallback",
      "Online hiring pipeline: application, interview and offer signing",
      "Training academy for state-required courses, with quizzes",
    ],
    stack: ["Next.js", "TypeScript", "PostgreSQL", "Drizzle ORM", "Microsoft Graph", "Twilio", "QuickBooks API", "Claude API", "Vitest", "Vercel"],
    numbers: ["148 screens", "237 API routes", "123 database tables", "~866 automated tests", "16 scheduled jobs"],
    status: "In daily use",
    year: "2026",
    icon: "/img/work/vitaltouch-ops-icon.webp",
    shots: [
      { src: "/img/work/vitaltouch-ops-dashboard.webp", alt: "VitalTouch operations overview with filing deadlines", frame: "browser" },
      { src: "/img/work/vitaltouch-ops-forms-library.webp", alt: "VitalTouch forms library grouped by client, staff and care", frame: "browser" },
    ],
    note: "Screens show the owner view with no client data.",
    hue: 165,
    featured: true,
  },
  {
    slug: "please-follow-up",
    name: "Please Follow-Up",
    tagline: "Scan a business card, get an AI-drafted follow-up, track the reply",
    outcome: "No more business cards going cold",
    pain: "Leads from events that never get a follow-up",
    category: "Mobile app",
    audience: "People who network at events: founders, consultants and salespeople",
    problem: "Business cards collected at events go cold. Notes get lost, follow-ups never get written, and nobody remembers who replied.",
    solution:
      "A native iOS app and a React web app on one Supabase backend. Cards are read with on-device OCR and cleaned up by Claude. Claude then drafts follow-ups from your notes, the event and your business’s voice, and nothing sends until you approve it. Replies are tracked through Gmail or Microsoft 365, and a digest flags leads that are going quiet.",
    features: [
      "Business card scanning: on-device OCR plus AI extraction, with a fallback parser",
      "Events and multiple business identities, each with its own leads and voice",
      "AI-drafted email and text follow-ups in an approve-before-send queue",
      "Learns from your edits to its drafts",
      "Reply detection through Gmail or Microsoft 365, with a nudge after 7 quiet days",
      "iPhone and web stay in sync; subscriptions through the App Store and Stripe",
    ],
    stack: ["Swift", "SwiftUI", "Apple Vision", "React", "TypeScript", "Supabase", "Claude API", "Gmail API", "Microsoft Graph", "Stripe", "StoreKit"],
    numbers: ["iPhone + web", "51 database migrations", "Gmail and Microsoft 365"],
    status: "Live",
    year: "2026",
    live_url: "https://pleasefollowup.app",
    icon: "/img/work/please-follow-up-icon.svg",
    shots: [
      { src: "/img/work/please-follow-up-leads.webp", alt: "Leads list grouped by event with follow-up status", frame: "phone" },
      { src: "/img/work/please-follow-up-followups.webp", alt: "Follow-ups screen with reply rate and up-next queue", frame: "phone" },
    ],
    note: "Screenshots use the App Store sample data.",
    hue: 22,
    featured: true,
  },
  {
    slug: "iby",
    name: "Iby",
    tagline: "Meals, workouts and habits in one iPhone app, with an AI coach",
    outcome: "Meals, workouts and habits, finally in one app",
    pain: "Meals, workouts and habits split across separate apps",
    everyday: true,
    category: "Mobile app",
    audience: "iPhone and Apple Watch users who cook and train",
    problem: "Planning meals, training and daily habits usually means juggling separate recipe, grocery, workout and habit apps that know nothing about each other.",
    solution:
      "A native SwiftUI app that works offline without an account, with optional sign-in for sync. It combines recipes and meal planning, a grocery list that fills itself, guided workouts and habits, plus an Apple Watch app and a lock-screen Live Activity. Iby, the coach character, sends morning and evening check-ins and chats through a server function that calls Claude. A companion web tool turns video links into recipe and workout entries.",
    features: [
      "Step-by-step cook mode with timers; grocery list built from planned meals",
      "Workout runners (set logger, AMRAP clock, guided circuits) with spoken cues",
      "Apple Watch app and lock-screen Live Activity for workouts",
      "AI coach chat and scheduled check-ins, with usage caps",
      "Habits with flexible schedules, streaks and reminders",
      "Works offline; sign-in only for sync and friends",
    ],
    stack: ["Swift", "SwiftUI", "SwiftData", "watchOS", "ActivityKit", "Supabase", "Claude API", "Cloudflare Workers"],
    numbers: ["~2,460 automated tests", "370 Swift source files", "iPhone + Apple Watch"],
    status: "Live on the App Store",
    year: "2025–2026",
    live_url: "https://iby.pleasefollowup.app",
    icon: "/img/work/iby-icon.webp",
    hue: 212,
    featured: true,
  },
  {
    slug: "war-room",
    name: "War Room",
    tagline: "A command center that turns meetings and calendars into tracked work",
    outcome: "Every meeting decision becomes a tracked task",
    pain: "Meeting decisions that depend on someone’s notes",
    category: "Web app",
    audience: "Me, plus a small project team through a shared task view",
    problem: "Decisions made in meetings depended on someone remembering to write them down, and tasks were scattered across Smartsheet, calendars and notes.",
    solution:
      "Static pages backed by serverless functions and Postgres, synced across devices. It reads and writes a team’s existing Smartsheet task list in both directions, pulls in Google Calendar, and uses Claude to turn meeting notes and transcripts into tasks with owners and due dates. Scheduled jobs post a weekday deadline digest and send reminders.",
    features: [
      "Two-way Smartsheet sync through a server-side proxy limited to allow-listed paths",
      "Claude pulls action items, owners and due dates out of meeting notes and transcripts",
      "Google Calendar connection feeding a daily planner",
      "Weekday 7 AM deadline digest that mentions each owner, with a dry-run mode",
      "Push notifications and text reminders",
      "Scoped token API that lets other apps read today’s tasks and log focus time",
    ],
    stack: ["JavaScript", "Vercel Functions", "Neon Postgres", "Claude API", "Smartsheet API", "Google Calendar API", "Notion API", "Twilio", "Web Push"],
    numbers: ["5 scheduled jobs", "~28 app pages", "Two-way Smartsheet sync"],
    status: "In daily use",
    year: "2026",
    icon: "/img/work/war-room-icon.webp",
    shots: [{ src: "/img/work/war-room-team-tasks.webp", alt: "War Room team task board synced with Smartsheet", frame: "browser" }],
    note: "Screenshot uses sample tasks and names.",
    hue: 30,
    featured: true,
  },
  {
    slug: "ez-reader",
    name: "EZ Reader",
    tagline: "A reader and research clipper that explains, defines and quizzes you",
    outcome: "Highlights you actually understand and remember",
    pain: "Highlights that pile up and never stick",
    everyday: true,
    category: "Web app",
    audience: "Readers and self-learners",
    problem: "Highlights in books and articles pile up without being understood or remembered.",
    solution:
      "A React web app on Supabase with an EPUB and PDF reader and a web clipper, plus an iPhone app with a share extension and a Chrome extension. Claude explains passages in context, defines words, writes quizzes and tutors. An 'ask' feature answers questions only from your own saved highlights, using vector search, and cites them.",
    features: [
      "EPUB and PDF reading with highlights and notes",
      "AI explanations, definitions, quizzes and tutoring on highlighted text",
      "Ask questions answered only from your saved highlights, with citations",
      "Vocabulary capture that feeds a quiz engine",
      "Capture from anywhere: in-app clipper, iOS share extension, Chrome extension",
      "Reading goals, a year heatmap and text-to-speech listening",
    ],
    stack: ["React", "TypeScript", "Tailwind CSS", "Supabase", "pgvector", "Claude API", "SwiftUI", "Chrome Extension"],
    numbers: ["13 server functions", "26 app pages", "Web, iPhone and Chrome"],
    status: "Live",
    year: "2026",
    live_url: "https://kindle-kith.vercel.app",
    icon: "/img/work/ez-reader-icon.svg",
    note: "Started in Lovable, an AI app builder, then extended by hand.",
    hue: 26,
    featured: true,
  },
  {
    slug: "program-dashboards",
    name: "Program Status Dashboards",
    tagline: "Private, auto-refreshing status dashboards generated from one task list",
    outcome: "From hand-built decks to status that updates itself",
    pain: "Status decks rebuilt by hand for every update",
    category: "Dashboard",
    audience: "Program leads at a public agency",
    problem:
      "Program leads got their status through decks built by hand, and the team’s single master task list mixed internal-only work with client-facing items.",
    solution:
      "A scheduled job pulls the master Smartsheet task list, drops internal-only rows, groups work by program and builds a 'what changed' feed from cell history and comments. It then publishes one private dashboard per program at an unguessable link. Leads see live status without anyone building a deck.",
    features: [
      "One private dashboard per program, each at its own random link",
      "Internal-only rows and owner names never shown to clients",
      "'What changed' feed built from cell history and discussions",
      "Per-program summary text editable without code changes",
      "Refreshes itself on a schedule during the work week",
    ],
    stack: ["Node.js", "Smartsheet API", "GitHub Actions", "GitHub Pages", "HTML/CSS/JavaScript"],
    numbers: ["11 program dashboards", "4,200+ automatic refreshes", "Every 30 min on weekdays"],
    status: "In daily use",
    year: "2026",
    shots: [
      { src: "/img/work/program-dashboards-overview.webp", alt: "Program status overview with charts of open and completed work", frame: "browser" },
      { src: "/img/work/program-dashboards-activity.webp", alt: "What changed feed showing recent status moves", frame: "browser" },
    ],
    note: "Built for a consulting firm. Client details are withheld; screens show a sample program.",
    icon: "/img/work/program-dashboards-icon.svg",
    hue: 222,
    featured: true,
  },
  {
    slug: "status-reporting",
    name: "Status Reporting Platform",
    tagline: "Weekly status reports, manager review and a director portfolio in one app",
    outcome: "From spreadsheet chasing to reports that roll up",
    pain: "Weekly status chased through a spreadsheet",
    category: "Internal tool",
    audience: "Consultants, managers and directors at a consulting firm",
    problem: "Weekly project status lived in a spreadsheet with manual chasing, and directors had no portfolio-level view.",
    solution:
      "A React app on Azure with serverless functions. Microsoft single sign-on assigns each person’s role from their security groups, and the data lives in SharePoint lists through Microsoft Graph, limited to one site. It sends reminders, keeps historic reports with print and PDF export, and drafts monthly summaries with Claude, falling back to a plain draft when the AI is unavailable.",
    features: [
      "Role-based views: consultant weekly report, manager review hub, director portfolio",
      "Microsoft single sign-on with roles mapped from security groups",
      "SharePoint lists as the data store, with access limited to one site",
      "AI-drafted monthly delivery summaries with a non-AI fallback",
      "Automated reminders and checklist sweeps",
      "Historic reports with filters and print/PDF export",
    ],
    stack: ["React", "Vite", "Azure Static Web Apps", "Azure Functions", "Microsoft Entra ID", "Microsoft Graph", "SharePoint", "Claude API"],
    numbers: ["3 role-based views", "10 serverless functions", "Single sign-on"],
    status: "In daily use",
    year: "2026",
    note: "Built for a consulting firm. Details of the firm are withheld.",
    icon: "/img/work/status-reporting-icon.svg",
    hue: 250,
  },
  {
    slug: "apply-yourself",
    name: "Apply Yourself",
    tagline: "A job-search board for a small team, with AI tailoring and a mock interviewer",
    outcome: "A high-volume job search, without the duplicates",
    pain: "A job search spread across spreadsheets and inboxes",
    everyday: true,
    category: "AI tool",
    audience: "A small team running a high-volume job search",
    problem:
      "A high-volume job search with helpers meant tracking applications, tailored resumes, cover letters and outreach across spreadsheets and inboxes, and duplicate applications slipped through.",
    solution:
      "An installable web app backed by a Cloudflare Workers API. Paste a job posting and AI fills in the details, flags duplicates, scores the fit and tailors the resume and cover letter. Outreach emails are scheduled and sent through a connected Gmail account. A separate page runs voice mock interviews with follow-up questions and feedback on delivery.",
    features: [
      "Paste a posting: AI fills company, role and pay, and flags repeat applications",
      "Fit scoring, keyword fixes and a tailored resume and cover letter editor with PDF export",
      "Contact finding and scheduled outreach sent through Gmail",
      "Shared team views: applications, weekly goals and messages",
      "Voice mock interviewer: spoken questions, follow-ups, pace, filler words and pitch variety",
    ],
    stack: ["JavaScript", "PWA", "Cloudflare Workers", "Claude API", "Gmail API", "Web Speech API", "Deepgram"],
    numbers: ["~39 API endpoints", "Voice interview coach", "Team views"],
    status: "In use",
    year: "2026",
    icon: "/img/work/apply-yourself-icon.webp",
    shots: [{ src: "/img/work/apply-yourself-mock-interview.webp", alt: "Mock interview screen with an animated recruiter asking a question", frame: "browser" }],
    hue: 40,
  },
  {
    slug: "vitaltouch-field",
    name: "VitalTouch Field",
    tagline: "Field outreach CRM that tracks referral sources from visit to billed hours",
    outcome: "Every referral visit traced to the care it brings in",
    pain: "Referral visits never tied to the business they bring in",
    category: "Web app",
    audience: "Outreach reps, intake staff and managers at a home care agency",
    problem:
      "Reps’ visits to referral sources weren’t tied to the referrals, client starts and billed hours they produced. Referral records also carry health information and strict rules about what reps may see.",
    solution:
      "A Next.js app on Postgres with invite-only sign-in. It follows each referral source through visits, referrals, starts and billed hours. Patient identifiers sit in a separate table reps can’t see, every view and change goes into an append-only audit log, and phone numbers, emails, ID numbers and birth dates are stripped from notes before anything reaches the AI. Drafted follow-ups land in the rep’s own Outlook Drafts folder; the app never sends mail itself.",
    features: [
      "Referral-source pipeline from visit to referral to start to billed hours",
      "Patient identifiers hidden from reps; every view and change audit-logged",
      "AI talking points and follow-up drafts, with identifiers redacted before the API call",
      "Outlook drafts and calendar events through delegated permissions (no sending)",
      "First-call alerts every 15 minutes on weekdays",
    ],
    stack: ["Next.js", "TypeScript", "Neon Postgres", "Drizzle ORM", "Auth.js", "Microsoft Graph", "Claude API", "Vitest"],
    numbers: ["43 screens", "~210 automated tests", "Append-only audit log"],
    status: "In development",
    year: "2026",
    icon: "/img/work/vitaltouch-field-icon.webp",
    hue: 168,
  },
  {
    slug: "vitaltouch-website",
    name: "VitalTouch Health Network",
    tagline: "Public site for a Chicagoland home care agency, built to be found locally",
    outcome: "Plain-language care info, built for local search",
    pain: "A new agency families couldn’t find in local search",
    category: "Website",
    audience: "Families looking for in-home care in Chicago and Cook County",
    problem: "A new home care agency needed to show up in local search and explain care options and payment to families in plain language.",
    solution:
      "A fast static site on a custom domain. Build scripts generate town-by-town landing pages from one shared template, so the header, navigation and footer stay identical everywhere. Alongside them: plain-language guides on paying for care, a care readiness assessment, a free-help finder, and job application and intake forms.",
    features: [
      "102 generated town and neighborhood landing pages for local search",
      "8 long-form guides: Medicaid, Medicare, VA benefits, long-term care insurance and more",
      "Free care readiness assessment and a 'find free senior help' finder",
      "Online job application and care intake forms",
      "Generators that keep the shared layout consistent across every page",
    ],
    stack: ["HTML", "CSS", "JavaScript", "Python", "GitHub Pages"],
    numbers: ["138 pages", "102 local landing pages", "8 care guides"],
    status: "Live",
    year: "2026",
    live_url: "https://vitaltouchcares.com",
    icon: "/img/work/vitaltouch-website-icon.svg",
    hue: 172,
  },
  {
    slug: "burnout",
    name: "Burnout",
    tagline: "An iPhone app that locks distracting apps until you learn something",
    outcome: "Screen limits you can’t dismiss with one tap",
    pain: "Screen limits that go away with one tap",
    everyday: true,
    category: "Mobile app",
    audience: "iPhone users who want to cut down on scrolling",
    problem: "Screen Time limits are easy to dismiss with one tap.",
    solution:
      "Pick the apps that eat your day. Wick, a candle, burns down while you use them. Near the limit the apps lock, and a quick question (a flag, a fact or a bit of math) gets you back in. Burnout also connects to War Room, so focus sessions can log time against today’s tasks, and to EZ Reader, so reading counts toward a daily goal.",
    features: [
      "Pick the apps to limit; the candle burns down as you use them",
      "A quick question unlocks the app: flags, facts or math",
      "Focus mode that reads today’s War Room tasks and logs focus minutes",
      "Reading minutes from EZ Reader count toward a daily goal",
    ],
    stack: ["iOS", "War Room API", "EZ Reader API"],
    status: "On the App Store",
    year: "2026",
    shots: [{ src: "/img/work/burnout-onboarding.webp", alt: "Burnout onboarding: Learn something. Then scroll.", frame: "phone" }],
    icon: "/img/work/burnout-icon.svg",
    hue: 16,
  },
  {
    slug: "ringleader",
    name: "Ringleader",
    tagline: "Turns calendar meetings into real iPhone alarms",
    outcome: "Meetings that ring like alarms",
    pain: "Meeting alerts that are easy to miss",
    everyday: true,
    category: "Mobile app",
    audience: "People with meeting-heavy calendars",
    problem: "Calendar notifications are easy to miss. Meetings don’t ring the way alarms do.",
    solution:
      "Ringleader reads your Outlook and Google calendars and sets real alarms before each meeting, at the offsets you choose. A Today view lists the day’s meetings with their alarms, and an up-next card counts down and puts the Join button one tap away.",
    features: [
      "Today view combining meetings from Outlook and Google calendars",
      "Alarms per meeting at chosen offsets, such as 10 and 2 minutes before",
      "Up-next card with a countdown and a Join button for video calls",
      "Declined meetings shown without alarms",
    ],
    stack: ["iOS", "Google Calendar", "Outlook Calendar"],
    status: "On the App Store",
    year: "2026",
    icon: "/img/work/ringleader-icon.svg",
    hue: 282,
  },
  {
    slug: "ez-voter",
    name: "EZ Voter",
    tagline: "A nonpartisan ballot guide with picks you can save to Apple Wallet",
    outcome: "Your whole ballot, explained in one place",
    pain: "Ballot research spread across a dozen sites",
    everyday: true,
    category: "Web app",
    audience: "Voters, especially first-time and young voters",
    problem: "Working out what’s on your ballot, who is running and where to vote means digging across many sites.",
    solution:
      "A React app on Supabase. Voters pick a state and can add a ZIP code or address to find their House district. The guide shows races, candidates’ positions and funding from public data, lets voters make picks as they read, and produces a signed Apple Wallet pass of their picks with their polling place, plus an Election Day reminder. Claude writes plain-language explainers for ballot measures.",
    features: [
      "State-first flow; a ZIP code or address finds the House district",
      "Races, candidates, positions and funding from public data",
      "Make picks while reading, then see a finished-ballot summary",
      "Signed Apple Wallet pass with your picks and polling place",
      "Plain-language explainers for ballot measures",
    ],
    stack: ["React", "TypeScript", "Supabase", "Vercel Functions", "Apple Wallet (PassKit)", "Census Geocoder", "Claude API"],
    numbers: ["10 server functions", "Apple Wallet passes"],
    status: "Live (2026 election)",
    year: "2026",
    live_url: "https://ez-voter.vercel.app",
    note: "Started in Lovable, an AI app builder, then extended by hand.",
    icon: "/img/work/ez-voter-icon.svg",
    hue: 352,
  },
  {
    slug: "ledger",
    name: "Ledger",
    tagline: "A personal finance system with forecasts, rules and an AI analyst",
    outcome: "Runway and what-ifs the budgeting app couldn’t do",
    pain: "A budgeting app that couldn’t plan ahead",
    everyday: true,
    category: "Automation",
    audience: "Personal use",
    problem:
      "The budgeting app’s API doesn’t expose its rules engine, and budgeting, cash runway and scenario planning needed more than the stock app offers.",
    solution:
      "Python tools categorize transactions with a readable, versioned rule set, compute cash runway, model scenarios and queue planned purchases against actual surplus. A web app adds a Claude-powered assistant with daily cost caps, scheduled background reviews and a finance study course.",
    features: [
      "Versioned payee-to-category rules applied through the API, with throttling and backoff",
      "Dashboard of cash runway, burn rate and category breakdown",
      "Editable forecast scenarios and a dated savings plan",
      "Spending review (worth it / meh / regret) written back as tags",
      "AI assistant with cost caps and scheduled background jobs",
    ],
    stack: ["Python", "JavaScript", "Lunch Money API", "Claude API", "Vercel"],
    numbers: ["137-lesson study course", "Versioned rule set"],
    status: "In daily use",
    year: "2026",
    icon: "/img/work/ledger-icon.webp",
    hue: 4,
  },
  {
    slug: "training-library",
    name: "Software Training Library",
    tagline: "Step-by-step software trainings with drawn screen mockups and role paths",
    outcome: "New-system training without exposing client data",
    pain: "Training for a new system without exposing client data",
    category: "Website",
    audience: "Staff at a public agency moving to a new case management system",
    problem: "Staff moving to a new case management system needed task-by-task guidance, and real screenshots would have exposed client data.",
    solution:
      "A static training site where each training shows one step per screen, with a role picker and links straight to a role’s path. The screens are drawn HTML mockups with sample data instead of real screenshots, and long trainings get an outline and checklist ticks.",
    features: [
      "One step per screen with Back/Next and a role picker",
      "Links that jump straight to a role’s steps",
      "Drawn mockups of the system’s screens, using sample data only",
      "A practice page for a multi-step task",
      "Shared styles and scripts, so a new training is copy-and-fill",
    ],
    stack: ["HTML", "CSS", "JavaScript", "GitHub Pages"],
    status: "In use",
    year: "2026",
    note: "Built for a consulting firm. Client details are withheld.",
    icon: "/img/work/training-library-icon.svg",
    hue: 198,
  },
];

/**
 * Proof for the home page. Every entry quotes a project's own `numbers` (checked in a unit test),
 * so nothing here is rounded up or invented.
 */
export const PROOF: { slug: string; source: string; value: string; label: string }[] = [
  { slug: "program-dashboards", source: "11 program dashboards", value: "11", label: "live program dashboards for a public agency" },
  { slug: "program-dashboards", source: "4,200+ automatic refreshes", value: "4,200+", label: "automatic status refreshes, no decks built by hand" },
  { slug: "vitaltouch-website", source: "102 local landing pages", value: "102", label: "local landing pages so families find a care agency" },
  { slug: "vitaltouch-field", source: "43 screens", value: "43", label: "screens tracing referral visits to the care they bring in" },
];

export function portfolioBySlug(slug: string | undefined): PortfolioItem | undefined {
  return slug ? PORTFOLIO.find((p) => p.slug === slug) : undefined;
}
