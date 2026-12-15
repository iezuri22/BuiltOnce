import "server-only";
import { site } from "./site";

/**
 * Optional email notifications through Resend (https://resend.com).
 * Set RESEND_API_KEY and NOTIFY_FROM (a sender on your verified domain).
 * Without them, new leads still show up on the admin dashboard.
 */
export async function notifyOwner(subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFY_FROM;
  if (!key || !from) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: process.env.NOTIFY_TO ?? site.email, subject, text }),
    });
  } catch (err) {
    console.error("notifyOwner failed", err);
  }
}
