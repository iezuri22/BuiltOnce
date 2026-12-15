import type { Env } from "../env";

/**
 * Optional owner notifications through Resend (https://resend.com).
 * If RESEND_API_KEY / NOTIFY_EMAIL aren't set, this quietly does nothing: everything
 * also shows up on the admin dashboard.
 */
export async function notifyOwner(env: Env, subject: string, text: string): Promise<void> {
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) return;
  try {
    await fetch("https://api.resend.com/emails", {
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

/** A mailto: link so the owner sends client emails from their own inbox. */
export function mailtoLink(to: string | null | undefined, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to ?? "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
