import { z } from "zod";
import type { ProjectType, Requirements } from "./requirements";
import { addDays } from "./util";

export const PhaseDraftSchema = z.object({
  name: z.string().describe("Phase name, 1-4 words, e.g. 'Discovery', 'Design', 'Build: booking & payments'."),
  description: z.string().describe("One or two sentences the client will read."),
  deliverables: z.array(z.string()).describe("2-5 concrete things the client gets at the end of the phase."),
  weeks: z.number().describe("Calendar weeks for the phase, in 0.5 steps."),
  hours: z.number().describe("Estimated hours of work."),
});
export type PhaseDraft = z.infer<typeof PhaseDraftSchema>;

export const PlanDraftSchema = z.object({
  phases: z.array(PhaseDraftSchema),
  assumptions: z.array(z.string()).describe("Assumptions the estimate depends on."),
});
export type PlanDraft = z.infer<typeof PlanDraftSchema>;

const TEMPLATES: Record<ProjectType, PhaseDraft[]> = {
  website: [
    { name: "Discovery & content plan", description: "Align on goals, audience and pages. Gather copy, photos and brand assets.", deliverables: ["Sitemap", "Content checklist", "Moodboard"], weeks: 1, hours: 8 },
    { name: "Design", description: "Design the homepage and key templates for desktop and phone, with one round of revisions.", deliverables: ["Homepage design", "Inner page templates", "Mobile layouts"], weeks: 1.5, hours: 16 },
    { name: "Build", description: "Build the responsive site with forms, SEO basics and analytics.", deliverables: ["Working site on a preview link", "Contact/booking forms", "SEO + analytics setup"], weeks: 2, hours: 30 },
    { name: "Launch & handoff", description: "Final QA, domain and hosting, launch, and a walkthrough so you can edit content.", deliverables: ["Live site", "Training session", "Handoff notes"], weeks: 0.5, hours: 6 },
  ],
  advertising: [
    { name: "Goals & setup", description: "Agree on who you want to reach and what to spend each month, then set up the ad accounts in your name with call and form tracking.", deliverables: ["Ad accounts in your name", "Call and form tracking", "Campaign plan"], weeks: 1, hours: 8 },
    { name: "Ads & landing page", description: "Write and design the ads and the page they lead to, for you to approve before anything runs.", deliverables: ["Ads ready to run", "Landing page"], weeks: 1, hours: 12 },
    { name: "Launch & tune", description: "Run the ads for the first month, stop what isn't working and put the money behind what is.", deliverables: ["Live ads", "Weekly results", "Cost of each call and new client"], weeks: 4, hours: 12 },
  ],
  small_job: [
    { name: "The fix", description: "Agree on exactly what needs doing, do it, and check it with you before it goes live.", deliverables: ["The finished change", "A short note on what changed"], weeks: 0.5, hours: 3 },
  ],
  web_app: [
    { name: "Discovery & requirements", description: "Turn goals into a prioritized feature list, user roles and data model.", deliverables: ["Requirements doc", "User flows", "Data model"], weeks: 1, hours: 10 },
    { name: "UX & clickable prototype", description: "Design the main screens and test them with you before code is written.", deliverables: ["Clickable prototype", "Design system", "Sign-off on scope"], weeks: 2, hours: 24 },
    { name: "Core build", description: "Build accounts, the core workflows and the admin side.", deliverables: ["Staging app", "Core workflows", "Admin tools"], weeks: 4, hours: 80 },
    { name: "Integrations & payments", description: "Connect the outside systems (payments, email, calendars, data imports).", deliverables: ["Working integrations", "Notification emails", "Data import"], weeks: 2, hours: 30 },
    { name: "Testing & launch", description: "Automated tests, user testing, fixes, production launch and training.", deliverables: ["Test suite", "Production launch", "Training + docs"], weeks: 1, hours: 16 },
  ],
  mobile_app: [
    { name: "Discovery", description: "Define the users, the must-have features for version 1, and success metrics.", deliverables: ["V1 scope", "User flows", "Success metrics"], weeks: 1, hours: 10 },
    { name: "Design", description: "Design the app screens and interactions for iPhone (and Android if in scope).", deliverables: ["Screen designs", "Interactive prototype", "App icon"], weeks: 2, hours: 28 },
    { name: "Build", description: "Build the app, backend and sync, with test builds you can install along the way.", deliverables: ["Test builds", "Backend + data sync", "Core features"], weeks: 5, hours: 100 },
    { name: "Beta testing", description: "Put the app in testers' hands, fix what they find, polish performance.", deliverables: ["TestFlight beta", "Bug fixes", "Performance pass"], weeks: 2, hours: 20 },
    { name: "App Store launch", description: "Store listing, screenshots, review submission and launch support.", deliverables: ["Store listing", "Approved release", "Launch support"], weeks: 1, hours: 10 },
  ],
  dashboard: [
    { name: "Data discovery", description: "Find where the numbers live today and agree on the metrics that matter.", deliverables: ["Metric definitions", "Data source map", "Wireframe"], weeks: 1, hours: 10 },
    { name: "Data pipeline", description: "Connect and clean the data so it refreshes on its own.", deliverables: ["Automated data refresh", "Clean data model", "Data quality checks"], weeks: 2, hours: 24 },
    { name: "Dashboard build", description: "Build the dashboards, filters and drill-downs for each audience.", deliverables: ["Interactive dashboards", "Role-based views", "Scheduled reports"], weeks: 2, hours: 30 },
    { name: "Rollout & training", description: "Launch to your team with a walkthrough and a how-to guide.", deliverables: ["Launch", "Training session", "How-to guide"], weeks: 1, hours: 8 },
  ],
  automation: [
    { name: "Process mapping", description: "Map the current manual process and design the automated version.", deliverables: ["Before/after process map", "Automation spec"], weeks: 0.5, hours: 6 },
    { name: "Build automations", description: "Build and connect the automations with error alerts and logs.", deliverables: ["Working automations", "Error alerts", "Run log"], weeks: 1.5, hours: 20 },
    { name: "Testing & handoff", description: "Run it on real data alongside the old process, then hand it off.", deliverables: ["Parallel run results", "Handoff guide"], weeks: 0.5, hours: 6 },
  ],
  process_audit: [
    { name: "Workflow review", description: "Sit with the people doing the work and map how it actually moves: the steps, the tools, the hand-offs and how long each takes.", deliverables: ["Process map", "Hours spent per task", "Map of your tools and data"], weeks: 1, hours: 8 },
    { name: "Savings report", description: "For each slow or manual step: the fix (a form, an automation, a dashboard or AI), the hours it saves, what it costs to build and run, and the risks. Ranked, so you know where to start.", deliverables: ["Ranked list of fixes", "Hours saved vs. cost for each", "Recommended first project"], weeks: 1, hours: 8 },
    { name: "First fix", description: "Build the top fix on your own examples so you see the time it saves before committing to more.", deliverables: ["Working first fix", "Before/after time check with your team"], weeks: 1, hours: 12 },
  ],
  elearning: [
    { name: "Discovery & course map", description: "Agree on who learns what, map the courses and decide how progress and completion are tracked.", deliverables: ["Learner roles", "Course map", "Completion and certificate rules"], weeks: 1, hours: 10 },
    { name: "Platform design", description: "Design the learner home, lesson player, quizzes and the admin views, for desktop and phone.", deliverables: ["Screen designs", "Lesson and quiz templates", "Admin and reporting views"], weeks: 1.5, hours: 20 },
    { name: "Build", description: "Build accounts, courses, lessons, quizzes, progress tracking and certificates.", deliverables: ["Working platform on a preview link", "Quizzes and certificates", "Progress reports"], weeks: 4, hours: 70 },
    { name: "Courses & launch", description: "Load the first courses, test with real learners, launch and train your admins.", deliverables: ["First courses live", "Fixes from learner testing", "Admin training"], weeks: 1, hours: 14 },
  ],
  ai_tool: [
    { name: "Discovery & use cases", description: "Pick the highest-value tasks for AI and define what good output looks like.", deliverables: ["Use-case shortlist", "Example inputs/outputs", "Success criteria"], weeks: 1, hours: 10 },
    { name: "Prototype", description: "A working prototype on your real examples so you can judge quality early.", deliverables: ["Working prototype", "Quality review"], weeks: 2, hours: 28 },
    { name: "Build & guardrails", description: "Production build with review steps, privacy controls and cost limits.", deliverables: ["Production tool", "Human review flow", "Usage + cost controls"], weeks: 3, hours: 50 },
    { name: "Evaluation & launch", description: "Measure quality on a test set, launch and train your team.", deliverables: ["Evaluation report", "Launch", "Training"], weeks: 1, hours: 14 },
  ],
  other: [
    { name: "Discovery", description: "Clarify goals, scope and success criteria.", deliverables: ["Scope document", "Plan sign-off"], weeks: 1, hours: 8 },
    { name: "Build", description: "Build the agreed scope with regular check-ins.", deliverables: ["Working solution", "Weekly updates"], weeks: 3, hours: 50 },
    { name: "Launch & handoff", description: "Launch, train and hand off documentation.", deliverables: ["Launch", "Training", "Documentation"], weeks: 1, hours: 8 },
  ],
};

export function templateFor(type: ProjectType): PhaseDraft[] {
  return TEMPLATES[type].map((p) => ({ ...p, deliverables: [...p.deliverables] }));
}

/** Scale the build-heavy phases by how much the requirements ask for. */
export function complexityFactor(req: Requirements | null): number {
  if (!req) return 1;
  const must = req.features.filter((f) => f.priority === "must").length;
  const should = req.features.filter((f) => f.priority === "should").length;
  const integrations = req.integrations.length;
  const factor = 1 + 0.08 * Math.max(0, must - 4) + 0.04 * should + 0.06 * Math.max(0, integrations - 1);
  return Math.min(2.5, Math.max(1, Math.round(factor * 100) / 100));
}

const BUILD_PHASE = /build|integration|pipeline|prototype|beta/i;

export function roundHalf(n: number): number {
  return Math.max(0.5, Math.round(n * 2) / 2);
}

/** Price = hours × rate, rounded to the nearest $50 so quotes read cleanly. */
export function priceFor(hours: number, rateCents: number): number {
  const raw = hours * rateCents;
  return Math.round(raw / 5000) * 5000;
}

export function draftPlanFromTemplate(type: ProjectType, req: Requirements | null): PhaseDraft[] {
  const factor = complexityFactor(req);
  const phases = templateFor(type).map((p) =>
    BUILD_PHASE.test(p.name) ? { ...p, hours: Math.round(p.hours * factor), weeks: roundHalf(p.weeks * Math.sqrt(factor)) } : p,
  );
  // Fold the client's must-haves into the build phase deliverables so the plan reads as theirs.
  const musts = req?.features.filter((f) => f.priority === "must").map((f) => f.title) ?? [];
  const build = phases.find((p) => /build/i.test(p.name)) ?? phases.find((p) => BUILD_PHASE.test(p.name));
  if (build && musts.length) {
    build.deliverables = [...musts.slice(0, 5), ...build.deliverables].slice(0, 7);
  }
  return phases;
}

export interface TimelinePhase {
  id?: string;
  name: string;
  weeks: number;
  status?: string;
}

export interface ScheduledPhase<T extends TimelinePhase> {
  phase: T;
  start: string;
  end: string;
  /** 0-1 offset/width within the whole timeline, for drawing bars. */
  offset: number;
  width: number;
}

/** Lay phases end-to-end from a start date. Each week is 7 calendar days. */
export function scheduleTimeline<T extends TimelinePhase>(phases: T[], startDate: string): {
  phases: ScheduledPhase<T>[];
  end: string;
  totalDays: number;
} {
  const totalDays = Math.max(1, phases.reduce((sum, p) => sum + Math.max(1, Math.round(p.weeks * 7)), 0));
  let cursor = 0;
  const scheduled = phases.map((phase) => {
    const days = Math.max(1, Math.round(phase.weeks * 7));
    const start = addDays(startDate, cursor);
    const end = addDays(startDate, cursor + days - 1);
    const item = { phase, start, end, offset: cursor / totalDays, width: days / totalDays };
    cursor += days;
    return item;
  });
  return { phases: scheduled, end: addDays(startDate, totalDays - 1), totalDays };
}

/** Monday on or after the given date, for a sensible default project start. */
export function nextMonday(fromIso: string): string {
  const d = new Date(fromIso.slice(0, 10) + "T00:00:00Z");
  const day = d.getUTCDay();
  const delta = day === 1 ? 0 : (8 - day) % 7;
  return addDays(fromIso, delta);
}
