/** Short guides that ship with the site. They sit under whatever's published from admin on /insights. */
export interface Guide {
  slug: string;
  title: string;
  /** One line under the title on /insights. */
  summary: string;
  /** Which dot pattern its cover uses. */
  art: "rings" | "waves" | "bars";
  /** Markdown. */
  body: string;
}

export const GUIDES: Guide[] = [
  {
    slug: "do-you-own-your-website",
    title: "Do you really own your website?",
    summary: "Five things to check today, while nothing is wrong.",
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
  {
    slug: "what-to-automate-first",
    title: "Which task should you automate first?",
    summary: "How to find the one that pays off soonest.",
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
];

export function guideBySlug(slug: string | undefined): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}

/** Minutes to read, at an ordinary pace. */
export function readingMinutes(markdown: string): number {
  return Math.max(1, Math.round(markdown.split(/\s+/).length / 200));
}
