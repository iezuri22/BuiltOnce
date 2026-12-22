export const PROJECT_STATUSES = {
  inquiry: "New inquiry",
  discovery: "Discovery",
  proposal: "Proposal sent",
  active: "In progress",
  complete: "Complete",
  maintenance: "On maintenance",
  lost: "Closed",
} as const;
export type ProjectStatus = keyof typeof PROJECT_STATUSES;

export const PHASE_STATUSES = { planned: "Planned", in_progress: "In progress", done: "Done" } as const;
export type PhaseStatus = keyof typeof PHASE_STATUSES;

export const PROSPECT_STATUSES = {
  to_contact: "To contact",
  contacted: "Contacted",
  replied: "Replied",
  call_booked: "Call booked",
  won: "Won",
  not_now: "Not now",
} as const;
export type ProspectStatus = keyof typeof PROSPECT_STATUSES;

export const PAYMENT_METHODS = { card: "Card", zelle: "Zelle", ach: "ACH / bank", check: "Check", cash: "Cash", other: "Other" } as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;

export interface Client {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  source: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  client_id: string;
  name: string;
  type: string;
  status: ProjectStatus;
  summary: string | null;
  budget: string | null;
  desired_timeline: string | null;
  start_date: string | null;
  hourly_rate_cents: number | null;
  requirements_json: string | null;
  requirements_source: string | null;
  requirements_updated_at: string | null;
  /** The requirements as the client sees them, once shared. */
  shared_requirements_json: string | null;
  requirements_shared_at: string | null;
  /** The copy the client approved, when, and who did. */
  approved_requirements_json: string | null;
  requirements_approved_at: string | null;
  requirements_approved_by: string | null;
  /** The last client message the team has opened. */
  team_seen_message: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectWithClient extends Project {
  client_name: string;
  client_company: string | null;
  client_email: string | null;
}

export interface Note {
  id: string;
  project_id: string;
  kind: string;
  title: string | null;
  body: string;
  /** When it was shared with the client. Private until then. */
  shared_at: string | null;
  /** The day of the meeting, if it was given. */
  met_on: string | null;
  /** What was found in it (see lib/meetings.ts), to check before any of it is added to the project. */
  found_json: string | null;
  /** When the checked items were added. */
  applied_at: string | null;
  created_at: string;
}

export interface Phase {
  id: string;
  project_id: string;
  position: number;
  name: string;
  description: string | null;
  deliverables: string | null;
  weeks: number;
  hours: number;
  price_cents: number;
  status: PhaseStatus;
}

export interface QuoteSnapshotPhase {
  id: string;
  name: string;
  description: string;
  deliverables: string[];
  weeks: number;
  hours: number;
  price_cents: number;
}

export interface QuoteSnapshot {
  project_name: string;
  project_type: string;
  client_name: string;
  client_company: string | null;
  client_email: string | null;
  summary: string;
  goals: string[];
  phases: QuoteSnapshotPhase[];
  start_date: string;
  rate_cents: number;
}

export interface Quote {
  id: string;
  project_id: string;
  number: string;
  status: "draft" | "sent" | "accepted" | "declined" | "void";
  token: string;
  intro: string | null;
  terms: string | null;
  total_cents: number;
  valid_until: string | null;
  snapshot_json: string;
  created_at: string;
  sent_at: string | null;
  viewed_at: string | null;
  accepted_at: string | null;
  accepted_name: string | null;
  declined_at: string | null;
  decline_reason: string | null;
}

export interface Invoice {
  id: string;
  project_id: string;
  quote_id: string | null;
  phase_id: string | null;
  number: string;
  description: string;
  amount_cents: number;
  status: "draft" | "open" | "paid" | "void";
  due_date: string | null;
  token: string;
  stripe_session_id: string | null;
  paid_at: string | null;
  paid_method: string | null;
  created_at: string;
}

export interface MaintenancePlan {
  id: string;
  project_id: string;
  tier: string;
  name: string;
  monthly_cents: number;
  hours_included: number;
  scope: string | null;
  status: "draft" | "pending" | "active" | "past_due" | "paused" | "canceled";
  token: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
  started_at: string | null;
  canceled_at: string | null;
  created_at: string;
}

export interface MaintenanceLog {
  id: string;
  plan_id: string;
  work_date: string;
  hours: number;
  description: string;
  created_at: string;
}

export interface Payment {
  id: string;
  project_id: string | null;
  invoice_id: string | null;
  plan_id: string | null;
  amount_cents: number;
  method: string;
  reference: string | null;
  paid_at: string;
}

export interface Prospect {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  website: string | null;
  source: string | null;
  status: ProspectStatus;
  next_follow_up: string | null;
  last_contacted: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Content {
  id: string;
  kind: string;
  title: string;
  slug: string | null;
  body: string;
  source_ref: string | null;
  status: "draft" | "published";
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: number;
  project_id: string | null;
  kind: string;
  message: string;
  created_at: string;
}
