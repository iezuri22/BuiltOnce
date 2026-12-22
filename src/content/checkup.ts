/*
 * The check-up on /insights: five parts of a business, two things that are true
 * when each is going well. The part with the fewest ticks is where to start.
 */
export interface CheckArea {
  key: string;
  name: string;
  /** Finishes "Start with …". */
  start: string;
  ticks: [string, string];
  why: string;
  guide: string;
  /** What Start a project opens with. */
  type: string;
}

export const CHECKUP: CheckArea[] = [
  {
    key: "customers",
    name: "Customers",
    start: "finding customers",
    ticks: ["People who look us up see the right hours, photos and reviews", "Customers can book or ask for a quote online"],
    why: "People have to find you and reach you before anything else can happen.",
    guide: "why-customers-call-someone-else",
    type: "website,advertising",
  },
  {
    key: "money",
    name: "Money",
    start: "getting paid",
    ticks: ["Invoices go out the day the work is done", "Customers can pay from their phone"],
    why: "The work is already done, so this is money you’ve earned and don’t have yet.",
    guide: "how-to-get-paid-sooner",
    type: "automation",
  },
  {
    key: "staff",
    name: "Staff",
    start: "your staff",
    ticks: ["Everyone knows their hours a week ahead", "New hires learn the job without slowing everyone down"],
    why: "Good people notice when the job is harder than it needs to be.",
    guide: "what-makes-good-staff-stay",
    type: "web_app",
  },
  {
    key: "time",
    name: "Time",
    start: "saving time",
    ticks: ["We type each detail in only once", "I can see how the month is going without asking anyone"],
    why: "Find the task that comes up most often and take that one off your list.",
    guide: "what-to-automate-first",
    type: "automation",
  },
  {
    key: "control",
    name: "Control",
    start: "staying in control",
    ticks: ["The website, domain and logins are in our name", "We hear about renewals and deadlines early"],
    why: "These are easy to sort out now and hard to sort out in a hurry.",
    guide: "do-you-own-your-website",
    type: "website",
  },
];
