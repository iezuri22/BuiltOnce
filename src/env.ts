import type { PortalUser } from "./lib/accounts";
import type { Settings } from "./lib/settings";
import type { AdminNav } from "./views/admin-layout";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SITE_URL: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  ANTHROPIC_API_KEY?: string;
  /** Only for tests / proxies. Leave unset in production. */
  ANTHROPIC_BASE_URL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** Only for tests. Leave unset in production. */
  STRIPE_API_BASE?: string;
  RESEND_API_KEY?: string;
  /** Only for tests. Leave unset in production. */
  RESEND_API_BASE?: string;
  NOTIFY_EMAIL?: string;
  FROM_EMAIL?: string;
}

/** clientUser is the signed-in client portal user, if any (loaded once per request). */
export type AppEnv = { Bindings: Env; Variables: { settings: Settings; clientUser: PortalUser | null; adminNav?: AdminNav } };
