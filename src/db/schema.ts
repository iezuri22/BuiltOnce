import {
  pgTable,
  text,
  integer,
  timestamp,
  date,
  boolean,
  jsonb,
  serial,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

/** Inbound inquiries from the public "Start a project" form (or added by hand). */
export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  company: text("company"),
  phone: text("phone"),
  service: text("service"),
  budget: text("budget"),
  timeline: text("timeline"),
  message: text("message").notNull(),
  source: text("source").default("website").notNull(),
  // new | contacted | discovery | proposal | won | lost
  status: text("status").default("new").notNull(),
  aiSummary: text("ai_summary"),
  clientId: integer("client_id"),
  createdAt: createdAt(),
});

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  company: text("company"),
  email: text("email"),
  phone: text("phone"),
  notes: text("notes"),
  stripeCustomerId: text("stripe_customer_id"),
  createdAt: createdAt(),
});

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id")
    .references(() => clients.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  // discovery | proposal | active | maintenance | closed
  status: text("status").default("discovery").notNull(),
  summary: text("summary"),
  openQuestions: jsonb("open_questions").$type<string[]>().default([]).notNull(),
  assumptions: jsonb("assumptions").$type<string[]>().default([]).notNull(),
  risks: jsonb("risks").$type<string[]>().default([]).notNull(),
  startDate: date("start_date"),
  hourlyRate: integer("hourly_rate").default(125).notNull(),
  // Proposal / quote
  shareToken: text("share_token").notNull().unique(),
  quoteStatus: text("quote_status").default("draft").notNull(), // draft | sent | accepted | declined
  quoteIntro: text("quote_intro"),
  quoteTerms: text("quote_terms"),
  quoteSentAt: timestamp("quote_sent_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  acceptedBy: text("accepted_by"),
  createdAt: createdAt(),
});

/** Raw meeting notes, call transcripts and emails that requirements come from. */
export const notes = pgTable("notes", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .references(() => projects.id, { onDelete: "cascade" })
    .notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  meetingDate: date("meeting_date"),
  extracted: boolean("extracted").default(false).notNull(),
  createdAt: createdAt(),
});

export const requirements = pgTable("requirements", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .references(() => projects.id, { onDelete: "cascade" })
    .notNull(),
  noteId: integer("note_id").references(() => notes.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  detail: text("detail"),
  category: text("category").default("functional").notNull(),
  priority: text("priority").default("must").notNull(), // must | should | could
  inScope: boolean("in_scope").default(true).notNull(),
  createdAt: createdAt(),
});

/** A phase is a timeline block, a line on the quote, and a unit of payment. */
export const phases = pgTable("phases", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .references(() => projects.id, { onDelete: "cascade" })
    .notNull(),
  position: integer("position").default(0).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  deliverables: jsonb("deliverables").$type<{ title: string; hours: number }[]>().default([]).notNull(),
  durationWeeks: integer("duration_weeks").default(2).notNull(),
  startDate: date("start_date"),
  endDate: date("end_date"),
  priceCents: integer("price_cents").default(0).notNull(),
  // planned | in_progress | done
  status: text("status").default("planned").notNull(),
  // unpaid | pending | paid
  paymentStatus: text("payment_status").default("unpaid").notNull(),
  createdAt: createdAt(),
});

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  phaseId: integer("phase_id").references(() => phases.id, { onDelete: "set null" }),
  maintenanceId: integer("maintenance_id"),
  kind: text("kind").notNull(), // phase | maintenance | manual
  amountCents: integer("amount_cents").notNull(),
  status: text("status").default("pending").notNull(), // pending | paid | failed | refunded
  method: text("method").default("stripe").notNull(), // stripe | manual
  stripeSessionId: text("stripe_session_id"),
  stripeInvoiceId: text("stripe_invoice_id"),
  note: text("note"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const maintenancePlans = pgTable("maintenance_plans", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .references(() => projects.id, { onDelete: "cascade" })
    .notNull(),
  tier: text("tier").notNull(),
  monthlyCents: integer("monthly_cents").notNull(),
  includes: jsonb("includes").$type<string[]>().default([]).notNull(),
  // proposed | active | past_due | canceled
  status: text("status").default("proposed").notNull(),
  stripeSubscriptionId: text("stripe_subscription_id"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  canceledAt: timestamp("canceled_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** Marketing drafts: posts, case studies, outreach emails. */
export const contentDrafts = pgTable("content_drafts", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  topic: text("topic").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  status: text("status").default("draft").notNull(), // draft | published
  createdAt: createdAt(),
});

export type Lead = typeof leads.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Note = typeof notes.$inferSelect;
export type Requirement = typeof requirements.$inferSelect;
export type Phase = typeof phases.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type MaintenancePlan = typeof maintenancePlans.$inferSelect;
export type ContentDraft = typeof contentDrafts.$inferSelect;
