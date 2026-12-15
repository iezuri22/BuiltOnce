import { describe, expect, it } from "vitest";
import { checkPassword, createSessionValue, verifySessionValue } from "../../src/lib/auth";
import { formEncode, signWebhookPayload, verifyWebhookSignature } from "../../src/lib/stripe";

describe("formEncode", () => {
  it("encodes nested objects and arrays the way Stripe expects", () => {
    const body = formEncode({
      mode: "payment",
      line_items: [{ price_data: { currency: "usd", unit_amount: 5000 }, quantity: 1 }],
      metadata: { invoice_id: "inv 1" },
      skip: undefined,
    });
    expect(decodeURIComponent(body)).toBe(
      "mode=payment&line_items[0][price_data][currency]=usd&line_items[0][price_data][unit_amount]=5000&line_items[0][quantity]=1&metadata[invoice_id]=inv 1",
    );
  });
});

describe("webhook signatures", () => {
  const secret = "whsec_test";
  const payload = JSON.stringify({ id: "evt_1", type: "invoice.paid" });
  const now = 1_800_000_000;

  it("accepts a fresh, correctly signed payload", async () => {
    const header = await signWebhookPayload(payload, secret, now);
    expect(await verifyWebhookSignature(payload, header, secret, 300, now + 10)).toBe(true);
  });

  it("rejects tampering, wrong secrets, stale timestamps and junk headers", async () => {
    const header = await signWebhookPayload(payload, secret, now);
    expect(await verifyWebhookSignature(payload + " ", header, secret, 300, now)).toBe(false);
    expect(await verifyWebhookSignature(payload, header, "whsec_other", 300, now)).toBe(false);
    expect(await verifyWebhookSignature(payload, header, secret, 300, now + 301)).toBe(false);
    expect(await verifyWebhookSignature(payload, "garbage", secret, 300, now)).toBe(false);
    expect(await verifyWebhookSignature(payload, null, secret, 300, now)).toBe(false);
  });

  it("accepts any matching v1 signature when Stripe rotates secrets", async () => {
    const good = (await signWebhookPayload(payload, secret, now)).split("v1=")[1];
    const header = `t=${now},v1=${"0".repeat(64)},v1=${good}`;
    expect(await verifyWebhookSignature(payload, header, secret, 300, now)).toBe(true);
  });
});

describe("admin session", () => {
  const env = { ADMIN_PASSWORD: "correct horse battery", SESSION_SECRET: "s3cret-for-tests" };
  const now = 1_800_000_000;

  it("signs and verifies a session cookie until it expires", async () => {
    const value = await createSessionValue(env, now);
    expect(await verifySessionValue(env, value, now + 60)).toBe(true);
    expect(await verifySessionValue(env, value, now + 15 * 24 * 3600)).toBe(false);
  });

  it("rejects forged or altered cookies", async () => {
    const value = await createSessionValue(env, now);
    const [exp, sig] = value.split(".");
    expect(await verifySessionValue(env, `${Number(exp) + 999}.${sig}`, now)).toBe(false);
    expect(await verifySessionValue({ ...env, SESSION_SECRET: "other" }, value, now)).toBe(false);
    expect(await verifySessionValue(env, "", now)).toBe(false);
    expect(await verifySessionValue(env, "abc.def", now)).toBe(false);
  });

  it("checks the password and refuses short ones", async () => {
    expect(await checkPassword(env, "correct horse battery")).toBe(true);
    expect(await checkPassword(env, "wrong")).toBe(false);
    expect(await checkPassword({ ADMIN_PASSWORD: "short" }, "short")).toBe(false);
  });
});
