import type { Env } from "../env";

/**
 * Optional owner notifications through Resend (https://resend.com).
 * If RESEND_API_KEY / NOTIFY_EMAIL aren't set, this quietly does nothing: everything
 * also shows up on the admin dashboard.
 */
export async function notifyOwner(env: Env, subject: string, text: string): Promise<void> {
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) return;
  try {
    await fetch(resendUrl(env), {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.FROM_EMAIL || "Built Once <notifications@builtonce.org>",
        to: [env.NOTIFY_EMAIL],
        subject,
        text: `${text}\n\n— Built Once\n${env.SITE_URL}/admin`,
      }),
    });
  } catch (err) {
    console.error("notifyOwner failed", err);
  }
}

function resendUrl(env: Env): string {
  return `${env.RESEND_API_BASE || "https://api.resend.com"}/emails`;
}

export function emailConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY);
}

/**
 * Email a client (sign-in codes, team invites, replies to their requests).
 * Returns false when email isn't set up or sending failed, so callers can show the link instead.
 */
export async function sendEmail(env: Env, to: string, subject: string, text: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  try {
    const res = await fetch(resendUrl(env), {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.FROM_EMAIL || "Built Once <notifications@builtonce.org>", to: [to], subject, text }),
    });
    return res.ok;
  } catch (err) {
    console.error("sendEmail failed", err);
    return false;
  }
}

/** A mailto: link so the owner sends client emails from their own inbox. */
export function mailtoLink(to: string | null | undefined, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to ?? "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
