# Built Once

The freelance site and back office for [builtonce.org](https://builtonce.org).

The public side is the portfolio, services and published case studies. To start a project, a client creates an account in the **client portal** (`/portal`) and describes the job. The private side (`/admin`) runs each job end to end:

1. **Requirements.** Paste meeting notes, call transcripts or email threads. Claude turns them into a brief: goals, must/should/could features, users, integrations, constraints, risks and open questions.
   - **Meeting transcripts** can be pasted, or opened as .vtt, .srt, .docx, .txt or .md, on the project or from **Add a meeting** on the dashboard. Zoom, Teams, Google Meet and plain notes all work.
   - Each one is read against the whole project: where the schedule, to-dos, requirements, risks and open questions stand, what's been finished since the last meeting, and every earlier transcript. The page to check opens with where the project will stand once the meeting is added: the schedule, then what's done, what's left and the risks (`afterMeeting` in `src/lib/meetings.ts`). Pressing a row opens its photos and files, the answer, who said it and a link to its own page (`src/lib/details.ts`). Under that are next steps by owner, updates grouped by what happens (what it said before, beside what it says now), requirements and the rest of the brief. A bar with each part stays at the top. Untick what isn't right, and press **Edit** to change a row in a side panel, where lists have a line for each item. The page ends with a **follow-up for the client**, written from what's ticked, to copy into an email or post in their portal (`followUp`). Pressing the name under a row opens the transcript at their words; otherwise it stays out of the way. Nothing changes until you press **Add to the project**.
   - The project's **Timeline** tab has every meeting with what was finished, decided or moved, by week or by phase (`src/lib/timeline.ts`). Something finished between meetings goes under the day it was ticked off. Each week opens with its update and whether it was on track, at risk or delayed; anything finished after its date, or moved, says by how many days; and what's still open past its date is under this week. Pressing a phase's name, there or in the schedule on a meeting, opens its dates, what's in it, why it moved and its invoice.
   - The client has a **Timeline** of their own in the portal (`clientTimeline`), and every row goes to its page. A meeting is on it once you post its follow-up, when you add it or later from the meeting's page, with what the follow-up says and nothing else; **Take it down** makes it private again. The rest is what's in their portal already: finished phases, requirements, to-dos and requests, posted updates, and what they approved. Their own late to-dos are at the top. Both timelines are drawn by `src/views/timeline-list.tsx`: one line for each thing, the first five shown.
   - Clients see their own to-dos and anything you share. The transcript, our next steps, budget and risks stay in admin; our next steps go in the follow-up only if you tick **Include our next steps**.
   - Without `ANTHROPIC_API_KEY` the same page works from keywords, which misses more.
2. **Plan and timeline.** Claude drafts phases with hours. Each phase is priced at hours × your rate, rounded to $50, and laid out on a calendar. The **Plan** tab has a line for each phase with its dates, price and the one thing to do about it: start it, or mark it done. Pressing a phase opens everything in it to change. Moving its finish date moves the phases after it.
3. **Quote.** Send the client a proposal link. They read it, type their name to accept, and get one invoice per phase.
4. **Payment.** Clients pay by card through Stripe Checkout. You can also record Zelle, check or cash payments yourself. The first phase is due on acceptance; each later invoice opens when you start that phase.
5. **Maintenance.** Offer a monthly plan (Care, Grow or Partner) by link. Stripe bills it every month, and the dashboard shows monthly recurring revenue (MRR) and payment problems.
6. **Marketing.** Draft case studies, articles, LinkedIn and Instagram posts, client emails, referral requests and cold outreach from your real projects. Publish case studies and articles to `/insights`. Track prospects through a simple pipeline with follow-up dates.

**Several projects at once.** The dashboard and **Projects** have a line for each project (`src/lib/glance.ts`): whether it's on track, at risk or delayed, the phase it's on, our next step, what we're waiting on the client for, and when it finishes. The ones in trouble come first. Pressing a line opens the rest beside the list. A phase past its date makes a project delayed, and anything late makes it at risk; the last posted update counts too, for three weeks.

**Client portal.** Each client is an organization that can have several people signed in. The first person is the owner and can invite teammates (as owners or members), remove them, and choose which members see billing. Everyone at the client sees every project and its requests; proposals, invoices and the care plan show only to owners and the members who see billing. **Overview** opens with what's due and what's waiting on them, then a calendar of every project; **Billing** has every invoice, proposal and care plan in one place, including phases still to be billed. **Search** looks through projects, requirements, mockups, updates, messages, requests, files and billing at once. Requests (changes and problems, marked urgent if they are, with screenshots) are threads: they land in **Admin → Inbox**, you reply there, and the client sees the reply in the portal. When you mark one done, the client is asked to check it. Admin can also invite people to a client, make sign-in links, remove access, and merge duplicate clients.

**Inside each project.** The client also has the project's updates and to-do list, requirements and notes, mockups, messages, files, and the product with its tutorials. You run all of it from the project's tabs in admin:

- **Updates.** Once a week while work is under way: one line that sums it up, on track, at risk or delayed, what's done and what's next. Save it as a draft or post it; the client can comment. The dashboard says when a project has gone a week without one, because the Process page promises it.
- **Tasks.** Our next steps, which only the team sees, and what you need from the client (a logo, a login, a decision), which goes on their to-do list, where they reply, attach it and mark it done. **Admin → Tasks** has every project's in one place, grouped by when they're due, with how long each has waited. Pressing one opens it beside the list.
- **Requirements.** Everything is private until you share it. Sharing the brief gives the client a copy with goals, users, features by priority and integrations; constraints and risks are never shown to them. Later edits stay private until you share again. Each requirement has its own page for a full write-up, how you'll both know it's finished, and attachments; it keeps those, and its comments, when you rename it or rewrite the list. The client approves the requirements, and when you share a changed version they see what's new, changed and removed and approve that; new open questions don't count as a change. Set each requirement to planned, being built, ready to try or done, and the client tries what's ready and says whether it works. Open questions can be answered in the portal, and each note has its own files and share button.
- **Messages and comments.** One conversation per project between the client's people and the team. The client can also comment on a requirement, a note, a mockup, an update or a to-do; those show there and in the conversation, with a link back to what each is about. An open conversation checks for new messages every 15 seconds. New ones show in **Admin → Inbox** and on the dashboard, and the client sees a count in the menu.
- **Mockups.** Upload images or PDFs (up to 12 files, 8 MB each) or add a design link. The client clicks any spot on a screen to comment on it, and approves or asks for changes. You see the same numbered spots and mark each one as changed. Uploading new files makes a new version to review; the earlier ones stay, with their comments. Large images are made smaller in the browser before they upload.
- **Files.** Every file on the project in one list, wherever it was shared, plus files added on their own by you or the client.
- **Product.** Links to a preview or the live product, and tutorials made of a video (YouTube, Loom or Vimeo), numbered steps, screenshots or a PDF.

Anything can be saved as a draft first, and you can stop sharing it at any time. **Attachments.** Requirements, notes, messages and comments take images, PDFs, Office documents, text, CSV and short videos (12 at a time, 8 MB each, and 100 MB per project from the client). Files are checked by their contents, everything but images and PDFs only downloads, and only that client's people and the admin can open them. They're kept in D1, in pieces. When Resend is connected, sharing something or sending a message can email the client.

**No passwords.** People sign in with a 6-digit code or a one-time link that we email them (15 minutes, five tries per code, five emails an hour per address). Signing up works the same way: nothing is created until the email is confirmed, and sign-ups that never confirm wait under **Admin → Clients** so you can add them yourself. A confirmed sign-up whose email matches a client you added in admin (with nobody in the portal yet) joins that client, so their invoices and plans are already there. Email sign-in needs Resend (below). Until it's set up, sign-up makes the account straight away and signs that browser in for 30 days, and you make sign-in links in admin to send by hand.

**Clients who don't want the portal.** Every client has a billing link (`/b/<token>`, on their admin page) that needs no sign-in: what's due, proposals to review, care plans to start or manage, and paid invoices, each linking to its pay page. From a client's admin page you can add a client with no project, add a one-off invoice, or offer a care plan; when there's no project to put it on, an "Ongoing work" project is made for it. Making a new billing link turns off the old one.

Every Claude feature has a non-AI fallback, so the site runs without an Anthropic key. Stripe and email are optional too.

## Stack

- [Cloudflare Workers](https://developers.cloudflare.com/workers/) with static assets, and [D1](https://developers.cloudflare.com/d1/) (SQLite) for data
- [Hono](https://hono.dev/) with server-rendered JSX, plus a little plain JavaScript in `public/js` (`files.js` handles attachments for both the portal and admin)
- Anthropic TypeScript SDK with structured outputs (`src/lib/ai.ts`)
- Stripe over plain `fetch` (`src/lib/stripe.ts`), with no SDK
- Resend for notification emails (`src/lib/email.ts`)

```
src/
  index.tsx            app entry, security headers, error pages
  routes/public.tsx    home, /work, /services, /start (portal sign-up), /insights, sitemap
  views/start-quiz.tsx Start a project, one question to a screen
  views/motion.ts      what moves on the inner pages: scenes, reveals, featured work, process, calculator
  views/process.tsx    the week-by-week board and the example project on /process
  views/insights.tsx   the check-up, the calculator and the guide cards on /insights
  views/admin-layout.tsx the admin menu and its shared parts: figures, sections, badges and the side panel
  views/pipeline.tsx   stages, the project calendar and the table of projects
  views/tasks.tsx      the task table and the panel a task opens in
  views/meeting.tsx    what a meeting found, a table to a kind
  content/             the words: portfolio, process, check-up, guides, owners, needs
  routes/client-portal.tsx  /portal: email sign-in (codes and links), invites, overview, projects, requests, billing, team, account
  routes/client-workspace.tsx  a project's requirements and notes, mockups, messages, product and tutorials
  routes/client-progress.tsx   a project's updates, to-do list and files
  routes/portal.tsx    client links (/p, /i, /m, /b billing page) and the Stripe webhook
  routes/admin/        dashboard, projects (workspace.tsx: messages, requirements, mockups, product; meetings.tsx: transcripts, checked and added; progress.tsx: updates, tasks, files, comments on screens), tasks across projects, clients, inbox, billing, marketing, settings
  lib/                 auth, portal accounts, sign-in and tokens, AI, Stripe, planning, requirements, transcripts and meetings (transcript, meetings, compare, standing), progress, search, services (DB writes)
  content/portfolio.ts portfolio entries (edit this to change the work pages)
migrations/            D1 schema
public/                CSS, JS, images
tests/unit/            vitest
tests/e2e/             full browser runs against a local Worker, with mock Claude, Stripe and email
```

## Run it locally

Needs Node 20 or newer.

```bash
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and set `ADMIN_PASSWORD` (at least 8 characters) and `SESSION_SECRET` (any long random string).

```bash
npm run db:migrate:local
```

```bash
npm run dev
```

Open http://localhost:8787. Sign in at http://localhost:8787/admin.

For a project with something in it, load the sample: six weeks of a made-up crew app, some of it late. The top of the file says how to take it out again.

```bash
npx wrangler d1 execute builtonce --local --file tests/sample/harbor.sql
```

To try Claude drafting locally, add `ANTHROPIC_API_KEY` to `.dev.vars`. To try card payments, add a Stripe **test** key (`sk_test_...`).

## Tests

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run test:e2e
```

The end-to-end run has two halves that go side by side, each with its own Worker (ports 8790 and 8791), throwaway database and mock servers; `npm run test:e2e -- portal` runs one of them. It needs Playwright with Chromium. `journey` uses mock Claude, Stripe and Resend servers (it reads sign-in codes from the mock inbox) and walks the whole flow: portal sign-up confirmed by code, notes to brief, brief to plan, quote, client accept and pay on a phone-sized screen, a manual Zelle payment, a maintenance subscription, the client portal (requests and replies, shared notes and requirements, mockup review, messages, product links and tutorials, team invites, access between clients, sign-out, code lockout, sign-in links), billing links and quick invoices for clients without the portal, webhooks (including a replayed one), marketing and the dashboard. `portal` starts from a project under way and goes through updates, to-dos, approving and trying requirements, comments on screens and versions, files, urgent requests, live messages, search, who sees billing, everything another client mustn't reach, and two meetings a week apart read against the project without Claude (`journey` does the same with mock Claude). Screenshots go to `test-results/e2e/` and `test-results/portal/`.

## Deploy to Cloudflare

You need a free Cloudflare account.

**1. Sign in and create the database.**

```bash
npx wrangler login
```

```bash
npx wrangler d1 create builtonce
```

Copy the `database_id` it prints into `wrangler.toml`. (Already done for the live site: the id in `wrangler.toml` is the real database.)

```bash
npm run db:migrate:remote
```

**2. Set secrets.** Each command prompts for the value.

```bash
npx wrangler secret put ADMIN_PASSWORD
```

```bash
npx wrangler secret put SESSION_SECRET
```

Optional, add these when you're ready:

| Secret | What it turns on |
| --- | --- |
| `ANTHROPIC_API_KEY` | Claude reading meetings, and drafting briefs, plans and marketing |
| `STRIPE_SECRET_KEY` | Card payments and monthly maintenance billing |
| `STRIPE_WEBHOOK_SECRET` | Marks invoices and plans paid automatically (see below) |
| `RESEND_API_KEY`, `NOTIFY_EMAIL`, `FROM_EMAIL` | Sign-in codes and sign-up confirmation for clients; portal invites, request replies, messages and anything newly shared; an email to you on new inquiries, requests, acceptances and payments |

**3. Deploy.**

```bash
npm run deploy
```

Wrangler prints a `*.workers.dev` URL. Check it, sign in to `/admin`, and look at **Settings → Connections**. It shows which pieces are connected.

**4. Point builtonce.org at it.** The domain currently points at GitHub Pages.

1. In Cloudflare, add the site `builtonce.org` and switch the domain's nameservers at your registrar to the two Cloudflare gives you.
2. Once the domain is active in Cloudflare, open **Workers & Pages → builtonce → Settings → Domains & Routes** and add `builtonce.org` and `www.builtonce.org` as custom domains.
3. In the GitHub repo settings, turn off GitHub Pages so it stops claiming the domain.

> **Don't merge this branch into `main` until step 4 is done.** This branch removes the old GitHub Pages files, so merging first would take the current site down.

### Stripe

1. In the Stripe dashboard, go to **Developers → Webhooks → Add endpoint**.
2. URL: `https://builtonce.org/api/stripe/webhook`
3. Events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.
5. Turn on the **customer portal** (Settings → Billing → Customer portal) so maintenance clients can update their card or cancel.

Test with a `sk_test_` key and Stripe's test cards first, then switch both secrets to live values.

### Email (Resend)

Create a Resend account, verify `builtonce.org` as a sending domain (it gives you DNS records to add in Cloudflare), and set `RESEND_API_KEY`, `NOTIFY_EMAIL` (where you want alerts) and `FROM_EMAIL` (for example `Built Once <hello@builtonce.org>`). This is what turns on email sign-in: without it, clients can't get codes, so the portal falls back to sign-in links you send yourself.

## Settings you can change in /admin

**Settings** holds your business details and contact email, booking link, social links, hourly rate (default $100), payment terms and instructions (Zelle, check), quote terms, the maintenance tiers (Care $149, Grow $349 and Partner $749 a month to start), and the brand voice Claude writes in. Changes apply right away.

## Portfolio

Work pages come from `src/content/portfolio.ts`, and screenshots are in `public/img/work/`. Numbers on the case pages were counted from each project's repository. Projects built at a day job say so without naming the employer or client. To add a project, add an entry to that file: `now` says what someone can do with it, in one plain sentence; `helps` lists the goals it's sorted under on Work; `how` is the technical detail, folded away on its page; `everyday: true` lists it under "For everyday life" instead of with the business work.

## Home page

The home page scrolls like any page, but each of its five sections fills the screen:
- an overview
- own your software
- our work
- working with us
- a closing call to start a project

The overview says plainly what we do (custom software) and what an owner gets from it. Under it is a line of who we help (`BUSINESSES` in `src/content/needs.ts`), each linking to a day in that kind of business on `/services`. On phones the overview keeps the top of the screen for the globe and runs on below the fold. The header stays at the top and gains a dark glass backing once the page moves. A small cue under the overview points down to the next section. As each section comes into view its content rises in, headings word by word, and the work's figures count up. This happens again each time a section comes back into view. A section scrolled up past the top fades and lags a little behind. The address follows the section on screen, so `/#own` opens on that section. Without JavaScript the sections stack as an ordinary page.

Behind the page is a live scene: a few thousand coloured points on a canvas fixed behind the sections. They move from one shape to the next as the page scrolls, tied to the scroll position.
- Overview: a turning globe of the apps we've built, each shown by its icon. Arcs join the hubs, and data travels along them and lights up each hub as it arrives. On wider screens one app with a screenshot at a time is spotlit with a card beside it, showing the screenshot and saying what the app does without naming it. The card and the preview it opens are both small app windows of navy glass, with a slim title bar. Pointing at any app shows its card (without a picture if it has no screenshot we can publish) and holds the globe still, and clicking it opens the same preview as the home screen below. Over the globe the scene stops following the pointer, so an app stays where the visitor is reaching for it.
- Own your software: five rented apps in their own colours, which merge into one platform after a few seconds on the section
- Our work: a wave of points under the home screen of apps
- Working with us: three orbits round one centre, named for the roles on a team
- The close: a slow spiral

The look is kept restrained: navy, white type in a regular weight and cool blues in the scene. The strong colours come from the apps' own icons.

The scene tilts with the mouse, and its points move out of the pointer's way. On phones the scene sits in the space above a section's text, and its names are hidden below 1080px. With reduced motion turned on, each shape is drawn still and nothing moves.

The sections and their order are `SLIDES` in `src/routes/public.tsx`, next to the components for each section. The script that runs the scrolling is `SHOW_JS` in the same file. The scene is `FIELD_JS`, and what it shows is `GLOBE_WORK` and `FIELD_DATA`. The globe's styles are under "Home: the apps on the globe" in `public/css/site.css`. The styles are under "Home: full-screen sections over one live scene" in `public/css/site.css`.

The public site and client portal are set in Hanken Grotesk. The portal, its sign-in pages and the client links (proposal, invoice, care plan, billing) add `public/css/portal.css` to `site.css`; their shared pieces (the menu, icons, status labels, calendars and the document page) are in `src/views/portal-ui.tsx`, and they print on plain white. The home page is deep navy (`--navy`) throughout, with the header laid over it. Inner pages open and close with a navy band, with cool greys between, page titles in a regular weight, and one blue for icons and accents.

**Admin** (`public/css/admin.css`) has a navy menu and one way of showing each thing. Lists are tables with a dark heading bar and a colour down the side of each row: red for late, otherwise the stage or kind. Forms that belong to a row open in a panel at the side, so the list never moves. Dates are shown in the time zone chosen in Settings (Arizona to begin with) and stored in UTC.

## Services is about the owner

Owners care about their business, not our services, so `/services` starts with them. The words are in `src/content/owners.ts` and the parts in `src/views/services.tsx`:
- **A good day** (`DAYS`): four moments from a day that goes well, for each of the twelve kinds of business. `/services?for=restaurant` opens on that one, and its button starts a project with the business chosen.
- **What would help you most** (`WANTS`): six goals, such as more customers or money in sooner, one open at a time. Each lists places to start, which preselect the kind of project.
- **What a few more customers are worth**: two sliders and a yearly total. It's the visitor's own numbers multiplied out, with no promise attached.
- **Own your software**: one platform the client owns against a stack of apps billed per seat each month (`RENTED` in `src/routes/public.tsx`; `OwnCompare` draws the bill). It's on the home page too, and never shows prices.
- How we work, then a short list of what we build (`SERVICES`), then care plans.

The themes come from surveys of small business owners: finding customers, late payments, keeping staff, hours of admin, rising costs and having nobody in-house for tech. We couldn't check the figures at their source, so the site quotes none. Each section keeps its own shape; avoid turning them into lists of a problem and its fix.

Problems and pitches for outreach live in `src/content/efficiency.ts` and show only in Admin → Marketing → Plays. They cover agencies, construction, restaurants and other small businesses, with a similar past project where there is one. A prospect whose notes match none of them is pitched `DEFAULT_PLAY`, a platform they own.

**Start a project** (`src/views/start-quiz.tsx`) asks eight questions, one to a screen, and almost all of it is tapped, not typed. They can choose several kinds of project, then their kind of business, and the answers offered next depend on both: `src/content/needs.ts` has the twelve kinds of business and, for each kind of project, answers that suit anybody and the ones a business would expect to see. Each answer adds a floor to the building in the side panel and a line to the client's brief, and optional questions can be skipped. Where only one answer fits, tapping it moves on by itself. Answers are kept for the tab, so a reload loses nothing. `/start?type=website,dashboard&business=restaurant` opens it with those chosen. Without scripts it's an ordinary form that posts the same fields. A project is filed under the first kind they chose, and everything they ticked goes in its first note, its requirements and the email to the team. The portal's New project is still a single form (`src/views/project-form.tsx`).

**Inner pages.** Each opens on a short band with its own scene drawn in points (`MOTION_JS` in `src/views/motion.ts`), and its parts rise in as they're reached. **Work** is written as ideas for the reader's business. It rotates four featured projects (`src/views/work-feature.tsx`) until someone picks one or pauses, then sorts everything by what an owner wants to do (`GOALS` in `src/content/portfolio.ts`); `/work?for=customers` gives the same view as a link. Each project page says how it works now and what it used to be like, with the technical detail folded away under How it's built. **Process** (`src/content/process.ts`) shows the client's few tasks above everything we do in the same eight weeks, then the steps with an example project that keeps up, then answers to what owners worry about. **Insights** opens with a check-up (`src/content/checkup.ts`): ten things to tick, and the part of the business with the fewest ticks is where to start, with a guide and a link to Start a project. Nothing ticked is stored or sent. After that come a calculator for what a repeated task costs in a year, anything published from admin, and the guides in `src/content/guides.ts`. All of it works without scripts, and reduced motion gets still pages.

On Services the bill has a slider for the size of the team and counts the seats that would be billed (`SERVICES_JS` in `src/routes/public.tsx`). The day and the customer sliders run on `OWNERS_JS` in `src/views/services.tsx`. Without JavaScript the kinds of business are ordinary links and the examples stand as they are, and reduced motion drops the animation.

## Claude

Claude calls go through `src/lib/ai.ts`. They use structured outputs, so responses are checked against a schema before anything is saved. They also turn on server-side refusal fallbacks (`fallbacks: "default"`): if the main model declines a request, the API retries it on a fallback model. To turn that off, remove the `betas` and `fallbacks` fields in `structured()`.
