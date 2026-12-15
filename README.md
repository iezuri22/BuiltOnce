# Built Once

The website and back office for **Built Once**, Ifeanyi Ezurike's freelance tech practice.

One Next.js app does two jobs:

- **Public site** (`/`): services, portfolio and case studies, maintenance plans, and a "Start a project" intake form that feeds the lead pipeline.
- **Studio** (`/admin`): the whole client lifecycle in one place.
  1. **Leads**: website inquiries (with AI triage and source tracking via `?ref=`), plus leads you add by hand. Convert one to a client and project in one click.
  2. **Meeting notes → requirements**: paste notes or transcripts, and Claude extracts testable requirements with priorities and a list of open questions for the client.
  3. **Plan & timeline**: generate a phased plan with deliverables and hour estimates, laid out on a Gantt timeline. Edit, reorder, and re-price any phase.
  4. **Quote by phase**: each phase is a fixed-price line. Draft the cover letter with AI, then share a private proposal link.
  5. **Client proposal** (`/p/<token>`): the client reviews scope, timeline and pricing, accepts by typing their name, and pays each phase online with Stripe.
  6. **Maintenance**: offer Care / Growth / Partner monthly plans; the client subscribes from the same page and is billed monthly by Stripe. MRR, past-due plans and every payment show up in Billing.
  7. **Marketing**: write LinkedIn posts, case studies, outreach emails and newsletters from your real portfolio, and see which sources bring leads.

## Stack

Next.js 16 (App Router, server actions) · TypeScript · Tailwind 4 · Postgres + Drizzle · Stripe Checkout, Billing and webhooks · Claude (`claude-opus-5-5`) via the Anthropic SDK

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. The studio is at `/admin`, password `builtonce`. With no `DATABASE_URL`, an embedded Postgres (PGlite) is stored in `./.data`, so there's nothing else to set up. Without `ANTHROPIC_API_KEY` or `STRIPE_SECRET_KEY`, the AI features fall back to simple templates and payments are recorded by hand.

Copy `.env.example` to `.env.local` to turn things on.

## Deploy (Vercel + Neon)

GitHub Pages only serves static files, so the new site needs a host that runs server code. Vercel fits best (it's what War Room and the VitalTouch platform already use).

1. Create a free Postgres database on [Neon](https://neon.tech) and copy its connection string.
2. Import this repo in Vercel. Add the environment variables from `.env.example` (at minimum `DATABASE_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `NEXT_PUBLIC_SITE_URL`). Tables are created automatically on first request.
3. In Stripe, add a webhook endpoint at `https://builtonce.org/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted`. Put the signing secret in `STRIPE_WEBHOOK_SECRET`, and turn on the Customer portal.
4. Point `builtonce.org` at Vercel (Vercel → Domains shows the DNS records), then turn off GitHub Pages for this repo.

The studio's **Setup** page shows which of these are connected.

## Editing content

Services, portfolio entries, maintenance plan prices and contact details live in [`src/lib/site.ts`](src/lib/site.ts). Portfolio images are in `public/work/`.

## Database changes

Edit `src/db/schema.ts`, then run `npm run db:generate` to write a migration into `drizzle/`. Migrations run automatically on startup.
