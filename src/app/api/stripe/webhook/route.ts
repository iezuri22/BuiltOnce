import type Stripe from "stripe";
import { getStripe, stripeEnabled } from "@/lib/stripe";
import { fulfillCheckout, handleInvoiceFailed, recordInvoicePaid, setSubscriptionStatus } from "@/lib/billing";

/**
 * Stripe → Built Once. In the Stripe dashboard, add an endpoint at
 * https://builtonce.org/api/stripe/webhook for these events:
 * checkout.session.completed, checkout.session.async_payment_succeeded,
 * invoice.paid, invoice.payment_failed, customer.subscription.updated,
 * customer.subscription.deleted. Put its signing secret in STRIPE_WEBHOOK_SECRET.
 */
export async function POST(request: Request) {
  if (!stripeEnabled() || !process.env.STRIPE_WEBHOOK_SECRET) {
    return new Response("Stripe not configured", { status: 501 });
  }
  const body = await request.text();
  const signature = request.headers.get("stripe-signature") ?? "";
  let event: Stripe.Event;
  try {
    event = await getStripe().webhooks.constructEventAsync(body, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await fulfillCheckout(event.data.object);
      break;
    case "invoice.paid":
      await recordInvoicePaid(event.data.object);
      break;
    case "invoice.payment_failed":
      await handleInvoiceFailed(event.data.object);
      break;
    case "customer.subscription.updated": {
      const sub = event.data.object;
      if (sub.status === "past_due" || sub.status === "unpaid") await setSubscriptionStatus(sub.id, "past_due");
      else if (sub.status === "active") await setSubscriptionStatus(sub.id, "active");
      break;
    }
    case "customer.subscription.deleted":
      await setSubscriptionStatus(event.data.object.id, "canceled");
      break;
  }
  return Response.json({ received: true });
}
