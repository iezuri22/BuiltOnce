export interface Shot {
  src: string;
  alt: string;
  /** How to frame it: a browser window or a phone. */
  frame: "browser" | "phone";
}

/** What owners come looking for. Work is sorted by these, never by kind of software. */
export const GOALS = [
  { key: "customers", label: "Win more customers", glyph: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" },
  { key: "staff", label: "Hire and train staff", glyph: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-3.8 2.8-6 6.5-6s6.1 2.2 6.5 6M18 8v6M15 11h6" },
  { key: "admin", label: "Cut down on admin", glyph: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.5 2" },
  { key: "numbers", label: "See how things are going", glyph: "M4 20h16M7 16v-4M12 16V7M17 16v-6" },
] as const;

export type Goal = (typeof GOALS)[number]["key"];

export const isGoal = (v: string | undefined): v is Goal => GOALS.some((g) => g.key === v);

export interface PortfolioItem {
  slug: string;
  name: string;
  tagline: string;
  /** The result, said plainly: the headline on work cards and case pages. */
  outcome: string;
  /** What someone can do with it, in one plain sentence: shown on work cards and under the headline. */
  now: string;
  /** What it helps a business do; empty for apps people use in their own lives. */
  helps: Goal[];
  /** An app for people in their own lives rather than for a business or team. */
  everyday?: boolean;
  category: "Web app" | "Mobile app" | "Dashboard" | "Website" | "Automation" | "AI tool" | "Internal tool";
  audience: string;
  problem: string;
  /** What it does now, for an owner to read: no names of tools or languages. */
  solution: string;
  /** How it's built, for a technical reader: folded away on the case page. */
  how?: string;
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
    outcome: "One system for hiring, visits and billing",
    now: "A new hire applies, signs and trains online, and the office can see it all.",
    helps: ["staff", "admin"],
    category: "Web app",
    audience: "Office staff, caregivers, job applicants, clients and case managers at a home care agency",
    problem:
      "A licensed Illinois home care agency had hiring, compliance, care visits, documents, phones and billing spread across notes, separate forms and memory. The state asks for certain training, documents and screening for every worker, and a missing one shows up at audit.",
    solution:
      "Everyone works from one system, and each person sees only their part of it. Forms are filled in, signed and filed online. Calls and texts are saved to the right record, reminders go out before anything is due, and invoices go to QuickBooks.",
    how:
      "One Next.js and TypeScript codebase on Postgres serves an internal operations console plus separate portals for applicants, caregivers, clients and case managers. Forms generate PDFs, collect e-signatures and file themselves into SharePoint. Calls and texts run through Twilio and are logged to the right record. Scheduled jobs send care and authorization reminders, check documents nightly and run monthly exclusion screening. Invoices sync to QuickBooks.",
    features: [
      "Separate sign-ins for office staff, caregivers, applicants, clients and case managers",
      "Forms that are signed online and file themselves",
      "Reminders before paperwork is due, and nightly checks for missing documents",
      "Calls and texts saved to the right person’s record",
      "Hiring from application to signed offer, all online",
      "Required training courses, with quizzes",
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
    outcome: "Every new contact gets a follow-up",
    now: "Scan a card, and a follow-up is ready for you to approve.",
    helps: ["customers"],
    category: "Mobile app",
    audience: "People who network at events: founders, consultants and salespeople",
    problem: "Business cards collected at events go cold. Notes get lost, follow-ups never get written, and nobody remembers who replied.",
    solution:
      "Scan a card with your phone and the details are read for you. A follow-up is drafted from your notes and waits for your OK, so nothing goes out without you. It watches for replies and tells you when someone has gone quiet.",
    how:
      "A native iOS app and a React web app on one Supabase backend. Cards are read with on-device OCR and cleaned up by Claude. Claude then drafts follow-ups from your notes, the event and your business’s voice, and nothing sends until you approve it. Replies are tracked through Gmail or Microsoft 365, and a digest flags leads that are going quiet.",
    features: [
      "Reads business cards with your phone’s camera",
      "Drafts emails and texts that wait for your OK",
      "Learns from the changes you make to its drafts",
      "Shows who has replied, and nudges you after 7 quiet days",
      "Keeps a separate list for each event and each business",
      "The same information on iPhone and the web",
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
    outcome: "Meals, workouts and habits in one app",
    now: "Plan dinner, and the grocery list fills itself in.",
    helps: [],
    everyday: true,
    category: "Mobile app",
    audience: "iPhone and Apple Watch users who cook and train",
    problem: "Planning meals, training and daily habits usually means juggling separate recipe, grocery, workout and habit apps that know nothing about each other.",
    solution:
      "One iPhone app plans meals, builds the grocery list, runs workouts and keeps track of habits. Iby, the coach, checks in morning and evening. It works without an account or a connection, and there’s an Apple Watch app for workouts.",
    how:
      "A native SwiftUI app that works offline without an account, with optional sign-in for sync. It combines recipes and meal planning, a grocery list that fills itself, guided workouts and habits, plus an Apple Watch app and a lock-screen Live Activity. Iby, the coach character, sends morning and evening check-ins and chats through a server function that calls Claude. A companion web tool turns video links into recipe and workout entries.",
    features: [
      "Cooking steps with timers, and a grocery list built from planned meals",
      "Guided workouts with timers and spoken cues",
      "Apple Watch app, with your workout on the lock screen",
      "A coach to chat with, and check-ins you can schedule",
      "Habits with streaks, reminders and flexible days",
      "Works offline; sign in only to sync or add friends",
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
    now: "Meeting notes turn into tasks with a name and a due date.",
    helps: ["admin", "numbers"],
    category: "Web app",
    audience: "A small project team",
    problem: "Decisions made in meetings depended on someone remembering to write them down, and tasks were scattered across spreadsheets, calendars and notes.",
    solution:
      "Paste in meeting notes, and the tasks, owners and due dates are picked out. They go into the task list the team already used, and changes made there come back. A list of what’s due goes out every weekday morning.",
    how:
      "Static pages backed by serverless functions and Postgres, synced across devices. It reads and writes a team’s existing Smartsheet task list in both directions, pulls in Google Calendar, and uses Claude to turn meeting notes and transcripts into tasks with owners and due dates. Scheduled jobs post a weekday deadline digest and send reminders.",
    features: [
      "Tasks, owners and due dates picked out of meeting notes",
      "Stays in step with the team’s own task list, both ways",
      "A list of what’s due every weekday at 7 AM",
      "Calendar and tasks together in one daily plan",
      "Reminders by text and on your phone",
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
    outcome: "Understand and remember what you read",
    now: "Ask a question and get the answer from your own highlights.",
    helps: [],
    everyday: true,
    category: "Web app",
    audience: "Readers and self-learners",
    problem: "Highlights in books and articles pile up without being understood or remembered.",
    solution:
      "Read books, PDFs and articles in one place and save what matters. Ask what a passage means, look up a word or take a quiz on it. You can also ask a question and get an answer drawn only from what you’ve saved.",
    how:
      "A React web app on Supabase with an EPUB and PDF reader and a web clipper, plus an iPhone app with a share extension and a Chrome extension. Claude explains passages in context, defines words, writes quizzes and tutors. An 'ask' feature answers questions only from your own saved highlights, using vector search, and cites them.",
    features: [
      "Books and PDFs with highlights and notes",
      "Explanations, definitions and quizzes on what you highlight",
      "Answers that come only from your saved highlights, and show which ones",
      "Saves new words and quizzes you on them",
      "Save from the app, your phone or your browser",
      "Reading goals, a year at a glance, and pages read aloud",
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
    outcome: "Status reports that update themselves",
    now: "Leads open a link and see where things stand, any time.",
    helps: ["numbers", "admin"],
    category: "Dashboard",
    audience: "Program leads at a public agency",
    problem:
      "Someone built slides by hand every time program leads wanted an update. The task list behind them couldn’t be shared, because it mixed internal notes with work meant for clients.",
    solution:
      "Each program has a private page that updates itself from the team’s task list through the work week. It shows what’s done, what’s open and what changed, and leaves out internal notes. Leads look whenever they like, and nobody builds slides.",
    how:
      "A scheduled job pulls the master Smartsheet task list, drops internal-only rows, groups work by program and builds a 'what changed' feed from cell history and comments. It then publishes one private dashboard per program at an unguessable link. Leads see live status without anyone building a deck.",
    features: [
      "A private page for each program, opened with its own link",
      "Internal notes and staff names never shown to clients",
      "A running list of what changed",
      "Summaries the team can edit themselves",
      "Updates itself through the work week",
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
    outcome: "Weekly reports collected without chasing",
    now: "Reminders go out on their own, and directors see every project together.",
    helps: ["numbers", "admin"],
    category: "Internal tool",
    audience: "Consultants, managers and directors at a consulting firm",
    problem: "Someone chased every project lead each week and typed the answers into a spreadsheet. Directors had nowhere to see all the projects together.",
    solution:
      "Each person fills in a short weekly report, their manager reviews it, and directors see every project in one view. Reminders go out automatically, past reports are easy to find, and a monthly summary is drafted for someone to check.",
    how:
      "A React app on Azure with serverless functions. Microsoft single sign-on assigns each person’s role from their security groups, and the data lives in SharePoint lists through Microsoft Graph, limited to one site. It sends reminders, keeps historic reports with print and PDF export, and drafts monthly summaries with Claude, falling back to a plain draft when the AI is unavailable.",
    features: [
      "A short weekly report for each person",
      "One place for managers to review them",
      "Every project in one view for directors",
      "Reminders that go out on their own",
      "Monthly summaries drafted for someone to check",
      "Past reports to search, print or save as a PDF",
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
    outcome: "A busy job search kept on one board",
    now: "Paste a job posting, and a tailored resume is ready to edit.",
    helps: [],
    everyday: true,
    category: "AI tool",
    audience: "A small team running a high-volume job search",
    problem:
      "A high-volume job search with helpers meant tracking applications, tailored resumes, cover letters and outreach across spreadsheets and inboxes, and duplicate applications slipped through.",
    solution:
      "Paste in a job posting and the details are filled in, with a warning if you’ve already applied. It drafts a resume and cover letter to match, keeps the team’s applications on one board, and runs practice interviews out loud with feedback.",
    how:
      "An installable web app backed by a Cloudflare Workers API. Paste a job posting and AI fills in the details, flags duplicates, scores the fit and tailors the resume and cover letter. Outreach emails are scheduled and sent through a connected Gmail account. A separate page runs voice mock interviews with follow-up questions and feedback on delivery.",
    features: [
      "Fills in the company, role and pay, and flags repeat applications",
      "A resume and cover letter matched to each job, ready to edit",
      "Finds contacts and schedules emails to them",
      "Applications, weekly goals and messages the team can share",
      "Practice interviews out loud, with feedback on pace and filler words",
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
    outcome: "See which referral visits bring in clients",
    now: "Log a visit, and follow it through to the client it brought in.",
    helps: ["customers", "numbers"],
    category: "Web app",
    audience: "Outreach reps, intake staff and managers at a home care agency",
    problem:
      "Reps’ visits to referral sources weren’t tied to the referrals, client starts and billed hours they produced. Referral records also carry health information and strict rules about what reps may see.",
    solution:
      "Each visit is linked to the referrals and new clients that came after it, so managers can see where business comes from. Client details stay hidden from people who don’t need them, and every view is recorded. Follow-up emails are drafted for the rep to check and send.",
    how:
      "A Next.js app on Postgres with invite-only sign-in. It follows each referral source through visits, referrals, starts and billed hours. Patient identifiers sit in a separate table reps can’t see, every view and change goes into an append-only audit log, and phone numbers, emails, ID numbers and birth dates are stripped from notes before anything reaches the AI. Drafted follow-ups land in the rep’s own Outlook Drafts folder; the app never sends mail itself.",
    features: [
      "Follow each referral source from first visit to billed hours",
      "Client details hidden from staff who don’t need them",
      "A record of who viewed or changed what",
      "Talking points and follow-up emails drafted for you",
      "Alerts when a new referral is due its first call",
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
    outcome: "A website built to be found in local search",
    now: "Families in 102 towns and neighborhoods get a page about their own area.",
    helps: ["customers"],
    category: "Website",
    audience: "Families looking for in-home care in Chicago and Cook County",
    problem: "A new home care agency needed to show up in local search and explain care options and payment to families in plain language.",
    solution:
      "A fast site in plain language, with a page for each town and neighborhood. Families can read about paying for care, check what help they may need and ask for it online. Job seekers can apply there too.",
    how:
      "A fast static site on a custom domain. Build scripts generate town-by-town landing pages from one shared template, so the header, navigation and footer stay identical everywhere. Alongside them: plain-language guides on paying for care, a care readiness assessment, a free-help finder, and job application and intake forms.",
    features: [
      "102 pages for towns and neighborhoods in the area",
      "8 guides to paying for care, from Medicaid to long-term care insurance",
      "A free check of what care someone may need",
      "Online forms for job applications and care requests",
      "A change to the layout reaches every page",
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
    outcome: "Screen limits that hold",
    now: "Answer a quick question to get back into a distracting app.",
    helps: [],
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
    now: "An alarm goes off before the meeting, with Join one tap away.",
    helps: [],
    everyday: true,
    category: "Mobile app",
    audience: "People with meeting-heavy calendars",
    problem: "Calendar notifications are easy to miss. Meetings don’t ring the way alarms do.",
    solution:
      "Ringleader reads your Outlook and Google calendars and sets real alarms before each meeting, as early as you choose. A Today view lists the day’s meetings with their alarms, and an up-next card counts down and puts the Join button one tap away.",
    features: [
      "Today view combining meetings from Outlook and Google calendars",
      "Alarms as early as you like, such as 10 and 2 minutes before",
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
    now: "Make your picks as you read, and keep them on your phone.",
    helps: [],
    everyday: true,
    category: "Web app",
    audience: "Voters, especially first-time and young voters",
    problem: "Working out what’s on your ballot, who is running and where to vote means digging across many sites.",
    solution:
      "Choose your state, add your ZIP code or address, and see what’s on your ballot. Read where each candidate stands and who funds them, make your picks as you go, and save them to your phone with your polling place. Ballot measures are explained in plain language.",
    how:
      "A React app on Supabase. Voters pick a state and can add a ZIP code or address to find their House district. The guide shows races, candidates’ positions and funding from public data, lets voters make picks as they read, and produces a signed Apple Wallet pass of their picks with their polling place, plus an Election Day reminder. Claude writes plain-language explainers for ballot measures.",
    features: [
      "Start with your state, then a ZIP code or address finds your House district",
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
    outcome: "See how long the money will last",
    now: "Try out a big purchase and see what it does to your savings.",
    helps: [],
    everyday: true,
    category: "Automation",
    audience: "Personal use",
    problem: "The budgeting app showed what had been spent, but couldn’t say how long the money would last or what a big purchase would do.",
    solution:
      "Spending is sorted by rules you can read and change. You can see how many months the money will last, try out different plans, and line up big purchases against what’s left over. An assistant answers questions about it.",
    how:
      "Python tools categorize transactions with a readable, versioned rule set, compute cash runway, model scenarios and queue planned purchases against actual surplus. A web app adds a Claude-powered assistant with daily cost caps, scheduled background reviews and a finance study course.",
    features: [
      "Sorts spending with rules you can read and change",
      "Shows how long the money will last, and where it goes",
      "Plans you can adjust, and a savings plan with dates",
      "A look back at what was worth it and what wasn’t",
      "An assistant that answers questions about your money",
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
    outcome: "Staff training that keeps client data private",
    now: "Staff learn the new system one step at a time, starting from their own role.",
    helps: ["staff"],
    category: "Website",
    audience: "Staff at a public agency moving to a new case management system",
    problem: "Staff moving to a new case management system needed task-by-task guidance, and real screenshots would have exposed client data.",
    solution:
      "Each lesson shows one step to a screen, and staff start from their own role. The screens are redrawn with sample data, so no client’s details appear. Longer lessons have a checklist that keeps your place.",
    how:
      "A static training site where each training shows one step per screen, with a role picker and links straight to a role’s path. The screens are drawn HTML mockups with sample data instead of real screenshots, and long trainings get an outline and checklist ticks.",
    features: [
      "One step on each screen, with Back and Next",
      "A starting point for each role",
      "Screens drawn with sample data only",
      "A page to practice a longer task",
      "New lessons are quick to add",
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
