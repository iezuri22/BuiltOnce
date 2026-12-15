import type { Context } from "hono";
import type { AppEnv } from "../env";
import {
  type ClientLink,
  type ClientUser,
  MAX_EMAILS_PER_HOUR,
  absoluteUrl,
  createClientUser,
  createLink,
  dropLink,
  findUserByEmail,
  isoIn,
  normalizeEmail,
  recentEmails,
} from "./accounts";
import { sendEmail } from "./email";
import { createClientRecord, submitProjectRequest } from "./portal";
import { logActivity } from "./services";

/**
 * Email sign-in: we send a one-time link and a 6-digit code. Signing up works the same way: the
 * project request waits in a link until the email is confirmed, then the account and project are made.
 */

/** What /start collects. Stored with a sign-up link until it's confirmed. */
export type SignupDetails = Record<string, string | undefined> & { name: string; email: string };

export type SendResult = "sent" | "limited" | "failed";

function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

function signoff(c: Context<AppEnv>): string {
  return `— The ${c.get("settings").business_name} team`;
}

/** Email a sign-in link and code to someone with a portal account. */
export async function sendSignIn(c: Context<AppEnv>, user: ClientUser, next: string): Promise<SendResult> {
  const db = c.env.DB;
  if ((await recentEmails(db, user.email)) >= MAX_EMAILS_PER_HOUR) return "limited";
  const { id, token, code } = await createLink(db, {
    kind: "login",
    email: user.email,
    clientId: user.client_id,
    userId: user.id,
    payload: { next },
    withCode: true,
  });
  const name = firstName(user.name);
  const sent = await sendEmail(
    c.env,
    user.email,
    `Your ${c.get("settings").business_name} sign-in code: ${code}`,
    [
      name ? `Hi ${name},` : "Hi,",
      "",
      `Your sign-in code is ${code}`,
      "",
      "Or sign in with this link:",
      absoluteUrl(c, `/portal/verify/${token}`),
      "",
      "Both work once, for the next 15 minutes. If you didn't ask to sign in, you can ignore this email.",
      "",
      signoff(c),
    ].join("\n"),
  );
  if (sent) return "sent";
  await dropLink(db, id);
  return "failed";
}

/** Email a code and link that confirm a sign-up. */
export async function sendSignupConfirmation(c: Context<AppEnv>, details: SignupDetails): Promise<SendResult> {
  const db = c.env.DB;
  const email = normalizeEmail(details.email);
  if ((await recentEmails(db, email)) >= MAX_EMAILS_PER_HOUR) return "limited";
  const { id, token, code } = await createLink(db, { kind: "signup", email, name: details.name, payload: details, withCode: true });
  const name = firstName(details.name);
  const sent = await sendEmail(
    c.env,
    email,
    `Confirm your email: ${code}`,
    [
      name ? `Hi ${name},` : "Hi,",
      "",
      "Confirm your email and we'll send your project to the team.",
      "",
      `Your code is ${code}`,
      "",
      "Or confirm with this link:",
      absoluteUrl(c, `/portal/verify/${token}`),
      "",
      "Both work once, for the next 3 days. If you didn't ask for this, you can ignore this email and nothing will be sent.",
      "",
      signoff(c),
    ].join("\n"),
  );
  if (sent) return "sent";
  await dropLink(db, id);
  return "failed";
}

/**
 * Turn a sign-up into an account and a project.
 * - The email already has an account: the project goes to that person's organization.
 * - Confirmed by email, and exactly one client we added in admin has this email and nobody in the
 *   portal yet: they become that client's first portal user, so their invoices and plans are there.
 * - Otherwise: a new client, with this person as its owner.
 */
export async function completeSignup(
  c: Context<AppEnv>,
  details: SignupDetails,
  opts: { verified: boolean },
): Promise<{ clientId: string; userId: string; projectId: string }> {
  const db = c.env.DB;
  const email = normalizeEmail(details.email);
  let clientId: string;
  let userId: string;
  const user = await findUserByEmail(db, email);
  if (user) {
    clientId = user.client_id;
    userId = user.id;
  } else {
    let existing: string | null = null;
    if (opts.verified) {
      const { results } = await db
        .prepare(
          "SELECT c.id FROM clients c WHERE lower(c.email) = ? AND NOT EXISTS (SELECT 1 FROM client_users u WHERE u.client_id = c.id) LIMIT 2",
        )
        .bind(email)
        .all<{ id: string }>();
      if (results?.length === 1) existing = results[0]!.id;
    }
    if (existing) {
      clientId = existing;
      await db
        .prepare("UPDATE clients SET company = COALESCE(company, ?), phone = COALESCE(phone, ?), website = COALESCE(website, ?) WHERE id = ?")
        .bind(details.company?.slice(0, 200) || null, details.phone?.slice(0, 50) || null, details.website?.slice(0, 300) || null, clientId)
        .run();
    } else {
      clientId = await createClientRecord(db, {
        name: details.name,
        email,
        company: details.company,
        phone: details.phone,
        website: details.website,
        source: details.source || "Website",
      });
    }
    try {
      userId = await createClientUser(db, { clientId, name: details.name, email, role: "owner" });
    } catch {
      // The same email signed up twice at once: use the account the other request made.
      if (!existing) await db.prepare("DELETE FROM clients WHERE id = ?").bind(clientId).run();
      const winner = await findUserByEmail(db, email);
      if (!winner) throw new Error("Could not create the portal account");
      clientId = winner.client_id;
      userId = winner.id;
    }
    await logActivity(db, null, "portal", `${details.name} signed up for the portal${existing ? " (matched an existing client)" : ""}`);
  }
  const client = await db.prepare("SELECT company FROM clients WHERE id = ?").bind(clientId).first<{ company: string | null }>();
  const projectId = await submitProjectRequest(c, {
    clientId,
    company: client?.company || details.company || null,
    person: { name: details.name, email },
    values: details,
  });
  return { clientId, userId, projectId };
}

/** Sign-ups whose email hasn't been confirmed yet: the newest per address, from the last 30 days. */
export async function unconfirmedSignups(db: D1Database): Promise<(ClientLink & { details: SignupDetails | null })[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM client_links l
       WHERE l.kind = 'signup' AND l.used_at IS NULL AND l.created_at > ?
         AND NOT EXISTS (SELECT 1 FROM client_links l2 WHERE l2.kind = 'signup' AND l2.email = l.email AND l2.created_at > l.created_at)
       ORDER BY l.created_at DESC LIMIT 50`,
    )
    .bind(isoIn(-30 * 86_400_000))
    .all<ClientLink>();
  return (results ?? []).map((l) => {
    let details: SignupDetails | null = null;
    try {
      details = l.payload ? (JSON.parse(l.payload) as SignupDetails) : null;
    } catch {}
    return { ...l, details };
  });
}
