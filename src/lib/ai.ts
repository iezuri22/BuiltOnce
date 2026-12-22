import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Env } from "../env";
import { PlanDraftSchema, type PhaseDraft, type PlanDraft } from "./planning";
import { PROJECT_TYPES, RequirementsDraftSchema, RequirementsSchema, requirementsToMarkdown, type ProjectType, type Requirements } from "./requirements";
import type { Settings } from "./settings";

/**
 * Claude-powered drafting. Every function here has a non-AI fallback elsewhere, so the
 * platform works without an API key; with one, drafts get much better.
 */

const MODEL = "claude-opus-5-5";

export class AIError extends Error {}

export function aiConfigured(env: Pick<Env, "ANTHROPIC_API_KEY">): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}

function client(env: Env): Anthropic {
  if (!env.ANTHROPIC_API_KEY) throw new AIError("ANTHROPIC_API_KEY is not set");
  return new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}),
    maxRetries: 2,
  });
}

async function structured<T extends z.ZodType>(
  env: Env,
  schema: T,
  system: string,
  user: string,
): Promise<z.infer<T>> {
  try {
    const response = await client(env).beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
      system,
      messages: [{ role: "user", content: user }],
    });
    if (response.stop_reason === "refusal") throw new AIError("Claude declined this request.");
    if (response.stop_reason === "max_tokens") throw new AIError("Claude's answer was cut off. Try shorter notes.");
    if (!response.parsed_output) throw new AIError("Claude's answer didn't match the expected format.");
    return response.parsed_output as z.infer<T>;
  } catch (err) {
    if (err instanceof AIError) throw err;
    if (err instanceof Anthropic.AuthenticationError) throw new AIError("The Anthropic API key was rejected.");
    if (err instanceof Anthropic.RateLimitError) throw new AIError("Claude is rate limited right now. Try again in a minute.");
    if (err instanceof Anthropic.APIError) throw new AIError(`Claude API error ${err.status ?? ""}: ${err.message}`.trim());
    throw new AIError(err instanceof Error ? err.message : "Claude request failed.");
  }
}

function businessContext(settings: Settings): string {
  return `You work for ${settings.business_name}, a studio led by ${settings.owner_name}, a developer and AI consultant, that helps small businesses of every kind run better: construction companies, restaurants, home services, agencies, shops, salons, gyms, auto shops, clinics, offices and nonprofits. Write about the owner and their business before any service: more customers, getting paid sooner, keeping good staff, lower costs and fewer evenings lost to paperwork. Use what matters in their trade: crews, job progress and change orders for construction; orders, shift cover and food costs for restaurants; shifts, hiring, licenses and billing for agencies. Don't mention home care unless the facts you're given do, and never claim past work for a kind of business unless the facts show it. Every project gets a dedicated team. The work is finding the slow, manual parts of how a business runs (paperwork, follow-ups, reporting, scheduling, billing, training) and replacing them with websites, advertising, web apps, mobile apps, dashboards, automations, e-learning and training platforms and AI integrations. Small jobs are welcome too: a quick fix, a simple site, making a slow website faster or getting a client's own domain and logins back in their name. A process review maps where the time goes and ranks the fixes by hours saved. AI is one tool among several, used where it clearly saves time. Clients pay by project phase and own everything that's built, handed over finished and tested. That ownership is a big part of the value: one custom platform can replace several software subscriptions and their per-seat fees, so costs stop growing with every hire. An optional monthly care plan keeps the team on call for changes and new features; never suggest the software is unsafe or will fail without one.`;
}

export async function extractRequirementsAI(
  env: Env,
  settings: Settings,
  input: { projectName: string; clientName: string; notes: string },
): Promise<Requirements> {
  const system = `${businessContext(settings)}

You turn raw meeting notes, call transcripts and intake answers into a clear requirements brief that ${settings.owner_name} will use to plan and quote the project.

Only include what the notes state or clearly imply. When something important for scoping or pricing is missing or ambiguous, add it to "questions" instead of assuming. Write feature titles the client would recognize, and keep every item short, except each feature's description: put everything the notes say about that feature there. Use the client's own terms for their business.`;
  const user = `Project: ${input.projectName}\nClient: ${input.clientName}\n\n<notes>\n${input.notes}\n</notes>`;
  return RequirementsSchema.parse(await structured(env, RequirementsDraftSchema, system, user));
}

export async function draftPlanAI(
  env: Env,
  settings: Settings,
  input: { projectName: string; type: ProjectType; requirements: Requirements; template: PhaseDraft[] },
): Promise<PlanDraft> {
  const system = `${businessContext(settings)}

You draft phased project plans. Each phase is billed when it starts, so phases should be meaningful milestones a client can see and approve (usually 3-6 phases, each 0.5-6 weeks; a small job is a single phase). Estimate hours honestly for one experienced full-stack developer who uses modern tools; include time for testing, revisions and launch. Deliverables must be concrete things the client receives. The client will read the descriptions, so write them plainly.`;
  const user = `Project: ${input.projectName}
Project type: ${PROJECT_TYPES[input.type]}

Requirements:
${requirementsToMarkdown(input.requirements)}

A typical plan for this type of project looks like this (adapt it to these requirements; don't copy it blindly):
${input.template.map((p) => `- ${p.name} (${p.weeks} wk, ~${p.hours} h): ${p.description}`).join("\n")}`;
  return structured(env, PlanDraftSchema, system, user);
}

export const MarketingDraftSchema = z.object({
  title: z.string().describe("Headline or subject line."),
  body: z.string().describe("The full draft. Markdown headings and bullets are allowed for case studies and articles."),
});
export type MarketingDraft = z.infer<typeof MarketingDraftSchema>;

export const CONTENT_KINDS = {
  case_study: "Case study (for the website)",
  article: "Article (for the website)",
  linkedin: "LinkedIn post",
  instagram: "Instagram caption",
  email: "Email to past clients & contacts",
  referral: "Referral / review request",
  outreach: "Cold outreach email",
} as const;
export type ContentKind = keyof typeof CONTENT_KINDS;

const KIND_GUIDANCE: Record<ContentKind, string> = {
  case_study:
    "A website case study, 350-600 words, with sections: The challenge, What we built, How it works, Results so far. Use only facts provided; where results aren't given, describe what the software now makes possible instead of inventing numbers.",
  article:
    "A practical website article (500-800 words) a small-business owner would find useful, ending with a one-line invitation to get in touch. Use ## headings.",
  linkedin:
    "A LinkedIn post, 120-220 words. Hook in the first line, short paragraphs, one concrete takeaway, a soft call to action. At most 3 hashtags at the end.",
  instagram:
    "An Instagram caption, 60-140 words, friendly, with a clear call to action ('link in bio') and 5-8 relevant hashtags at the end.",
  email:
    "A short email (120-200 words) to past clients and contacts sharing the news and inviting them to reach out about their next project. Title is the subject line.",
  referral:
    "A short, personal email (80-150 words) to a happy client asking for a testimonial or a referral, making it easy to say yes. Title is the subject line.",
  outreach:
    "A short cold email (90-150 words) to a specific prospect. Reference something specific about them, offer one concrete idea that would save their team time (use the Angle in the facts if one is given; you can mention the similar past project as experience, but make clear theirs would be designed around how their team works, not copied), and ask for a 15-minute call. No flattery, no hype, no invented numbers. Title is the subject line.",
};

export async function draftMarketingAI(
  env: Env,
  settings: Settings,
  input: { kind: ContentKind; facts: string; audience?: string },
): Promise<MarketingDraft> {
  const system = `${businessContext(settings)}

You write marketing for ${settings.business_name}. Speak as "we", the ${settings.business_name} team; never describe it as one person working alone. Personal emails and posts come from ${settings.owner_name} and may use "I" for ${settings.owner_name} alone while still saying "we" for the work. Brand voice: ${settings.brand_voice}

Never invent clients, quotes, testimonials, statistics or results. Use only the facts provided; if a detail is missing, write around it. Contact: ${settings.contact_email}. Website: builtonce.org.`;
  const user = `Write: ${CONTENT_KINDS[input.kind]}
Guidance: ${KIND_GUIDANCE[input.kind]}
${input.audience ? `Audience: ${input.audience}\n` : ""}
<facts>
${input.facts}
</facts>`;
  return structured(env, MarketingDraftSchema, system, user);
}
