import { PROJECT_TYPES, projectTypes, shortType, type ProjectType } from "../lib/requirements";

/*
 * Who we help, and the answers Start a project offers so nobody has to write
 * one. What someone can tick depends on the kind of project they chose and the
 * kind of business they run.
 */

export interface Business {
  key: string;
  /** On a tile in the form. */
  label: string;
  note: string;
  /** On Services, with what we do for them. */
  name: string;
  helps: string;
  glyph: string;
}

export const BUSINESSES = [
  {
    key: "construction",
    label: "Construction",
    note: "Builders and contractors",
    name: "Construction",
    helps: "Crew schedules, job progress, change orders and subcontractor paperwork",
    glyph: "M3 17.5h18V20H3zM5 17.5V15a7 7 0 0 1 14 0v2.5M10 13V6.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V13",
  },
  {
    key: "restaurant",
    label: "Restaurant",
    note: "Cafes, catering and bars",
    name: "Restaurants and cafes",
    helps: "Online orders, reservations, shift cover and food costs",
    glyph: "M6 3v6a3 3 0 0 0 6 0V3M9 3v18M18 21v-7h-3V8c0-2.8 1.4-4.6 3-5z",
  },
  {
    key: "home",
    label: "Home services",
    note: "Cleaning, repairs and lawns",
    name: "Home services",
    helps: "Quotes, routes, repeat visits and payment on the spot",
    glyph: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5.5h4V20",
  },
  {
    key: "agency",
    label: "Agency",
    note: "Care, staffing and support",
    name: "Agencies",
    helps: "Hiring, staff schedules, training, audits and billing",
    glyph: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.1 1.9 6.5 5.5M16 4.4a3.4 3.4 0 0 1 0 6.3M18 14.9c2 .7 3.2 2.4 3.5 5.1",
  },
  {
    key: "retail",
    label: "Shop",
    note: "In person or online",
    name: "Shops",
    helps: "An online store, stock counts, order updates and rewards",
    glyph: "M4.5 11.5V20h15v-8.5M3 9l1.8-5h14.4L21 9a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM9.5 20v-5h5v5",
  },
  {
    key: "salon",
    label: "Salon or spa",
    note: "Hair, nails and beauty",
    name: "Salons and spas",
    helps: "Online booking, fewer no-shows, gift cards and commissions",
    glyph: "M6.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 15.6L16.5 4M16 15.6L7.5 4",
  },
  {
    key: "gym",
    label: "Gym or studio",
    note: "Fitness, dance and classes",
    name: "Gyms and studios",
    helps: "Class sign-ups, memberships, check-ins and missed payments",
    glyph: "M7.5 6v12M16.5 6v12M4.5 8.5v7M19.5 8.5v7M7.5 12h9M2.5 11v2M21.5 11v2",
  },
  {
    key: "auto",
    label: "Auto shop",
    note: "Repairs, tires and detailing",
    name: "Auto shops",
    helps: "Repair approvals, vehicle history, parts and service reminders",
    glyph: "M4 16.5v-4l2-5.5h12l2 5.5v4zM4 12.5h16M6 16.5V19M18 16.5V19M7.5 14.5h.01M16.5 14.5h.01",
  },
  {
    key: "clinic",
    label: "Clinic",
    note: "Medical, dental and therapy",
    name: "Clinics",
    helps: "Appointments, patient forms, reminders and staff licenses",
    glyph: "M12 8v8M8 12h8M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z",
  },
  {
    key: "office",
    label: "Office or firm",
    note: "Law, tax and real estate",
    name: "Offices and firms",
    helps: "Client files, deadlines, signatures and time tracking",
    glyph: "M4 8h16v11.5H4zM9 8V5h6v3M4 13h16M12 12v2.5",
  },
  {
    key: "nonprofit",
    label: "Nonprofit",
    note: "Programs, schools, churches",
    name: "Nonprofits and schools",
    helps: "Volunteers, donations, events and reports for funders",
    glyph: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z",
  },
  {
    key: "other",
    label: "Something else",
    note: "We work with all kinds",
    name: "Any other business",
    helps: "Tell us what slows you down and we’ll start there",
    glyph: "M12 5v14M5 12h14",
  },
] as const satisfies readonly Business[];

export type BusinessKey = (typeof BUSINESSES)[number]["key"];

export function isBusiness(v: unknown): v is BusinessKey {
  return BUSINESSES.some((b) => b.key === v);
}

/** Something to tick, or [something, the everyday answer it takes the place of]. */
type Need = string | [string, string];

export interface NeedSet {
  ask: string;
  /** Seven answers that suit any business. */
  all: string[];
  /** The ones a kind of business would expect to see, which come first. */
  by: Partial<Record<BusinessKey, Need[]>>;
}

/** Shared by a process review and by anyone who hasn't settled on a kind of project. */
const EVERYDAY: Omit<NeedSet, "ask"> = {
  all: ["Hiring and onboarding", "Making schedules", "Billing and payroll", "Paperwork and signatures", "Calls and emails", "Reports", "Finding new clients"],
  by: {
    construction: [["Scheduling crews", "Making schedules"], "Keeping track of jobs", ["Estimates and change orders", "Reports"]],
    restaurant: [
      ["Covering shifts", "Making schedules"],
      ["Ordering and inventory", "Paperwork and signatures"],
      ["Taking orders and reservations", "Calls and emails"],
      ["Bringing in more customers", "Finding new clients"],
    ],
    home: [["Planning routes", "Making schedules"], ["Writing quotes", "Reports"], ["Getting paid on time", "Billing and payroll"]],
    agency: [["Getting ready for audits", "Reports"]],
    retail: [["Tracking stock", "Reports"], ["Packing and shipping orders", "Paperwork and signatures"], ["Bringing in more customers", "Finding new clients"]],
    salon: [["Taking bookings", "Calls and emails"], ["Filling empty appointments", "Paperwork and signatures"], ["Working out commissions", "Reports"]],
    gym: [["Filling classes", "Making schedules"], ["Collecting membership fees", "Paperwork and signatures"], ["Keeping members", "Reports"], ["Finding new members", "Finding new clients"]],
    auto: [["Keeping customers updated", "Calls and emails"], ["Finding and ordering parts", "Paperwork and signatures"], ["Planning the day’s jobs", "Making schedules"]],
    clinic: [["Booking appointments", "Calls and emails"], ["Patient paperwork", "Paperwork and signatures"], ["Finding new patients", "Finding new clients"]],
    office: [["Keeping track of deadlines", "Making schedules"], ["Finding files", "Reports"]],
    nonprofit: [["Organizing volunteers", "Making schedules"], ["Reports for funders", "Reports"], ["Raising donations", "Finding new clients"]],
  },
};

export type NeedKey = Exclude<ProjectType, "other"> | "general";

export const NEED_SETS: Record<NeedKey, NeedSet> = {
  web_app: {
    ask: "What do you need to manage in one place?",
    all: ["Staff schedules", "Client records", "Hiring and onboarding", "Forms and signatures", "Billing and payroll", "Tasks and deadlines", "Reports"],
    by: {
      construction: [
        ["Crew schedules", "Staff schedules"],
        ["Job progress and deadlines", "Tasks and deadlines"],
        "Hours and costs for each job",
        "Estimates and change orders",
        "Subcontractor paperwork",
      ],
      restaurant: [
        ["Shifts and time off", "Staff schedules"],
        ["Inventory and ordering", "Client records"],
        "Reservations and catering",
        ["Tips and payroll", "Billing and payroll"],
        "Food safety checklists",
      ],
      home: [["Jobs and routes", "Staff schedules"], "Quotes and invoices", ["Customer history", "Client records"], "Repeat visits"],
      agency: ["Licenses and expiry dates", "Notes from staff"],
      retail: [["Stock and suppliers", "Tasks and deadlines"], "Orders and returns", ["Customer records", "Client records"]],
      salon: ["Appointments", ["Client history and notes", "Client records"], ["Products and stock", "Tasks and deadlines"], ["Commissions and tips", "Billing and payroll"]],
      gym: [["Class schedules", "Staff schedules"], "Memberships and renewals", ["Member check-ins", "Client records"], ["Waivers", "Forms and signatures"], "Trainer bookings"],
      auto: ["Repair orders", "Estimates and approvals", ["Vehicle history", "Client records"], ["Parts and suppliers", "Tasks and deadlines"]],
      clinic: ["Appointments", ["Patient forms and records", "Client records"], "Licenses and expiry dates"],
      office: [["Client files and documents", "Client records"], ["Cases and deadlines", "Tasks and deadlines"], "Time tracking"],
      nonprofit: ["Programs and events", "Volunteers", "Donations and grants", ["Member records", "Client records"]],
    },
  },
  website: {
    ask: "What do you need from your website?",
    all: ["More calls", "A better spot on Google", "A more professional look", "Online booking", "Online payments", "Job applications", "Control of our own site"],
    by: {
      construction: ["Photos of our work", ["Quote requests", "Online booking"]],
      restaurant: [["Online orders", "Online payments"], ["Reservations", "Online booking"], ["A menu we can update", "More calls"]],
      home: ["Quote requests", "A map of where we work"],
      retail: [["An online store", "Online payments"], ["Stock that’s up to date", "Online booking"]],
      salon: ["Photos of our work", ["Gift card sales", "Online payments"]],
      gym: [["Class sign-ups", "Online booking"], ["Memberships sold online", "Online payments"], ["Free trial requests", "More calls"]],
      auto: [["Appointment requests", "Online booking"], "Prices for common repairs"],
      clinic: ["New patient forms"],
      office: [["Consultation requests", "Online booking"]],
      nonprofit: [["Online donations", "Online payments"], ["Event sign-ups", "Online booking"], ["Volunteer sign-ups", "More calls"]],
    },
  },
  advertising: {
    ask: "What would you like more of?",
    all: ["Calls from new clients", "Referrals", "Reviews", "Job applicants", "Repeat business", "Website visits", "Work in a new area"],
    by: {
      construction: ["Quote requests", "Bigger jobs"],
      restaurant: [
        ["Reservations", "Calls from new clients"],
        ["Online orders", "Website visits"],
        ["Catering orders", "Referrals"],
        ["Customers on slow days", "Work in a new area"],
      ],
      home: ["Quote requests", ["Weekly and monthly clients", "Repeat business"]],
      retail: [["Customers in the store", "Calls from new clients"], ["Online sales", "Referrals"], ["Customers on slow days", "Work in a new area"]],
      salon: [["New bookings", "Calls from new clients"], ["Bookings on quiet days", "Work in a new area"], ["Gift card sales", "Website visits"]],
      gym: [["New members", "Calls from new clients"], ["Trial visits", "Website visits"], ["Past members coming back", "Repeat business"]],
      auto: [["Booked repairs", "Calls from new clients"], ["Fleet and business accounts", "Work in a new area"]],
      clinic: [["New patients", "Calls from new clients"]],
      nonprofit: [["Donations", "Calls from new clients"], ["Volunteers", "Repeat business"], ["Event guests", "Work in a new area"]],
    },
  },
  automation: {
    ask: "What do you keep doing by hand?",
    all: ["Copying details between systems", "Sending reminders", "Chasing signatures", "Making schedules", "Creating invoices", "Adding up hours", "Building reports"],
    by: {
      construction: [["Scheduling crews", "Making schedules"], "Sending job updates", ["Collecting insurance papers", "Chasing signatures"]],
      restaurant: [["Planning shifts", "Making schedules"], ["Counting stock", "Chasing signatures"], ["Ordering from suppliers", "Creating invoices"]],
      home: [["Following up on quotes", "Chasing signatures"], ["Planning routes", "Making schedules"], "Asking for reviews"],
      agency: ["Checking for expired documents"],
      retail: [["Updating stock", "Chasing signatures"], ["Reordering from suppliers", "Creating invoices"], ["Sending order updates", "Making schedules"]],
      salon: [["Confirming appointments", "Creating invoices"], ["Reminding clients to rebook", "Chasing signatures"]],
      gym: [["Renewing memberships", "Creating invoices"], ["Following up missed payments", "Chasing signatures"]],
      auto: [["Sending service reminders", "Sending reminders"], ["Calling when a car is ready", "Chasing signatures"], ["Ordering parts", "Making schedules"]],
      clinic: ["Confirming appointments"],
      nonprofit: [["Thanking donors", "Creating invoices"]],
    },
  },
  mobile_app: {
    ask: "What should people be able to do in the app?",
    all: ["See their schedule", "Clock in and out", "Fill out forms", "Book appointments", "Get reminders", "Send messages", "Upload photos and documents"],
    by: {
      construction: [["Send photos from the job", "Upload photos and documents"], ["Write daily logs", "Book appointments"], "Report a safety issue"],
      restaurant: [["Order ahead", "Fill out forms"], ["Book a table", "Book appointments"], ["Earn rewards", "Upload photos and documents"], ["Swap shifts", "Send messages"]],
      home: [["See the day’s route", "Book appointments"], ["Send before and after photos", "Upload photos and documents"], "Take payment on site"],
      agency: [["Write their notes", "Book appointments"]],
      retail: [["Shop and pay", "Fill out forms"], ["Earn rewards", "Upload photos and documents"], ["Track an order", "Book appointments"]],
      salon: [["Buy gift cards", "Fill out forms"], ["Earn rewards", "Upload photos and documents"]],
      gym: [["Book classes", "Book appointments"], ["Check in at the door", "Clock in and out"], ["Track their progress", "Upload photos and documents"], ["Pay membership fees", "Fill out forms"]],
      auto: [["Approve a repair", "Fill out forms"], ["Check on their car", "See their schedule"]],
      nonprofit: [["Sign up for events", "Book appointments"], ["Donate", "Clock in and out"]],
    },
  },
  dashboard: {
    ask: "Which numbers do you need to see?",
    all: ["Money in and out", "Unpaid invoices", "Staff hours", "Open shifts", "New clients", "Overdue paperwork", "Where clients come from"],
    by: {
      construction: ["Job costs against budget", ["Hours on each job", "Staff hours"], ["Jobs behind schedule", "Open shifts"]],
      restaurant: [
        ["Sales by day", "Unpaid invoices"],
        ["Food costs", "Overdue paperwork"],
        ["Labor costs", "Staff hours"],
        ["Best-selling dishes", "New clients"],
        ["Online orders", "Where clients come from"],
      ],
      home: [["Jobs booked this month", "Open shifts"], ["Quotes won and lost", "Overdue paperwork"]],
      retail: [["Sales by day", "Unpaid invoices"], ["Best sellers", "Overdue paperwork"], ["Stock running low", "New clients"], ["Where customers come from", "Where clients come from"]],
      salon: [["Sales by stylist", "Unpaid invoices"], ["Empty appointments", "Open shifts"], ["Clients who haven’t returned", "Overdue paperwork"]],
      gym: [["Active members", "New clients"], ["Cancellations", "Overdue paperwork"], ["Class attendance", "Open shifts"], ["Missed payments", "Unpaid invoices"]],
      auto: [["Cars in the shop", "Open shifts"], ["Hours billed", "Staff hours"], ["Parts costs", "Overdue paperwork"]],
      clinic: [["New patients", "New clients"], ["Missed appointments", "Where clients come from"]],
      office: [["Billable hours", "Staff hours"], ["Open cases", "Open shifts"]],
      nonprofit: [["Donations and grants", "Unpaid invoices"], ["People served", "New clients"], ["Volunteer hours", "Open shifts"]],
    },
  },
  elearning: {
    ask: "What should the training cover?",
    all: ["New staff orientation", "Required yearly training", "Safety", "Company policies", "How to use our software", "Working with customers", "Tests and certificates"],
    by: {
      construction: [["Job site safety", "Safety"], "Using equipment"],
      restaurant: [["Food safety", "Safety"], "Menu and recipes", ["Opening and closing", "Company policies"]],
      home: [["Working in people’s homes", "Company policies"], "Using equipment"],
      retail: [["Opening and closing", "Company policies"], "Product knowledge"],
      salon: [["Hygiene", "Safety"], "Products and techniques"],
      gym: [["First aid and safety", "Safety"], "Leading a class"],
      auto: [["Shop safety", "Safety"], "Repair procedures"],
      nonprofit: ["Volunteer training"],
    },
  },
  ai_tool: {
    ask: "What work would you like help with?",
    all: ["Writing up notes", "Reading long documents", "Drafting emails", "Answering common questions", "Finding information quickly", "Checking paperwork for mistakes", "Summing up meetings"],
    by: {
      construction: ["Drafting estimates and proposals", ["Writing daily logs", "Writing up notes"]],
      restaurant: [["Answering calls and messages", "Answering common questions"], ["Replying to reviews", "Reading long documents"], ["Planning orders and stock", "Summing up meetings"]],
      home: [["Drafting quotes", "Reading long documents"], ["Answering calls and messages", "Answering common questions"]],
      retail: [["Writing product descriptions", "Writing up notes"], ["Replying to reviews", "Reading long documents"]],
      salon: [["Replying to reviews", "Reading long documents"], ["Writing social media posts", "Writing up notes"]],
      gym: [["Writing social media posts", "Writing up notes"], ["Answering calls and messages", "Answering common questions"]],
      auto: [["Explaining repairs to customers", "Writing up notes"], ["Answering calls and messages", "Answering common questions"]],
      nonprofit: [["Drafting grant applications", "Summing up meetings"]],
    },
  },
  small_job: {
    ask: "What needs fixing?",
    all: ["Something stopped working", "The website is out of date", "A form doesn’t send", "Pages load slowly", "Our emails go to spam", "We’re locked out of an account", "We need a small change"],
    by: {
      restaurant: [["The menu is out of date", "A form doesn’t send"], ["Google shows the wrong hours", "Our emails go to spam"]],
      retail: [["Google shows the wrong hours", "Our emails go to spam"]],
      salon: [["Google shows the wrong hours", "Our emails go to spam"], ["The booking link is broken", "A form doesn’t send"]],
      gym: [["The class schedule is wrong", "A form doesn’t send"]],
      auto: [["Google shows the wrong hours", "Our emails go to spam"]],
    },
  },
  process_audit: { ask: "What takes up too much time?", ...EVERYDAY },
  general: { ask: "What would you like to make easier?", ...EVERYDAY },
};

/** Over the options when someone chose more than one kind of project; each group then has its own question. */
export const SEVERAL = "What do you need most?";

/** For anyone who'd rather not choose. */
export const TALK = "Let’s talk it through";

/** How many to offer: a full screen for one kind of project, fewer each for several. */
export const NEED_MAX = { one: 7, several: 5 };

/** The kinds of project that have their own answers, or the everyday ones when none was named. */
export function needSetsFor(types: readonly ProjectType[]): NeedKey[] {
  const keys = types.filter((t): t is Exclude<ProjectType, "other"> => t !== "other");
  return keys.length ? keys : ["general"];
}

/** What to offer: this business's own answers first, then the ones that suit anybody. (QUIZ_JS does the same in the browser.) */
export function needsFor(key: NeedKey, business: BusinessKey | undefined, max = NEED_MAX.one): string[] {
  const set = NEED_SETS[key];
  const own = (business && set.by[business]) || [];
  const replaced = new Set(own.flatMap((n) => (typeof n === "string" ? [] : [n[1]])));
  return [...own.map((n) => (typeof n === "string" ? n : n[0])), ...set.all.filter((n) => !replaced.has(n))].slice(0, max);
}

/** A ticked answer as the form sends it. */
export const needValue = (key: NeedKey | "talk", text: string) => `${key}|${text}`;

/** The ticked answers we recognize, each with its kind of project when they chose several. */
export function readNeeds(raw: string, types: readonly ProjectType[]): string[] {
  const out = new Set<string>();
  for (const line of raw.split("\n")) {
    const [key, text] = line.split("|") as [NeedKey, string | undefined];
    const set = Object.hasOwn(NEED_SETS, key) ? NEED_SETS[key] : undefined;
    if (!set || !text) continue;
    if (![...set.all, ...Object.values(set.by).flatMap((l) => l.map((n) => (typeof n === "string" ? n : n[0])))].includes(text)) continue;
    out.add(types.length > 1 && Object.hasOwn(PROJECT_TYPES, key) ? `${shortType(key as ProjectType)}: ${text}` : text);
  }
  return [...out];
}

/**
 * Turns the form's ticks into the words the rest of the app reads: `needs` (one
 * to a line), `type` (one or more, most important first), `business` by name.
 */
export function foldNeeds(values: Record<string, string>): Record<string, string> {
  const { need = "", ...out } = values;
  const types = projectTypes(out.type);
  out.type = types.join(",");
  out.needs = readNeeds(need, types).join("\n");
  const business = BUSINESSES.find((b) => b.key === out.business && b.key !== "other");
  out.business = business?.label ?? "";
  if (need.split("\n").includes(needValue("talk", TALK))) out.details = [out.details, `${TALK}.`].filter(Boolean).join("\n\n");
  return out;
}
