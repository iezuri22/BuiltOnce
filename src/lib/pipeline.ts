import { isBuilt, roadmap } from "./portal";
import type { Phase, ProjectStatus, ProjectWithClient } from "./types";

/** Every project at a glance, for the dashboard and the Projects page. */

export interface PipelineProject extends ProjectWithClient {
  phases: Phase[];
  /** The agreed phases on the calendar, once work has a start date. */
  plan: ReturnType<typeof roadmap<Phase>> | null;
  /** What the plan adds up to. */
  value_cents: number;
  paid_cents: number;
  /** Invoiced and not paid yet. */
  due_cents: number;
  open_invoices: number;
  overdue: number;
  open_tasks: number;
  late_tasks: number;
  quote: string | null;
  quote_viewed: string | null;
  quote_number: string | null;
  care: number;
}

const TASKS = "(SELECT project_id, due_on FROM team_tasks WHERE done_at IS NULL UNION ALL SELECT project_id, due_on FROM project_tasks WHERE done_at IS NULL)";
/** The quote that matters now: one to send, then one that's out, then one they've accepted. */
const quote = (column: string) => `(SELECT q.${column} FROM quotes q WHERE q.project_id = p.id AND q.status NOT IN ('void', 'declined') ORDER BY CASE q.status WHEN 'draft' THEN 0 WHEN 'sent' THEN 1 ELSE 2 END, q.created_at DESC LIMIT 1)`;

export async function pipeline(db: D1Database, today: string): Promise<PipelineProject[]> {
  const [projects, phases] = await db.batch([
    db
      .prepare(
        `SELECT p.*, c.name AS client_name, c.company AS client_company, c.email AS client_email,
           (SELECT COALESCE(SUM(amount_cents), 0) FROM payments x WHERE x.project_id = p.id AND x.plan_id IS NULL) AS paid_cents,
           (SELECT COALESCE(SUM(amount_cents), 0) FROM invoices x WHERE x.project_id = p.id AND x.status = 'open') AS due_cents,
           (SELECT COUNT(*) FROM invoices x WHERE x.project_id = p.id AND x.status = 'open') AS open_invoices,
           (SELECT COUNT(*) FROM invoices x WHERE x.project_id = p.id AND x.status = 'open' AND x.due_date < ?1) AS overdue,
           (SELECT COUNT(*) FROM ${TASKS} t WHERE t.project_id = p.id) AS open_tasks,
           (SELECT COUNT(*) FROM ${TASKS} t WHERE t.project_id = p.id AND t.due_on < ?1) AS late_tasks,
           ${quote("status")} AS quote, ${quote("number")} AS quote_number, ${quote("viewed_at")} AS quote_viewed,
           EXISTS (SELECT 1 FROM maintenance_plans m WHERE m.project_id = p.id AND m.status IN ('pending', 'active', 'past_due')) AS care
         FROM projects p JOIN clients c ON c.id = p.client_id ORDER BY p.updated_at DESC`,
      )
      .bind(today),
    db.prepare("SELECT * FROM phases ORDER BY project_id, position"),
  ]);
  const byProject = new Map<string, Phase[]>();
  for (const x of (phases!.results ?? []) as Phase[]) byProject.set(x.project_id, [...(byProject.get(x.project_id) ?? []), x]);
  return ((projects!.results ?? []) as PipelineProject[]).map((p) => {
    const mine = byProject.get(p.id) ?? [];
    return {
      ...p,
      phases: mine,
      value_cents: mine.reduce((sum, x) => sum + x.price_cents, 0),
      plan: mine.length && p.start_date && isBuilt(p.status) ? roadmap(mine, p.start_date, today) : null,
    };
  });
}

export interface NextStep {
  /** A few words, for a list. */
  short: string;
  text: string;
  tab: string;
  cta: string;
  /** It's the client's move. */
  waiting?: boolean;
}

/** What would move a project along. Null when nothing's pending. */
export function nextStep(p: {
  status: ProjectStatus;
  client_name: string;
  hasRequirements: boolean;
  phases: number;
  quote: string | null;
  quote_number: string | null;
  quote_viewed: string | null;
  open_invoices: number;
  care: boolean;
}): NextStep | null {
  const who = p.client_name.trim().split(/\s+/)[0] || "the client";
  if (p.status === "lost") return null;
  if (!isBuilt(p.status) && !p.quote) {
    if (!p.hasRequirements) return { short: "Add a meeting", text: "Add a meeting or notes, and the requirements come from there.", tab: "requirements", cta: "Add a meeting" };
    if (!p.phases) return { short: "Draft the plan", text: "The requirements are in. The plan and timeline come next.", tab: "plan", cta: "Draft the plan" };
    return { short: "Create the quote", text: "The plan is ready to be quoted.", tab: "quote", cta: "Create the quote" };
  }
  if (p.quote === "draft") return { short: "Send the quote", text: `Quote ${p.quote_number} is ready to send to ${who}.`, tab: "quote", cta: "Send the quote" };
  if (p.quote === "sent") return { short: `Waiting on ${who}`, text: `Waiting on ${who} to accept ${p.quote_number}${p.quote_viewed ? ". They've opened it" : ""}.`, tab: "quote", cta: "Open the quote", waiting: true };
  if (p.open_invoices) return { short: `${p.open_invoices} unpaid invoice${p.open_invoices > 1 ? "s" : ""}`, text: `${p.open_invoices} invoice${p.open_invoices > 1 ? "s" : ""} waiting for payment.`, tab: "billing", cta: "Open billing", waiting: true };
  if (p.status === "complete" && !p.care) return { short: "Offer a care plan", text: "The work is finished. A care plan covers changes and new features.", tab: "maintenance", cta: "Offer a care plan" };
  if (p.status === "active") return { short: "On plan", text: "Work is under way. Starting a phase opens its invoice.", tab: "plan", cta: "Open the plan" };
  return null;
}

/** The arrows across the top: the way a project goes, from first contact to looking after it. */
export const STAGES = [
  ["inquiry", "Inquiry"],
  ["discovery", "Discovery"],
  ["proposal", "Proposal"],
  ["active", "In progress"],
  ["complete", "Complete"],
  ["maintenance", "Care plan"],
] as const satisfies readonly (readonly [ProjectStatus, string])[];
