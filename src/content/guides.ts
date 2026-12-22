/** Short guides that ship with the site: useful on their own, whether or not the reader ever hires us. They sit under whatever's published from admin on /insights. */
export interface Guide {
  slug: string;
  title: string;
  /** One line under the title on /insights. */
  summary: string;
  /** What it helps with, in two or three words: the label on its card. */
  topic: string;
  /** Which dot pattern its cover uses. */
  art: "rings" | "waves" | "bars" | "steps" | "hills" | "burst";
  /** Markdown. */
  body: string;
}

export const GUIDES: Guide[] = [
  {
    slug: "why-customers-call-someone-else",
    title: "Why customers call someone else",
    summary: "What people see when they look you up, and what to fix in an afternoon.",
    topic: "Finding customers",
    art: "burst",
    body: `Most people check a business on their phone before they call. Take an afternoon and look at yours the way they do.

## 1. Search for yourself

Open a private window on your phone and search for what you do and your town. Note who comes up, and what they show that you don’t.

## 2. Check your listing

Your Google Business Profile should have the right hours, phone number, address and recent photos. Fix the holiday hours too.

## 3. Read your reviews

Reply to every one, including the bad ones, and keep it short and calm. Ask happy customers for a review right after the work is done. Never pay for reviews; it’s against Google’s rules.

## 4. Call your own number

Try it at lunch and after closing. If nobody picks up, the caller should hear when you’ll ring back, or get a text with a way to book.

## 5. Open your website on your phone

Within a few seconds you should see what you do, where you work and how to reach you. Then fill in your own contact form and check that it arrives.

## Pick one to fix this week

Start with whatever stopped you first. If it’s the website, [tell us what you found](/start?type=website) and we’ll take it from there.`,
  },
  {
    slug: "how-to-get-paid-sooner",
    title: "How to get paid sooner",
    summary: "Small changes to how you quote, invoice and remind.",
    topic: "Getting paid",
    art: "steps",
    body: `Late payment often starts before the invoice goes out. These habits help, whatever software you use.

## Before the work

Put the price, what’s included and the due date in writing. On larger jobs, ask for a deposit and bill in stages.

## The day it’s done

Send the invoice the same day, while the customer is still pleased with the result. Use one clear total and a short description they’ll recognize.

## Make it easy to pay

Put a link on the invoice so people can pay by card or bank from their phone. Cards cost you a fee, so weigh it against what waiting costs.

## Remind before it’s late

Send a friendly note a few days before the due date, one on the day and one a week later. Nobody minds a polite reminder.

## Call early

If a payment is two weeks late, pick up the phone. Ask if there’s a problem with the invoice, and offer to split the amount if money is tight.

## Look back every few months

If the same customers always pay late, ask them for a deposit next time.

Invoices and reminders like these can go out without anyone remembering to send them. [Ask us to set that up](/start?type=automation).`,
  },
  {
    slug: "what-makes-good-staff-stay",
    title: "What makes good staff stay",
    summary: "Everyday fixes that make a job easier to stay in.",
    topic: "Keeping staff",
    art: "hills",
    body: `Pay matters, and so does everything around it. These are the parts of a job you can improve this month.

## Post hours early

People plan their lives around your schedule. Share it at least a week ahead and change it as little as you can.

## Get pay right the first time

A short paycheck costs trust that’s hard to win back. Let people see their hours before payday so mistakes are caught early.

## Plan the first week

A new hire should know who to ask, what to learn first and what a good job looks like. Short lessons they can go back to help more than one long day of training.

## Ask what wastes their time

Put the question to each person and fix one answer a month. It’s often something small, like a form they fill in twice.

## Make it easy to ask

Time off, shift swaps and problems with pay should take a message, not a meeting. Reply the same day, even if the answer is “not yet.”

## Talk to the ones who stay

Ask your best people why they’re still here and what would make them leave. Do it while they’re happy.

If schedules, swaps or training are what’s getting in the way, [tell us how you do it now](/start?type=web_app) and we’ll suggest something easier.`,
  },
  {
    slug: "what-to-automate-first",
    title: "Which task should you automate first?",
    summary: "How to find the one that pays off soonest.",
    topic: "Saving time",
    art: "waves",
    body: `A good first project is small and comes up every week. Here’s how to find it.

## Write down the repeat work

For one week, ask everyone to note each task they do more than once. Copying details between systems, sending the same email and chasing a signature all count.

## Look for these signs

- It happens every week.
- The steps are the same each time.
- A mistake costs money or upsets someone.
- Other people can’t start until it’s done.

## Work out what it costs

Multiply the people by the hours by what an hour costs you. [The calculator](/insights#cost) does it for you.

## Start with one

Pick the task that shows the most signs and costs the most. Use the new version for a month before you choose the next. You’ll learn what your team needs, and the time you save helps pay for what comes after.

## Leave these for later

Skip work that’s different every time or needs careful judgment. Skip anything you plan to stop doing.

If you’d like a second opinion, [book a process review](/start?type=process_audit) and we’ll go through the list with you.`,
  },
  {
    slug: "before-you-pay-for-software",
    title: "Six questions to ask before you pay for software",
    summary: "What to find out before you sign up for another app.",
    topic: "Software costs",
    art: "bars",
    body: `A demo shows an app on its best day. These questions show what it will be like to live with.

## 1. What will it cost when we grow?

Many apps charge for each person. Work out the price for the team you expect to have in two years.

## 2. Can we get our information out?

Ask to see an export before you sign. You want a file you can open, with everything in it.

## 3. What will it replace?

If nothing gets switched off, you’ve added a bill and one more place to type things.

## 4. Who will set it up?

Someone has to move your records over and show the team how it works. Ask who does that, how long it takes and what it costs.

## 5. How do we leave?

Check the notice period, and what happens to your records after you cancel.

## 6. Does it fit how we work?

Have the person who’ll use it most try a real task during the trial. If it takes longer than it does today, keep looking.

## When it’s worth building your own

If you pay for several apps that each do part of the job, one system built around your business may cost less over time. [Ask us to compare](/start?type=process_audit) before you renew.`,
  },
  {
    slug: "do-you-own-your-website",
    title: "Do you really own your website?",
    summary: "Five things to check today, while nothing is wrong.",
    topic: "Your website",
    art: "rings",
    body: `Owners often learn who controls their website on the day they need to change it. These five checks take a few minutes each.

## 1. Your domain name

This is the address people type in. Find out which company it’s registered with and log in yourself. The account should be in your name or your company’s name, with your email on it.

## 2. Your hosting

Hosting is where the website lives. Ask which company it’s with, what it costs and when it renews. The bill should come to you.

## 3. The website itself

You should be able to log in and change a phone number or a photo. Ask what happens to the site if you stop paying the person who built it.

## 4. Your Google Business Profile

This is the listing with your map pin, hours and reviews. You should be its primary owner. People who help you can be managers.

## 5. Your visitor and ad accounts

If you use Google Analytics or run ads, check that you’re an administrator. Years of history are hard to replace.

## If something is missing

Ask for it in writing and give a date. If you can’t get an answer, [tell us what’s happening](/start?type=website) and we’ll help you get it back.`,
  },
];

export function guideBySlug(slug: string | undefined): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}

/** Minutes to read, at an ordinary pace. */
export function readingMinutes(markdown: string): number {
  return Math.max(1, Math.round(markdown.split(/\s+/).length / 200));
}
