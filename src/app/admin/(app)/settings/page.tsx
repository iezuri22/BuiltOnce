import { PageHeader, Section } from "@/components/admin/ui";
import { aiEnabled } from "@/lib/ai";
import { stripeEnabled } from "@/lib/stripe";
import { site } from "@/lib/site";

function Row({ ok, title, env, children }: { ok: boolean; title: string; env: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4 py-4">
      <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${ok ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{ok ? "✓" : "!"}</span>
      <div className="text-sm">
        <p className="font-semibold">{title} <code className="ml-1 text-xs font-normal text-ink-3">{env}</code></p>
        <div className="mt-1 text-ink-2">{children}</div>
      </div>
    </li>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Setup" sub="What's connected. Set these as environment variables in your host (e.g. Vercel → Settings → Environment Variables)." />
      <Section title="Integrations">
        <ul className="divide-y divide-line">
          <Row ok={Boolean(process.env.DATABASE_URL)} title="Database" env="DATABASE_URL">
            {process.env.DATABASE_URL ? "Connected to Postgres." : "Using the local embedded database. In production, set a Postgres URL (Neon's free tier works). Tables are created automatically."}
          </Row>
          <Row ok={Boolean(process.env.ADMIN_PASSWORD && process.env.SESSION_SECRET)} title="Studio sign-in" env="ADMIN_PASSWORD, SESSION_SECRET">
            A strong password for this studio, and a long random secret for sessions (<code>openssl rand -base64 32</code>).
          </Row>
          <Row ok={aiEnabled()} title="Claude AI" env="ANTHROPIC_API_KEY">
            Powers requirement extraction, plans, proposal letters, lead triage and marketing drafts. Without it, simple templates are used.
          </Row>
          <Row ok={stripeEnabled() && Boolean(process.env.STRIPE_WEBHOOK_SECRET)} title="Stripe payments" env="STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET">
            Lets clients pay phases and subscribe to maintenance online. Add a webhook endpoint at <code>{site.url}/api/stripe/webhook</code> for: checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted. Turn on the Customer portal in Stripe so clients can update cards.
          </Row>
          <Row ok={Boolean(process.env.RESEND_API_KEY && process.env.NOTIFY_FROM)} title="Email alerts" env="RESEND_API_KEY, NOTIFY_FROM, NOTIFY_TO">
            Optional. Emails you when a lead comes in or a proposal is accepted.
          </Row>
        </ul>
      </Section>
      <div className="mt-6">
        <Section title="Content and pricing">
          <p className="text-sm text-ink-2">
            Services, portfolio, maintenance plan prices and contact details live in <code>src/lib/site.ts</code>. The default hourly rate is {`$${site.defaultHourlyRate}`} (override with <code>DEFAULT_HOURLY_RATE</code>, or per project).
          </p>
        </Section>
      </div>
    </>
  );
}
