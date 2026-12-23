import { z } from "zod";
import { DEFAULT_TIME_ZONE } from "./util";

export const MaintenanceTierSchema = z.object({
  id: z.string(),
  name: z.string(),
  monthly_cents: z.number().int().nonnegative(),
  hours_included: z.number().nonnegative(),
  scope: z.array(z.string()),
});
export type MaintenanceTier = z.infer<typeof MaintenanceTierSchema>;

export interface Settings {
  business_name: string;
  owner_name: string;
  tagline: string;
  contact_email: string;
  location: string;
  /** An IANA name. Dates everywhere are worked out in it. */
  time_zone: string;
  /** Square photo for the home page: an https:// link or a path under /img/. */
  photo_url: string;
  booking_url: string;
  linkedin_url: string;
  github_url: string;
  instagram_url: string;
  hourly_rate_cents: number;
  quote_valid_days: number;
  payment_terms_days: number;
  payment_instructions: string;
  quote_terms: string;
  brand_voice: string;
  show_prices: boolean;
  maintenance_tiers: MaintenanceTier[];
}

export const DEFAULT_TIERS: MaintenanceTier[] = [
  {
    id: "care",
    name: "Care",
    monthly_cents: 14900,
    hours_included: 1,
    scope: [
      "Hosting and uptime looked after",
      "Software updates applied as they come out",
      "Backups checked monthly",
      "1 hour of small changes or edits",
    ],
  },
  {
    id: "grow",
    name: "Grow",
    monthly_cents: 34900,
    hours_included: 3,
    scope: [
      "Everything in Care",
      "3 hours of changes, content or small features",
      "Monthly report: what changed, what's next",
      "Priority email support",
    ],
  },
  {
    id: "partner",
    name: "Partner",
    monthly_cents: 74900,
    hours_included: 8,
    scope: [
      "Everything in Grow",
      "8 hours for improvements and new features",
      "Quarterly roadmap call",
      "Next-business-day response",
    ],
  },
];

export const DEFAULT_SETTINGS: Settings = {
  business_name: "Built Once",
  owner_name: "Ifeanyi Ezurike",
  tagline: "Websites, apps and automations that take the busywork out of running a small business.",
  contact_email: "iezuri22@gmail.com",
  location: "",
  time_zone: DEFAULT_TIME_ZONE,
  photo_url: "",
  booking_url: "",
  linkedin_url: "",
  github_url: "https://github.com/iezuri22",
  instagram_url: "",
  hourly_rate_cents: 10000,
  quote_valid_days: 30,
  payment_terms_days: 7,
  payment_instructions: "Prefer not to pay by card? Reply to your invoice email and we'll send Zelle or ACH details.",
  quote_terms: [
    "Work is billed by phase. Each phase is invoiced when it starts; the first phase is due when you accept.",
    "Each phase includes one round of revisions. New features outside this scope are quoted separately before any work starts.",
    "Timelines assume feedback within 2 business days. Delays in feedback move the dates by the same amount.",
    "You own the finished work, code and content once the final phase is paid.",
    "Either side can pause or end the project at the end of any phase; you only pay for phases that have started.",
  ].join("\n"),
  brand_voice:
    "Plain, warm and direct. Short sentences. Concrete outcomes over buzzwords. Confident but never salesy. No emojis unless the channel calls for them.",
  show_prices: false,
  maintenance_tiers: DEFAULT_TIERS,
};

type SettingKey = keyof Settings;
const NUMBER_KEYS: SettingKey[] = ["hourly_rate_cents", "quote_valid_days", "payment_terms_days"];
const BOOLEAN_KEYS: SettingKey[] = ["show_prices"];

export async function loadSettings(db: D1Database): Promise<Settings> {
  const settings: Settings = structuredClone(DEFAULT_SETTINGS);
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  for (const row of results ?? []) {
    const key = row.key as SettingKey;
    if (!(key in settings)) continue;
    try {
      if (key === "maintenance_tiers") {
        const parsed = z.array(MaintenanceTierSchema).safeParse(JSON.parse(row.value));
        if (parsed.success && parsed.data.length) settings.maintenance_tiers = parsed.data;
      } else if (NUMBER_KEYS.includes(key)) {
        const n = Number(row.value);
        if (Number.isFinite(n)) (settings as any)[key] = n;
      } else if (BOOLEAN_KEYS.includes(key)) {
        (settings as any)[key] = row.value === "true";
      } else {
        (settings as any)[key] = row.value;
      }
    } catch {
      // Ignore a bad stored value and keep the default.
    }
  }
  return settings;
}

export async function saveSettings(db: D1Database, values: Partial<Settings>): Promise<void> {
  const stmts = Object.entries(values)
    .filter(([key, value]) => key in DEFAULT_SETTINGS && value !== undefined)
    .map(([key, value]) =>
      db
        .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(key, typeof value === "string" ? value : JSON.stringify(value)),
    );
  if (stmts.length) await db.batch(stmts);
}
