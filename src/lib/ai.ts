import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { site, services, portfolio, maintenanceTiers } from "./site";

/**
 * All AI features go through here. Every function has a plain fallback so the
 * platform still works (with less magic) when ANTHROPIC_API_KEY isn't set.
 * Nothing AI writes is sent anywhere automatically: you review and edit it first.
 */

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic();
  return client;
}

const ABOUT = `You work inside Built Once, the freelance tech practice of ${site.owner} (${site.location}).
${site.owner} is a technical implementation consultant (Salesforce Certified Administrator, CAPM, BS Industrial Engineering) who builds
custom web and iOS apps, operations platforms, CRM and Microsoft 365 implementations, live dashboards, AI automation and websites.
Services: ${services.map((s) => s.title).join("; ")}.
Writing style: plain, confident, specific, short sentences, no hype, no em dashes.`;

async function structured<T extends z.ZodType>(
  schema: T,
  system: string,
  prompt: string,
  effort: "low" | "medium" | "high" = "medium",
): Promise<z.infer<T>> {
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system: `${ABOUT}\n\n${system}`,
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal") throw new Error("The AI declined this request.");
  if (response.stop_reason === "max_tokens") throw new Error("The AI response was cut off. Try with shorter notes.");
  if (!response.parsed_output) throw new Error("The AI response could not be read.");
  return response.parsed_output as z.infer<T>;
}

// ---------------------------------------------------------------- leads

const LeadTriage = z.object({
  summary: z.string().describe("Two or three sentences: who they are, what they need, and anything notable."),
  suggestedService: z.string(),
  fit: z.enum(["strong", "possible", "weak"]),
  firstQuestions: z.array(z.string()).describe("Three questions to ask on the discovery call."),
});

export async function triageLead(lead: { name: string; company?: string | null; service?: string | null; budget?: string | null; timeline?: string | null; message: string }) {
  if (!aiEnabled()) return null;
  const r = await structured(
    LeadTriage,
    "Triage a new inbound inquiry for the owner. Be honest about fit.",
    JSON.stringify(lead),
    "low",
  );
  return `${r.summary}\n\nSuggested service: ${r.suggestedService} · Fit: ${r.fit}\n\nAsk on the call:\n${r.firstQuestions.map((q) => `- ${q}`).join("\n")}`;
}

// ---------------------------------------------------------- requirements

const Extracted = z.object({
  summary: z.string().describe("A short paragraph describing the project as the client described it."),
  requirements: z.array(
    z.object({
      title: z.string().describe("Short requirement, phrased as a capability. e.g. 'Clients can pay invoices online'"),
      detail: z.string().describe("One or two sentences with the specifics from the notes."),
      category: z.enum(["functional", "integration", "data", "design", "content", "security", "training", "support"]),
      priority: z.enum(["must", "should", "could"]),
    }),
  ),
  openQuestions: z.array(z.string()).describe("Things that are unclear or undecided and need an answer before pricing."),
});
export type ExtractedRequirements = z.infer<typeof Extracted>;

export async function extractRequirements(input: { projectName: string; clientName: string; existing: string[]; notes: string }): Promise<ExtractedRequirements> {
  if (!aiEnabled()) return fallbackExtract(input.notes);
  return structured(
    Extracted,
    `Turn raw meeting notes, call transcripts or emails into clear, testable requirements for a project.
Only include what the notes support; put guesses in openQuestions instead. Skip requirements already captured.`,
    `Project: ${input.projectName}\nClient: ${input.clientName}\n\nAlready captured:\n${input.existing.map((e) => `- ${e}`).join("\n") || "(none)"}\n\nNotes:\n${input.notes}`,
    "medium",
  );
}

function fallbackExtract(notes: string): ExtractedRequirements {
  const seen = new Set<string>();
  const lines = notes
    .split(/\n|(?<=[.!])\s+/)
    .filter((l) => !/^\s*#/.test(l))
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter((l) => l.length > 12)
    .filter((l) => {
      const k = l.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  const questions = lines.filter((l) => l.endsWith("?"));
  const statements = lines.filter((l) => !l.endsWith("?"));
  const wants = statements.filter((l) => /\b(need|want|should|must|would like|has to|able to|wish|require|looking for)\b/i.test(l));
  const picked = (wants.length ? wants : statements).slice(0, 15);
  return {
    summary: statements.slice(0, 2).join(" "),
    requirements: picked.map((l) => ({
      title: l.length > 90 ? l.slice(0, 87) + "…" : l,
      detail: l.length > 90 ? l : "",
      category: "functional" as const,
      priority: /\b(must|need|has to|require)\b/i.test(l) ? ("must" as const) : ("should" as const),
    })),
    openQuestions: questions.slice(0, 8),
  };
}

// ------------------------------------------------------------------- plan

const Plan = z.object({
  phases: z.array(
    z.object({
      name: z.string(),
      description: z.string().describe("What this phase delivers, in one or two sentences a client understands."),
      durationWeeks: z.number().int().min(1).max(26),
      deliverables: z.array(z.object({ title: z.string(), hours: z.number().int().min(1).max(200) })),
    }),
  ),
  assumptions: z.array(z.string()),
  risks: z.array(z.string()),
});
export type GeneratedPlan = z.infer<typeof Plan>;

export async function generatePlan(input: {
  projectName: string;
  summary: string | null;
  requirements: { title: string; detail: string | null; priority: string; category: string }[];
  hourlyRate: number;
}): Promise<GeneratedPlan> {
  if (!aiEnabled()) return fallbackPlan(input.requirements);
  return structured(
    Plan,
    `Create a phased delivery plan a solo senior consultant can execute. Rules:
- 3 to 6 phases. The first is usually Discovery & design; the last is Launch, training & handoff.
- Each phase must deliver something the client can see, because each phase is paid for separately.
- Estimate hours honestly per deliverable for one experienced builder using AI coding tools. Include testing time.
- durationWeeks assumes roughly 20 to 25 billable hours a week on this project.
- Must-haves come before should/could items. Could items can be a final optional phase.`,
    `Project: ${input.projectName}\nSummary: ${input.summary ?? ""}\nHourly rate: $${input.hourlyRate}\n\nRequirements:\n${input.requirements
      .map((r) => `- [${r.priority}] (${r.category}) ${r.title}${r.detail ? ": " + r.detail : ""}`)
      .join("\n")}`,
    "high",
  );
}

function fallbackPlan(reqs: { title: string; priority: string }[]): GeneratedPlan {
  const must = reqs.filter((r) => r.priority === "must");
  const rest = reqs.filter((r) => r.priority !== "must");
  const build = (list: typeof reqs) => list.slice(0, 12).map((r) => ({ title: r.title, hours: 8 }));
  const phases: GeneratedPlan["phases"] = [
    { name: "Discovery & design", description: "Confirm requirements, map workflows and approve designs before building.", durationWeeks: 2, deliverables: [{ title: "Requirements sign-off", hours: 6 }, { title: "Data model and architecture", hours: 6 }, { title: "Clickable design prototype", hours: 12 }] },
    { name: "Core build", description: "Build the must-have features with weekly demos.", durationWeeks: Math.max(2, Math.ceil(must.length / 3)), deliverables: build(must).length ? build(must) : [{ title: "Core features", hours: 40 }] },
  ];
  if (rest.length) phases.push({ name: "Enhancements", description: "Build the should-have and nice-to-have features.", durationWeeks: Math.max(1, Math.ceil(rest.length / 3)), deliverables: build(rest) });
  phases.push({ name: "Launch, training & handoff", description: "Testing, go-live, documentation and training for your team.", durationWeeks: 1, deliverables: [{ title: "Testing and fixes", hours: 10 }, { title: "Go-live", hours: 4 }, { title: "Training and documentation", hours: 6 }] });
  return { phases, assumptions: ["Client provides timely feedback within two business days.", "Content and logins are provided by the client."], risks: ["Scope changes after design sign-off affect timeline and price."] };
}

// --------------------------------------------------------------- proposal

const Proposal = z.object({
  intro: z.string().describe("Proposal cover letter to the client, 2 to 4 short paragraphs, in first person as the owner."),
  terms: z.string().describe("Short plain-language terms: payment per phase, change requests, ownership, warranty, maintenance."),
});

export async function draftProposal(input: {
  clientName: string;
  projectName: string;
  summary: string | null;
  phases: { name: string; description: string | null; priceCents: number; durationWeeks: number }[];
}) {
  const total = input.phases.reduce((s, p) => s + p.priceCents, 0);
  if (!aiEnabled()) {
    return {
      intro: `Hi ${input.clientName},\n\nThanks for walking me through ${input.projectName}. Below is the plan we discussed, broken into ${input.phases.length} phases so you can see exactly what you get at each step and what it costs.\n\nEach phase has a fixed price and is paid when it starts. If anything changes, we'll agree on it in writing before I build it.\n\n${site.owner}`,
      terms: defaultTerms(),
    };
  }
  return structured(
    Proposal,
    `Write the cover letter and terms for a phased fixed-price proposal. Mention the total of $${(total / 100).toLocaleString()} once.
Maintenance plans offered after launch: ${maintenanceTiers.map((t) => `${t.name} $${t.monthlyCents / 100}/mo`).join(", ")}.`,
    JSON.stringify({ ...input, phases: input.phases.map((p) => ({ ...p, price: p.priceCents / 100 })) }),
    "low",
  );
}

export function defaultTerms() {
  return [
    "Each phase is a fixed price, paid when the phase starts. Work on a phase begins once payment clears.",
    "Changes to scope are welcome. I'll quote them in writing before doing the work.",
    "You own the code, content and accounts created for this project once it's paid for.",
    "Bugs found within 30 days of launch are fixed at no charge.",
    "After launch, an optional monthly maintenance plan covers updates, monitoring and a set number of hours for changes.",
  ].join("\n");
}

// -------------------------------------------------------------- marketing

export const contentKinds = {
  linkedin: "LinkedIn post",
  case_study: "Case study",
  outreach: "Cold outreach email",
  newsletter: "Newsletter / email to past clients",
  service_page: "Service page copy",
} as const;
export type ContentKind = keyof typeof contentKinds;

const Content = z.object({ title: z.string(), body: z.string() });

export async function draftContent(kind: ContentKind, topic: string, audience: string) {
  const work = portfolio.map((p) => `- ${p.title} (${p.category}): ${p.oneLiner} Outcomes: ${p.outcomes.join("; ")}`).join("\n");
  if (!aiEnabled()) {
    return {
      title: `${contentKinds[kind]}: ${topic}`,
      body: `Set ANTHROPIC_API_KEY to have drafts written for you.\n\nOutline:\n1. The problem ${audience || "your audience"} has with ${topic}\n2. A project where I solved it (see Work)\n3. What changed for them\n4. A clear next step: book a call at ${site.url}/start`,
    };
  }
  const guidance: Record<ContentKind, string> = {
    linkedin: "120 to 220 words. Hook in the first line. One concrete story or number. End with a soft call to action. No hashtag spam (max 3).",
    case_study: "Sections: The challenge, What I built, Results, Stack. 350 to 600 words. Use only facts from the portfolio.",
    outreach: "Under 120 words. Personal, specific, one clear ask for a 20-minute call. Include a subject line as the title.",
    newsletter: "200 to 350 words. Useful first, then a short update on new work and maintenance plans. Subject line as the title.",
    service_page: "Headline, subhead, 3 benefit blocks, a short process, and a call to action. 250 to 400 words.",
  };
  return structured(
    Content,
    `Write marketing content to win new clients. Use only true claims from this portfolio:\n${work}\n\nSite: ${site.url}. Booking page: ${site.url}/start.`,
    `Type: ${contentKinds[kind]}\nGuidance: ${guidance[kind]}\nTopic or angle: ${topic}\nAudience: ${audience || "small and mid-size organizations"}`,
    "medium",
  );
}
