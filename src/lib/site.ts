/**
 * Everything public-facing that you'd want to edit lives here:
 * contact details, services, portfolio, and maintenance plan pricing.
 */

export const site = {
  name: "Built Once",
  owner: "Ifeanyi Ezurike",
  tagline: "Built right the first time.",
  description:
    "Built Once is Ifeanyi Ezurike's independent tech practice in Chicago: custom apps, operations platforms, CRM and Microsoft 365 implementations, dashboards, AI automation and websites, scoped clearly and maintained for the long run.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://builtonce.org",
  email: "ifeanyi.builds@gmail.com",
  location: "Chicago, IL",
  linkedin: "https://www.linkedin.com/in/ezurike",
  github: "https://github.com/iezuri22",
  appStore: "https://apps.apple.com/us/developer/ifeanyichukwu-ezurike/id6804922109",
  // Default hourly rate used when Built Once prices a plan. Editable per project.
  defaultHourlyRate: Number(process.env.DEFAULT_HOURLY_RATE ?? 125),
  responseTime: "within one business day",
};

export const services = [
  {
    slug: "apps",
    title: "Custom web and mobile apps",
    blurb:
      "Client portals, internal tools and iPhone apps, designed around how your team actually works and shipped to production.",
    examples: ["Next.js and TypeScript web apps", "Native iOS apps on the App Store", "Portals for staff, clients and partners"],
  },
  {
    slug: "operations",
    title: "Operations platforms",
    blurb:
      "One system for hiring, compliance, scheduling, documents, phones and billing, so the routine work runs itself.",
    examples: ["Role-based portals", "Document generation and e-signature", "Scheduled jobs and reminders"],
  },
  {
    slug: "crm",
    title: "CRM and Microsoft 365 implementation",
    blurb:
      "Discovery, requirements, configuration, testing, training and adoption for Salesforce, CRMs, SharePoint and Entra ID.",
    examples: ["Salesforce administration", "SharePoint and Microsoft Graph", "Rollouts with training for thousands of users"],
  },
  {
    slug: "dashboards",
    title: "Dashboards and reporting",
    blurb:
      "Live dashboards that replace manual status decks, pulling from the tools you already use like Smartsheet and SharePoint.",
    examples: ["Per-client private dashboards", "Smartsheet and Notion sync", "Executive portfolio views"],
  },
  {
    slug: "ai",
    title: "AI automation",
    blurb:
      "Practical AI with a person in control: meeting notes into tasks, inbox triage, drafted follow-ups and reports.",
    examples: ["Claude-powered extraction and drafting", "Review queues and guardrails", "Cost-predictable model choices"],
  },
  {
    slug: "websites",
    title: "Websites that convert",
    blurb:
      "Fast, well-structured websites for organizations and small businesses, with SEO and analytics set up from day one.",
    examples: ["Design and build", "Vendor selection and oversight", "SEO and lead capture"],
  },
] as const;

export type PortfolioItem = {
  slug: string;
  title: string;
  category: "Platform" | "Enterprise" | "Dashboards" | "iOS app" | "AI" | "Website";
  oneLiner: string;
  problem: string;
  solution: string;
  outcomes: string[];
  stack: string[];
  image?: string;
  link?: { label: string; href: string };
  featured?: boolean;
};

export const portfolio: PortfolioItem[] = [
  {
    slug: "vitaltouch-operations",
    title: "VitalTouch operations platform",
    category: "Platform",
    oneLiner: "The system a licensed Illinois home care agency runs on: hiring, compliance, care visits, documents, phones and billing.",
    problem:
      "A growing home care agency was running on paper forms, spreadsheets and inboxes, with strict Illinois licensing rules to follow and no single place to see who was compliant.",
    solution:
      "I scoped, designed and built one platform with a portal for every role. Forms generate branded PDFs, collect e-signatures and file themselves into SharePoint. Calls and texts are logged to the right record, and ten scheduled jobs handle reminders, screenings and syncs.",
    outcomes: ["168 screens live in production", "186 API endpoints and integrations", "28 automated test suites", "Invoices flow straight to QuickBooks"],
    stack: ["Next.js", "TypeScript", "Postgres (Neon)", "Drizzle", "Microsoft Graph", "Twilio", "QuickBooks"],
    image: "/work/img-vtd-dash.jpg",
    featured: true,
  },
  {
    slug: "crm-rollout",
    title: "15-department CRM rollout",
    category: "Enterprise",
    oneLiner: "Moved 15 departments, 200,000+ records and 2,000+ users of a large public agency onto one system.",
    problem:
      "Fifteen departments worked out of scattered tools, with no shared view of clients or work and compliance rules living in people's heads.",
    solution:
      "I ran discovery with every department, turned it into user stories and acceptance criteria, configured forms, workflows and permissions, oversaw the Salesforce integration and trained the users.",
    outcomes: ["2,000+ users trained and live", "Engagement up 23% after launch", "Support moved to self-service intake"],
    stack: ["CRM configuration", "Salesforce", "UAT", "Training curriculum"],
    featured: true,
  },
  {
    slug: "program-dashboards",
    title: "Live dashboards for 11 programs",
    category: "Dashboards",
    oneLiner: "Private, auto-refreshing status dashboards that replaced manual status decks.",
    problem: "Program leads waited on hand-built status decks that were out of date the moment they were sent.",
    solution:
      "Each program got its own private dashboard that refreshes from the shared Smartsheet task list throughout the day, with a change feed and meeting notes.",
    outcomes: ["11 programs on live dashboards", "Refreshes every 10 minutes", "No more manual status decks"],
    stack: ["Smartsheet API", "GitHub Actions", "Notion API"],
    image: "/work/img-portal-dash.jpg",
    featured: true,
  },
  {
    slug: "war-room",
    title: "War Room",
    category: "AI",
    oneLiner: "A project command center that turns meeting discussion into owned, tracked work.",
    problem: "Action items died between the end of a meeting and the team's system of record.",
    solution:
      "Claude extracts action items with owners and due dates from meeting notes. A two-way Smartsheet sync keeps the team's existing sheets as the source of truth, and Google Calendar builds a daily plan.",
    outcomes: ["Two-way Smartsheet sync", "Meeting notes to tasks in seconds", "Automated deadline reminders"],
    stack: ["Vercel functions", "Neon Postgres", "Claude API", "Smartsheet API", "Google OAuth"],
    image: "/work/img-portal-tasks.jpg",
    featured: true,
  },
  {
    slug: "status-reporting",
    title: "Status reporting platform",
    category: "Enterprise",
    oneLiner: "Consultants file weekly updates, managers review, directors see the whole portfolio, and AI drafts the monthly report.",
    problem: "Monthly delivery reports took days of copy and paste from scattered weekly updates.",
    solution:
      "A Microsoft 365-native app with Entra ID sign-in and SharePoint Lists storage. Claude drafts the monthly delivery report from the weekly updates for a person to review.",
    outcomes: ["Single sign-on with Microsoft accounts", "Monthly report drafted automatically", "Portfolio view for directors"],
    stack: ["Entra ID SSO", "SharePoint Lists", "Microsoft Graph", "Azure Functions", "Claude API"],
    image: "/work/img-portal-feed.jpg",
  },
  {
    slug: "please-follow-up",
    title: "Please Follow-Up",
    category: "iOS app",
    oneLiner: "Scan a business card, and AI drafts the follow-up in your own voice. On the App Store.",
    problem: "Great conversations at events turn into cold leads because nobody follows up in time.",
    solution:
      "On-device OCR plus Claude vision reads the card, reminders nudge you three hours later, and drafted emails and texts wait for your approval. Replies are tracked so no lead goes cold.",
    outcomes: ["Live on the App Store", "Gmail send and reply detection", "Engagement dashboard for every lead"],
    stack: ["SwiftUI", "SwiftData", "Vision", "Claude API", "Gmail API"],
    image: "/work/img-pfu-follow2.jpg",
    link: { label: "App Store", href: "https://apps.apple.com/us/app/please-follow-up/id6804922107" },
  },
  {
    slug: "ringleader",
    title: "Ringleader",
    category: "iOS app",
    oneLiner: "Meetings become real iPhone alarms, so you never miss a call. On the App Store.",
    problem: "Calendar notifications are easy to miss. Alarms are not.",
    solution: "Ringleader reads your calendar and sets real alarms before every call.",
    outcomes: ["Live on the App Store"],
    stack: ["Swift", "SwiftUI"],
    link: { label: "App Store", href: "https://apps.apple.com/us/app/ringleader-meeting-alarms/id6820398709" },
  },
  {
    slug: "iby",
    title: "Iby",
    category: "iOS app",
    oneLiner: "An accountability partner for meals, workouts and habits. On the App Store.",
    problem: "Habit apps track. They rarely hold you accountable.",
    solution: "Iby keeps meals, workouts and habits in one place and checks in like a partner would.",
    outcomes: ["Live on the App Store"],
    stack: ["Swift", "SwiftUI"],
    link: { label: "App Store", href: "https://apps.apple.com/us/app/iby-meals-workouts-habits/id6818655925" },
  },
  {
    slug: "burnout",
    title: "Burnout",
    category: "iOS app",
    oneLiner: "Screen Time limits that actually hold.",
    problem: "Built-in Screen Time limits are one tap away from being ignored.",
    solution: "Burnout uses Apple's Screen Time controls to set limits that stick.",
    outcomes: ["Native iPhone app"],
    stack: ["Swift", "Screen Time API"],
  },
  {
    slug: "event-shots",
    title: "Event Shots",
    category: "iOS app",
    oneLiner: "Snap an event flyer and it lands on your calendar as Going, Maybe or Hold. On the App Store.",
    problem: "Event flyers get photographed and forgotten in the camera roll.",
    solution: "Event Shots reads the flyer and creates the calendar event in one tap.",
    outcomes: ["Live on the App Store"],
    stack: ["Swift", "SwiftUI"],
    link: { label: "App Store", href: "https://apps.apple.com/us/app/event-shots-flyer-to-calendar/id6830022758" },
  },
  {
    slug: "ez-reader",
    title: "EZ-Reader",
    category: "AI",
    oneLiner: "A reader and research clipper that explains passages, defines words and quizzes you on what you highlighted.",
    problem: "Highlights pile up without turning into understanding.",
    solution:
      "Ten Supabase edge functions, six of them Claude services, power explanations, definitions, quizzes and tutoring across iPhone, web and a browser extension.",
    outcomes: ["iPhone app, web app and browser extension", "Quiz engine built from what the reader struggled with"],
    stack: ["React", "Supabase", "Edge functions", "Claude API", "Swift"],
  },
  {
    slug: "vitaltouch-website",
    title: "VitalTouch Health Network website",
    category: "Website",
    oneLiner: "A modern, conversion-focused redesign for a home care agency.",
    problem: "The old site looked dated and didn't turn visitors into inquiries.",
    solution: "A full redesign with clear service pages, trust signals and lead capture wired into the agency's pipeline.",
    outcomes: ["Leads flow into the operations platform"],
    stack: ["Web design", "SEO"],
    image: "/work/vitaltouch.webp",
    link: { label: "Visit site", href: "https://vitaltouchcares.com" },
  },
  {
    slug: "nfbpa-chicago",
    title: "NFBPA Chicago website",
    category: "Website",
    oneLiner: "A complete website revamp for the National Forum for Black Public Administrators, Chicago Chapter.",
    problem: "The chapter needed a site that matched its standing and made events and membership easy to find.",
    solution: "As Technology Chair, I led a full revamp of the site's structure, design and content.",
    outcomes: ["Clear paths to membership and events"],
    stack: ["Web design", "Content strategy"],
    image: "/work/nfbpa-chicago.webp",
    link: { label: "Visit site", href: "https://www.nfbpa-chicago.org" },
  },
  {
    slug: "kelly-home-health",
    title: "Kelly Home Health Care",
    category: "Website",
    oneLiner: "Vendor selection and project oversight so every requirement was actually delivered.",
    problem: "A healthcare business needed a new site but didn't want to gamble on the wrong vendor.",
    solution: "I guided vendor selection and served as the client's technical liaison through delivery.",
    outcomes: ["Requirements delivered as specified"],
    stack: ["Vendor selection", "Project oversight"],
    image: "/work/kelly-home-health.webp",
  },
];

export type MaintenanceTier = {
  id: string;
  name: string;
  monthlyCents: number;
  for: string;
  includes: string[];
  highlight?: boolean;
};

/** Monthly maintenance plans. Prices are starting points: edit to taste. */
export const maintenanceTiers: MaintenanceTier[] = [
  {
    id: "care",
    name: "Care",
    monthlyCents: 15000,
    for: "Websites and small apps",
    includes: [
      "Hosting, domain and SSL monitoring",
      "Security and dependency updates",
      "Uptime monitoring and backups",
      "Up to 2 hours of small changes a month",
      "Response within 2 business days",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    monthlyCents: 45000,
    for: "Business apps and portals",
    includes: [
      "Everything in Care",
      "Up to 6 hours of changes and improvements a month",
      "Monthly analytics and health report",
      "Integration monitoring (Stripe, Microsoft 365, Twilio and more)",
      "Response within 1 business day",
    ],
    highlight: true,
  },
  {
    id: "partner",
    name: "Partner",
    monthlyCents: 120000,
    for: "Platforms your business runs on",
    includes: [
      "Everything in Growth",
      "Up to 16 hours of development a month",
      "Quarterly roadmap and planning session",
      "Priority same-day response",
      "Staff training and documentation updates",
    ],
  },
];

export const process_ = [
  { step: "Discover", text: "We talk through goals, how the work happens today, and what success looks like. I turn the conversation into written requirements you can react to." },
  { step: "Plan", text: "You get a phased plan with a timeline and a fixed price for each phase, so you always know what's next and what it costs." },
  { step: "Build", text: "I build one phase at a time with regular demos. You pay as each phase starts, never for work you haven't seen." },
  { step: "Launch", text: "Hands-on testing, a staged rollout, documentation and training so your team actually adopts it." },
  { step: "Maintain", text: "A monthly plan keeps it secure, up to date and improving, with a set number of hours for changes each month." },
];
