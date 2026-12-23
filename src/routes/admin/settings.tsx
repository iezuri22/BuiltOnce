import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { aiConfigured } from "../../lib/ai";
import { saveSettings, type MaintenanceTier, type Settings } from "../../lib/settings";
import { stripeConfigured } from "../../lib/stripe";
import { isEmail, lines, parseMoneyToCents, slugify } from "../../lib/util";
import { AdminLayout, back } from "../../views/admin-layout";

export const settingsRoutes = new Hono<AppEnv>();

const ZONES: [id: string, name: string][] = [
  ["America/New_York", "Eastern"],
  ["America/Chicago", "Central"],
  ["America/Denver", "Mountain"],
  ["America/Phoenix", "Arizona"],
  ["America/Los_Angeles", "Pacific"],
  ["America/Anchorage", "Alaska"],
  ["Pacific/Honolulu", "Hawaii"],
  ["UTC", "UTC"],
];

function Check({ ok, label, hint }: { ok: boolean; label: string; hint: any }) {
  return (
    <li class={ok ? "ok" : "todo"}>
      <span class="check-mark" aria-hidden="true">
        {ok ? "✓" : "○"}
      </span>
      <span>
        <strong>{label}</strong> <span class="muted small">{ok ? "connected" : "not set up"}</span>
        {!ok && <div class="muted small">{hint}</div>}
      </span>
    </li>
  );
}

settingsRoutes.get("/", (c) => {
  const s = c.get("settings");
  const env = c.env;
  const site = env.SITE_URL.replace(/\/$/, "");
  const tiers = [...s.maintenance_tiers, ...Array(Math.max(0, 3 - s.maintenance_tiers.length)).fill(null)].slice(0, 4) as (MaintenanceTier | null)[];
  return c.html(
    <AdminLayout c={c} title="Settings">
      <div class="grid-2 grid-wide-left">
        <form method="post" action="/admin/settings" class="stack">
          <section class="card stack">
            <h2>Business</h2>
            <div class="row">
              <label>
                Business name
                <input name="business_name" value={s.business_name} required />
              </label>
              <label>
                Your name
                <input name="owner_name" value={s.owner_name} required />
              </label>
            </div>
            <label>
              Tagline
              <input name="tagline" value={s.tagline} />
            </label>
            <label>
              Your photo <span class="opt">a link to a square image, shown on the home page</span>
              <input name="photo_url" value={s.photo_url} placeholder="https://… or /img/me.jpg" />
            </label>
            <div class="row">
              <label>
                Contact email (shown on site)
                <input name="contact_email" type="email" value={s.contact_email} required />
              </label>
              <label>
                Location <span class="opt">optional</span>
                <input name="location" value={s.location} placeholder="Chicago, IL" />
              </label>
              <label>
                Time zone
                <select name="time_zone">
                  {!ZONES.some(([id]) => id === s.time_zone) && <option value={s.time_zone}>{s.time_zone.replace(/_/g, " ")}</option>}
                  {ZONES.map(([id, name]) => (
                    <option value={id} selected={id === s.time_zone}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div class="row">
              <label>
                Booking link <span class="opt">Calendly etc.</span>
                <input name="booking_url" value={s.booking_url} />
              </label>
              <label>
                LinkedIn
                <input name="linkedin_url" value={s.linkedin_url} />
              </label>
            </div>
            <div class="row">
              <label>
                GitHub
                <input name="github_url" value={s.github_url} />
              </label>
              <label>
                Instagram
                <input name="instagram_url" value={s.instagram_url} />
              </label>
            </div>
          </section>

          <section class="card stack">
            <h2>Pricing & terms</h2>
            <div class="row">
              <label>
                Hourly rate ($)
                <input name="hourly_rate" inputmode="decimal" value={String(s.hourly_rate_cents / 100)} />
              </label>
              <label>
                Quotes valid for (days)
                <input name="quote_valid_days" type="number" min="1" value={String(s.quote_valid_days)} />
              </label>
              <label>
                Invoice due in (days)
                <input name="payment_terms_days" type="number" min="0" value={String(s.payment_terms_days)} />
              </label>
            </div>
            <label class="check">
              <input type="checkbox" name="show_prices" value="true" checked={s.show_prices} /> Show prices on the public site
            </label>
            <label>
              Payment instructions <span class="hint">Shown on invoices next to (or instead of) card payment.</span>
              <textarea name="payment_instructions" rows={2}>
                {s.payment_instructions}
              </textarea>
            </label>
            <label>
              Proposal terms <span class="hint">One per line. Copied into each new quote.</span>
              <textarea name="quote_terms" rows={6}>
                {s.quote_terms}
              </textarea>
            </label>
          </section>

          <section class="card stack">
            <h2>Care plans</h2>
            <p class="muted small">Shown on the site and offered to clients. Leave a name empty to remove a tier.</p>
            {tiers.map((t, i) => (
              <fieldset class="tier-edit">
                <div class="row">
                  <label>
                    Name
                    <input name={`tier_name_${i}`} value={t?.name ?? ""} />
                  </label>
                  <label>
                    $/month
                    <input name={`tier_price_${i}`} inputmode="decimal" value={t ? String(t.monthly_cents / 100) : ""} />
                  </label>
                  <label>
                    Hours/month
                    <input name={`tier_hours_${i}`} type="number" step="0.5" min="0" value={t ? String(t.hours_included) : ""} />
                  </label>
                </div>
                <label>
                  What's included <span class="opt">one per line</span>
                  <textarea name={`tier_scope_${i}`} rows={3}>
                    {t?.scope.join("\n") ?? ""}
                  </textarea>
                </label>
              </fieldset>
            ))}
          </section>

          <section class="card stack">
            <h2>Brand voice</h2>
            <label>
              How your marketing drafts should sound
              <textarea name="brand_voice" rows={3}>
                {s.brand_voice}
              </textarea>
            </label>
          </section>
          <button class="btn" type="submit">
            Save settings
          </button>
        </form>

        <section class="card">
          <h2>Connections</h2>
          <ul class="setup-list">
            <Check ok={Boolean(env.ADMIN_PASSWORD)} label="Admin password" hint={<code>npx wrangler secret put ADMIN_PASSWORD</code>} />
            <Check
              ok={aiConfigured(env)}
              label="Claude (drafting)"
              hint={
                <>
                  Turns notes into requirements, drafts plans and marketing. <code>npx wrangler secret put ANTHROPIC_API_KEY</code>
                </>
              }
            />
            <Check
              ok={stripeConfigured(env)}
              label="Stripe (payments)"
              hint={
                <>
                  Card/bank payments and monthly maintenance billing. <code>npx wrangler secret put STRIPE_SECRET_KEY</code>
                </>
              }
            />
            <Check
              ok={Boolean(env.STRIPE_WEBHOOK_SECRET)}
              label="Stripe webhook"
              hint={
                <>
                  In Stripe → Developers → Webhooks, add <code>{site}/api/stripe/webhook</code> with events checkout.session.completed,
                  checkout.session.async_payment_succeeded, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted.
                  Then <code>npx wrangler secret put STRIPE_WEBHOOK_SECRET</code>
                </>
              }
            />
            <Check
              ok={Boolean(env.RESEND_API_KEY && env.NOTIFY_EMAIL)}
              label="Email alerts"
              hint={
                <>
                  Optional: get an email for new inquiries, acceptances and payments. Set <code>RESEND_API_KEY</code> and <code>NOTIFY_EMAIL</code>.
                </>
              }
            />
          </ul>
        </section>
      </div>
    </AdminLayout>,
  );
});

settingsRoutes.post("/", async (c) => {
  const form = await c.req.parseBody();
  const v = (k: string, max = 2000) => String(form[k] ?? "").trim().slice(0, max);
  const current = c.get("settings");
  const tiers: MaintenanceTier[] = [];
  for (let i = 0; i < 4; i++) {
    const name = v(`tier_name_${i}`, 60);
    if (!name) continue;
    tiers.push({
      id: slugify(name) || `tier-${i}`,
      name,
      monthly_cents: parseMoneyToCents(v(`tier_price_${i}`)) ?? 0,
      hours_included: Math.max(0, Number(v(`tier_hours_${i}`)) || 0),
      scope: lines(v(`tier_scope_${i}`)),
    });
  }
  const email = v("contact_email", 200);
  if (!isEmail(email)) return back(c, "/admin/settings", undefined, "The contact email doesn't look right.");
  const next: Partial<Settings> = {
    business_name: v("business_name", 100) || current.business_name,
    owner_name: v("owner_name", 100) || current.owner_name,
    tagline: v("tagline", 300),
    contact_email: email,
    location: v("location", 100),
    time_zone: ZONES.some(([id]) => id === v("time_zone")) ? v("time_zone") : current.time_zone,
    photo_url: /^(https:\/\/|\/img\/)/.test(v("photo_url", 500)) ? v("photo_url", 500) : "",
    booking_url: v("booking_url", 300),
    linkedin_url: v("linkedin_url", 300),
    github_url: v("github_url", 300),
    instagram_url: v("instagram_url", 300),
    hourly_rate_cents: parseMoneyToCents(v("hourly_rate")) ?? current.hourly_rate_cents,
    quote_valid_days: Math.max(1, Number(v("quote_valid_days")) || current.quote_valid_days),
    payment_terms_days: Math.max(0, Number(v("payment_terms_days")) || 0),
    show_prices: v("show_prices") === "true",
    payment_instructions: v("payment_instructions", 1000),
    quote_terms: v("quote_terms", 5000),
    brand_voice: v("brand_voice", 1000),
    maintenance_tiers: tiers.length ? tiers : current.maintenance_tiers,
  };
  await saveSettings(c.env.DB, next);
  return back(c, "/admin/settings", "Settings saved.");
});
