import type { ProjectType } from "../lib/requirements";
import type { BusinessKey } from "./needs";

/*
 * What Services is about: the owner's day and what they want more of. Every line
 * says how things go for them, never what we sell. The themes are the ones owners
 * name in surveys: finding customers, late payments, keeping staff, hours of
 * admin, rising costs, and nobody in-house who does tech.
 */

/** Four moments from a day that goes well, for each kind of business. */
export const DAYS: Record<BusinessKey, [time: string, moment: string][]> = {
  construction: [
    ["6:30 am", "Every crew knows where to be"],
    ["11:00 am", "The client signs the change order on their phone"],
    ["3:00 pm", "You spot a job running over budget in time to fix it"],
    ["5:30 pm", "Photos and hours are in from every site"],
  ],
  restaurant: [
    ["9:00 am", "Supplies are ordered before anything runs out"],
    ["12:30 pm", "Lunch orders go straight to the kitchen"],
    ["4:00 pm", "Someone calls out, and the shift is filled in minutes"],
    ["10:30 pm", "Sales, tips and hours are added up when you lock up"],
  ],
  home: [
    ["8:00 am", "The day’s jobs are in the best order to drive"],
    ["11:30 am", "You send a quote before you leave the driveway"],
    ["2:00 pm", "The customer pays on the spot"],
    ["6:00 pm", "Next month’s repeat visits are already booked"],
  ],
  agency: [
    ["8:00 am", "Every shift is covered, and you can see by whom"],
    ["10:30 am", "A new hire signs the last of the paperwork online"],
    ["2:00 pm", "An auditor asks for a file, and you have it"],
    ["5:00 pm", "Hours are approved and the invoices go out"],
  ],
  retail: [
    ["9:00 am", "Last night’s online orders are ready to pack"],
    ["12:30 pm", "A bestseller runs low, and the reorder is waiting for your OK"],
    ["3:30 pm", "Someone checks your stock online, then comes in"],
    ["6:00 pm", "Store and website sales are in one total"],
  ],
  salon: [
    ["9:00 am", "The book is full, and nobody had to answer the phone"],
    ["12:00 pm", "A client cancels, and the waiting list fills the spot"],
    ["3:00 pm", "A regular books the next visit on the way out"],
    ["7:00 pm", "Tips and commissions are already worked out"],
  ],
  gym: [
    ["6:00 am", "Members check themselves in for the early class"],
    ["11:00 am", "A missed payment is settled without a phone call"],
    ["4:00 pm", "A trial visitor signs the waiver and joins online"],
    ["8:00 pm", "Tomorrow’s classes are filling up"],
  ],
  auto: [
    ["8:00 am", "The bays are booked and the parts are here"],
    ["10:30 am", "A customer sees the photos and approves the repair"],
    ["2:00 pm", "A text tells them the car is ready"],
    ["5:00 pm", "Next month’s service reminders go out"],
  ],
  clinic: [
    ["8:00 am", "Patients arrive with their forms done"],
    ["11:00 am", "A canceled appointment goes to someone who was waiting"],
    ["2:30 pm", "Everyone coming tomorrow has had a reminder"],
    ["5:00 pm", "The day’s notes are finished before you leave"],
  ],
  office: [
    ["9:00 am", "Today’s deadlines are at the top of the list"],
    ["11:00 am", "A new client signs the agreement online"],
    ["2:30 pm", "You find the right document in seconds"],
    ["5:00 pm", "The day’s hours are ready to bill"],
  ],
  nonprofit: [
    ["9:00 am", "Saturday’s volunteers have all confirmed"],
    ["11:30 am", "A donation comes in, and the thank-you goes out"],
    ["2:00 pm", "The report for your funder is up to date"],
    ["4:30 pm", "People sign up for the next program online"],
  ],
  other: [
    ["8:30 am", "Everyone knows what they’re working on"],
    ["11:00 am", "A new customer books without calling"],
    ["2:00 pm", "Your numbers are there when you need them"],
    ["5:00 pm", "The day’s work is billed, and you go home"],
  ],
};

export interface Want {
  key: string;
  /** What they'd like more of, in two or three words. */
  title: string;
  body: string;
  /** Good places to start, each with the kind of project it would be. */
  starts: [label: string, type: ProjectType][];
}

export const WANTS: Want[] = [
  {
    key: "customers",
    title: "More customers",
    body: "People look you up before they call. If they find good photos, the right hours and an easy way to book, you have a much better chance of hearing from them.",
    starts: [
      ["A website that brings in calls", "website"],
      ["A better spot on Google", "website"],
      ["Ads for people nearby", "advertising"],
      ["Online booking", "website"],
      ["More reviews from happy customers", "automation"],
    ],
  },
  {
    key: "paid",
    title: "Money in sooner",
    body: "Send the quote while they’re still interested and the invoice on the day the work is done. When people can pay from their phone, fewer of them need reminding.",
    starts: [
      ["Quotes sent the same day", "web_app"],
      ["Invoices made from hours worked", "automation"],
      ["Card and bank payments online", "website"],
      ["Payment reminders that send themselves", "automation"],
    ],
  },
  {
    key: "staff",
    title: "Staff who stay",
    body: "Good people want to know their hours, get paid correctly and learn the job without guessing. Make that easy and you’ll spend less time replacing them.",
    starts: [
      ["Schedules on everyone’s phone", "mobile_app"],
      ["Shift swaps without the group text", "web_app"],
      ["Hiring and paperwork online", "web_app"],
      ["Short training lessons", "elearning"],
    ],
  },
  {
    key: "evenings",
    title: "Your evenings back",
    body: "Schedules, invoices and emails tend to wait until everyone else has gone home. Much of that can be ready for you to check, so it no longer follows you home.",
    starts: [
      ["Reports that build themselves", "dashboard"],
      ["Notes and emails drafted for you", "ai_tool"],
      ["Details typed in once", "automation"],
      ["Fewer calls asking for updates", "web_app"],
    ],
  },
  {
    key: "costs",
    title: "Lower costs",
    body: "Rent, supplies and wages are hard to bring down. Subscriptions you barely use, stock that goes to waste and jobs that run over are much easier.",
    starts: [
      ["One system in place of several apps", "web_app"],
      ["Job costs against budget", "dashboard"],
      ["Stock and ordering", "web_app"],
      ["A review of where time is lost", "process_audit"],
    ],
  },
  {
    key: "surprises",
    title: "Fewer surprises",
    body: "An expired license, a missed deadline or a website you can’t log in to is easy to deal with when you hear about it early.",
    starts: [
      ["Reminders before anything expires", "automation"],
      ["Records ready for an inspection", "web_app"],
      ["Every login in your name", "website"],
      ["Something fixed this week", "small_job"],
    ],
  },
];
