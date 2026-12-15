import type { Env } from "../env";

/**
 * Minimal Stripe client over fetch (no SDK needed on Workers).
 * Only the calls the platform uses: Checkout Sessions (one-off + subscription),
 * Billing Portal sessions, and webhook signature verification.
 */

export function stripeConfigured(env: Pick<Env, "STRIPE_SECRET_KEY">): boolean {
  return Boolean(env.STRIPE_SECRET_KEY);
}

type FormValue = string | number | boolean | null | undefined | FormValue[] | { [key: string]: FormValue };

/** Encode nested params the way Stripe expects: a[b][0][c]=d */
export function formEncode(params: Record<string, FormValue>): string {
  const pairs: string[] = [];
  const walk = (prefix: string, value: FormValue) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(`${prefix}[${i}]`, v));
    } else if (typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(prefix ? `${prefix}[${k}]` : k, v);
    } else {
      pairs.push(`${encodeURIComponent(prefix)}=${encodeURIComponent(String(value))}`);
    }
  };
  walk("", params as FormValue);
  return pairs.join("&");
}

export class StripeError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function stripeRequest<T>(
  env: Env,
  method: "GET" | "POST",
  path: string,
  params?: Record<string, FormValue>,
  idempotencyKey?: string,
): Promise<T> {
  if (!env.STRIPE_SECRET_KEY) throw new StripeError("Stripe is not configured", 500);
  const base = env.STRIPE_API_BASE || "https://api.stripe.com";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
  };
  let url = `${base}/v1/${path}`;
  let body: string | undefined;
  if (method === "POST") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = formEncode(params ?? {});
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  } else if (params) {
    url += "?" + formEncode(params);
  }
  const res = await fetch(url, { method, headers, body });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) throw new StripeError(json.error?.message || `Stripe request failed (${res.status})`, res.status);
  return json;
}

export interface CheckoutSession {
  id: string;
  url: string | null;
  mode: "payment" | "subscription" | "setup";
  status: "open" | "complete" | "expired" | null;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number | null;
  customer: string | null;
  subscription: string | null;
  payment_intent: string | null;
  metadata: Record<string, string>;
}

export function createInvoiceCheckout(
  env: Env,
  args: {
    invoiceId: string;
    invoiceNumber: string;
    description: string;
    amountCents: number;
    customerEmail?: string | null;
    successUrl: string;
    cancelUrl: string;
  },
): Promise<CheckoutSession> {
  return stripeRequest<CheckoutSession>(
    env,
    "POST",
    "checkout/sessions",
    {
      mode: "payment",
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      customer_email: args.customerEmail || undefined,
      client_reference_id: args.invoiceId,
      metadata: { invoice_id: args.invoiceId, kind: "invoice" },
      payment_intent_data: { metadata: { invoice_id: args.invoiceId }, description: `Invoice ${args.invoiceNumber}` },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: args.amountCents,
            product_data: { name: `Invoice ${args.invoiceNumber}`, description: args.description.slice(0, 250) },
          },
        },
      ],
    },
    `invoice-${args.invoiceId}-${args.amountCents}`,
  );
}

export function createMaintenanceCheckout(
  env: Env,
  args: {
    planId: string;
    planName: string;
    monthlyCents: number;
    customerEmail?: string | null;
    successUrl: string;
    cancelUrl: string;
  },
): Promise<CheckoutSession> {
  return stripeRequest<CheckoutSession>(env, "POST", "checkout/sessions", {
    mode: "subscription",
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    customer_email: args.customerEmail || undefined,
    client_reference_id: args.planId,
    metadata: { plan_id: args.planId, kind: "maintenance" },
    subscription_data: { metadata: { plan_id: args.planId } },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: args.monthlyCents,
          recurring: { interval: "month" },
          product_data: { name: args.planName },
        },
      },
    ],
  });
}

export function retrieveCheckoutSession(env: Env, id: string): Promise<CheckoutSession> {
  return stripeRequest<CheckoutSession>(env, "GET", `checkout/sessions/${encodeURIComponent(id)}`);
}

export function createBillingPortal(env: Env, customer: string, returnUrl: string): Promise<{ url: string }> {
  return stripeRequest<{ url: string }>(env, "POST", "billing_portal/sessions", { customer, return_url: returnUrl });
}

/* ---------------- Webhooks ---------------- */

const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signWebhookPayload(payload: string, secret: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`)));
  return `t=${timestamp},v1=${sig}`;
}

/** Verify a `Stripe-Signature` header. Returns true only for a fresh, correctly signed payload. */
export async function verifyWebhookSignature(
  payload: string,
  header: string | null | undefined,
  secret: string,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return false;
  const expected = (await signWebhookPayload(payload, secret, t)).split("v1=")[1];
  return signatures.some((sig) => {
    if (sig.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
}

export interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, any> };
}
