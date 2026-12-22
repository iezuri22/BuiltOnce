import { z } from "zod";
import { clampText, lines, slugify } from "./util";

export const PROJECT_TYPES = {
  website: "Website",
  advertising: "Advertising / getting found",
  web_app: "Web app / portal",
  mobile_app: "Mobile app",
  dashboard: "Dashboard / reporting",
  automation: "Automation / integration",
  ai_tool: "AI integration / AI tool",
  elearning: "E-learning / training platform",
  process_audit: "Process review / where is the time going?",
  small_job: "Small job / quick fix",
  other: "Something else",
} as const;
export type ProjectType = keyof typeof PROJECT_TYPES;

export function isProjectType(v: unknown): v is ProjectType {
  return typeof v === "string" && Object.hasOwn(PROJECT_TYPES, v);
}

/** A type's name without its second half: "Web app / portal" is "Web app". */
export function shortType(type: ProjectType): string {
  return PROJECT_TYPES[type].replace(/ \/.*$/, "");
}

/** The types in a comma-separated list, in the order Start a project offers them, so the first is the main one. */
export function projectTypes(v: unknown): ProjectType[] {
  return typeof v === "string" ? [...new Set(v.split(",").filter(isProjectType))] : [];
}

/** "Website", "Website and Dashboard", "Website and 2 more". */
export function typeNames(types: readonly ProjectType[]): string {
  const names = types.map(shortType);
  return names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(" and ");
}

export const PRIORITIES = ["must", "should", "could"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** What Claude writes for each feature. */
const featureFields = {
  title: z.string().describe("Short feature name, 2-8 words."),
  detail: z.string().describe("One sentence on what it does. Empty string if nothing more is known."),
  priority: z.enum(PRIORITIES),
};

const briefFields = {
  summary: z.string().describe("One or two plain sentences: what the client wants built and why."),
  goals: z.array(z.string()).describe("Business outcomes the client wants."),
  users: z.array(z.string()).describe("Who will use it (roles), e.g. 'office staff', 'patients'."),
  integrations: z.array(z.string()).describe("Other systems it must connect to (e.g. Stripe, Google Calendar)."),
  constraints: z.array(z.string()).describe("Budget, deadline, compliance, platform or technology constraints."),
  risks: z.array(z.string()).describe("Risks or concerns raised or clearly implied."),
  questions: z.array(z.string()).describe("Open questions to ask the client before quoting."),
  suggested_type: z.enum(Object.keys(PROJECT_TYPES) as [ProjectType, ...ProjectType[]]),
};

const FEATURES = "Features. 'must' = stated as required, 'should' = wanted, 'could' = nice to have / later.";

/** The shape Claude fills in. */
export const RequirementsDraftSchema = z.object({
  ...briefFields,
  features: z
    .array(
      z.object({
        ...featureFields,
        description: z
          .string()
          .describe("Everything the notes say about this feature beyond the one-sentence detail: what each person sees and does, what's shown, rules and exceptions. Short plain sentences, with '- ' bullets for lists. Empty string if the notes say nothing more."),
        done: z.array(z.string()).describe("How the client will know it's finished: short checks the notes state or clearly imply. Empty if there are none."),
      }),
    )
    .describe(FEATURES),
});

/** The shape that's kept. Each feature has a lasting id, so its write-up, files and comments stay with it when it's renamed. */
export const RequirementsSchema = z.object({
  ...briefFields,
  features: z.array(
    z.object({
      ...featureFields,
      id: z.string().default(""),
      description: z.string().default(""),
      done: z.array(z.string()).default([]),
      /** Ids of its attachments, in order. */
      files: z.array(z.string()).default([]),
    }),
  ),
});
export type Requirements = z.infer<typeof RequirementsSchema>;
export type Feature = Requirements["features"][number];

export const newFeature = (title: string, detail: string, priority: Priority): Feature => ({ id: "", title, detail, priority, description: "", done: [], files: [] });

/** Gives every feature an id made from its title. The same titles always get the same ids, so older requirements work too. */
export function withIds(features: Feature[]): Feature[] {
  const taken = new Set(features.map((f) => f.id).filter(Boolean));
  return features.map((f) => {
    if (f.id) return f;
    const base = slugify(f.title).slice(0, 40).replace(/-$/, "") || "requirement";
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return { ...f, id };
  });
}

/**
 * Keeps each feature's id, write-up and files when the list is rewritten. Matched by title. When the list was edited by
 * hand (`edited`) and a single line changed its title, it's the same feature renamed, unless nothing else about the line
 * is the same: then one was taken out and another put in its place.
 */
export function keepDetails(next: Feature[], before: Feature[], edited = false): Feature[] {
  const key = (f: Feature) => f.title.trim().toLowerCase();
  const left = new Set(before);
  const claim = (f: Feature | undefined) => (f && left.delete(f) ? f : undefined);
  const matched = next.map((f) => claim([...left].find((b) => key(b) === key(f))));
  const at = matched.findIndex((m) => !m);
  const words = (f: Feature) => new Set(key(f).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const alike = (a: Feature, b: Feature) => (a.detail === b.detail && a.priority === b.priority) || [...words(a)].some((w) => words(b).has(w));
  const renamed = edited && next.length === before.length && left.size === 1 && left.has(before[at]!) && alike(next[at]!, before[at]!) ? at : -1;
  return withIds(
    next.map((f, i) => {
      const was = matched[i] ?? (i === renamed ? before[i] : undefined);
      return was ? { ...f, id: was.id, description: was.description || f.description, done: was.done.length ? was.done : f.done, files: was.files } : f;
    }),
  );
}

export interface Changes {
  added: Set<string>;
  changed: Set<string>;
  /** Titles of requirements that were taken out. */
  removed: string[];
  /** The summary, goals or who uses it are different. */
  brief: boolean;
}

/** What's different between two copies of the requirements, in ways that matter to someone approving them. */
export function requirementChanges(now: Requirements, before: Requirements): Changes {
  const facts = (r: Requirements) => JSON.stringify([r.summary, r.goals, r.users, r.integrations]);
  const parts = (f: Feature) => JSON.stringify([f.title, f.detail, f.priority, f.description, f.done, f.files]);
  const was = new Map(before.features.map((f) => [f.id, f]));
  const is = new Set(now.features.map((f) => f.id));
  return {
    added: new Set(now.features.filter((f) => !was.has(f.id)).map((f) => f.id)),
    changed: new Set(now.features.filter((f) => was.has(f.id) && parts(was.get(f.id)!) !== parts(f)).map((f) => f.id)),
    removed: before.features.filter((f) => !is.has(f.id)).map((f) => f.title),
    brief: facts(now) !== facts(before),
  };
}

export const countChanges = (c: Changes) => c.added.size + c.changed.size + c.removed.length + (c.brief ? 1 : 0);

export function emptyRequirements(): Requirements {
  return {
    summary: "",
    goals: [],
    users: [],
    features: [],
    integrations: [],
    constraints: [],
    risks: [],
    questions: [],
    suggested_type: "other",
  };
}

export function parseStoredRequirements(json: string | null | undefined): Requirements | null {
  if (!json) return null;
  try {
    const parsed = RequirementsSchema.safeParse(JSON.parse(json));
    return parsed.success ? { ...parsed.data, features: withIds(parsed.data.features) } : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Heuristic extraction: works with no API key, instant and free.      */
/* Claude does a much better job (see ai.ts); this is the fallback.    */
/* ------------------------------------------------------------------ */

const KNOWN_INTEGRATIONS = [
  "Stripe", "PayPal", "Square", "QuickBooks", "Xero", "Shopify", "WordPress", "Wix", "Squarespace", "Webflow",
  "Google Calendar", "Google Sheets", "Google Drive", "Google Analytics", "Gmail", "Outlook", "Microsoft 365",
  "Teams", "SharePoint", "Excel", "Salesforce", "HubSpot", "Mailchimp", "Constant Contact", "Zoom", "Slack",
  "Twilio", "Airtable", "Notion", "Zapier", "Make", "DocuSign", "Calendly", "Acuity", "Power BI", "Tableau",
  "Smartsheet", "Supabase", "Firebase", "Apple Health", "HealthKit", "Instagram", "Facebook", "TikTok",
  "LinkedIn", "YouTube", "OpenAI", "Claude", "ADP", "Gusto", "UKG", "Epic", "Kantime", "WellSky", "HHAeXchange",
];

/** Names that are also everyday words: only when they're written like a name, after a word like "use". */
const COMMON_WORDS = new Set(["Make", "Square", "Notion", "Teams", "Zoom", "Epic", "Excel", "Outlook", "Claude"]);

export function findIntegrations(text: string): string[] {
  return KNOWN_INTEGRATIONS.filter((name) => {
    const word = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (name === "Make") return /\b(?:[Uu]s(?:e|es|ing)|with|in|through|via|and|or|to) Make\b|\bmake\.com\b/.test(text);
    return new RegExp(`\\b${word}\\b`, COMMON_WORDS.has(name) ? "" : "i").test(text);
  });
}

const USER_ROLES = [
  "admin", "admins", "administrator", "staff", "employees", "employee", "client", "clients", "customer",
  "customers", "patient", "patients", "member", "members", "volunteer", "volunteers", "student", "students",
  "parent", "parents", "teacher", "teachers", "manager", "managers", "caregiver", "caregivers", "nurse", "nurses",
  "coordinator", "coordinators", "donor", "donors", "vendor", "vendors", "driver", "drivers", "coach", "coaches",
  "visitor", "visitors", "owner", "owners", "team", "leadership", "executives", "field staff", "case managers",
];

const TYPE_SIGNALS: [ProjectType, RegExp][] = [
  ["mobile_app", /\b(app store|play store|iphone|ios|android|mobile app|phone app|push notification)/i],
  ["dashboard", /\b(dashboard|kpi|metrics|report(s|ing)?|analytics|power bi|tableau|scorecard)\b/i],
  ["process_audit", /\b(process (review|audit|mapping|improvement)|ai (audit|strategy|roadmap|readiness|assessment|consult\w*|opportunit\w*)|(where|how) (can|could|should) (we|i)\b[^.?!]{0,40}\b(ai|save time|be more efficient)\b|where (does |do )?(our|my|the) (time|hours) go(es)?|(more|be) efficient|efficiency|bottlenecks?|wast(e|ing) (so much |a lot of )?time)/i],
  ["elearning", /\b(e-?learning|lms|learning (management|platform|portal)|online (courses?|training|academy|classes)|courses?|training (platform|portal|library|academy|program|modules?|videos?)|staff training|quiz(zes)?|lessons?|certificat(e|es|ion)|ceus?)\b/i],
  ["ai_tool", /\b(ai|chat ?bot|gpt|claude|llm|machine learning|summari[sz]e|assistant)\b/i],
  ["automation", /\b(automat\w*|zapier|workflow|sync|integrat\w*|spreadsheet|manual(ly)? (entry|process))\b/i],
  ["web_app", /\b(portal|log ?in|sign ?in|accounts?|platform|web app|database|booking|scheduling|crm)\b/i],
  ["advertising", /\b(advertis\w*|google ads|facebook ads|instagram ads|social ads|search ads|ads|ad (campaign|spend|budget)s?|ppc|paid search)\b/i],
  ["small_job", /\b((quick|small|minor|little|tiny) (fix(es)?|jobs?|changes?|updates?|tweaks?|edits?|thing)|one[- ]page (site|website)|typos?)\b/i],
  ["website", /\b(website|landing page|seo|home ?page|web ?site|pages|redesign)\b/i],
];

const QUESTION = /\?\s*$/;
const MUST = /\b(must|need(s|ed)?|required|requirement|has to|have to|critical|non-negotiable)\b/i;
const SHOULD = /\b(should|want(s|ed)?|would like|looking for|hoping|able to|ability to|allow|let (them|users|clients|people|staff))\b/i;
const COULD = /\b(nice to have|maybe|eventually|later|phase 2|future|someday|if possible|could|bonus)\b/i;
const GOAL = /\b(goal|so that|in order to|increase|reduce|grow|improve|save time|more (leads|clients|customers|sales|bookings)|less time|faster|streamline|replace)\b/i;
const CONSTRAINT = /(\$\s?\d|\b(budget|deadline|by (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|launch|go[- ]live|weeks?|months?|hipaa|compliance|compliant|ada|accessib\w*|wcag|gdpr|security|must run on|existing (system|site|domain)|domain|hosting)\b)/i;
const RISK = /\b(risk|concern(ed)?|worried|worry|problem|issue|legacy|migrat\w*|unclear|depends on|blocked|tight|burned|failed|slow)\b/i;
const FEATURE_HINT = /\b(feature|page|form|portal|log ?in|upload|download|notification|reminder|email|text|sms|calendar|schedul\w*|book\w*|pay\w*|invoice|report|dashboard|search|filter|profile|account|checkout|cart|chat|message|map|export|import|track\w*|approve|sign|onboard\w*)\b/i;

function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of lines(text)) {
    // Keep "Label: value" lines whole; otherwise split on sentence boundaries.
    for (const part of line.split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)) {
      const s = part.trim();
      if (s.length >= 3) out.push(s);
    }
  }
  return out;
}

function cleanSentence(s: string): string {
  return s
    .replace(/^(we|they|she|he|client|i)\s+(really\s+)?(would like|want|need|needs|wants|must have|should have)\s+(to\s+)?/i, "")
    .replace(/^(it|the (site|app|system|tool))\s+(should|must|needs to|has to)\s+/i, "")
    .replace(/^(must|should|need to|needs to)\s+/i, "")
    .replace(/[.;:]+$/, "")
    .trim();
}

function featureTitle(s: string): string {
  const cleaned = cleanSentence(s).replace(/^(a|an|the)\s+/i, "");
  const words = cleaned.split(/\s+/).slice(0, 8).join(" ");
  const title = words.charAt(0).toUpperCase() + words.slice(1);
  return clampText(title, 60);
}

function uniq(items: string[], max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

export function guessProjectType(text: string): ProjectType {
  let best: ProjectType = "other";
  let bestScore = 0;
  for (const [type, re] of TYPE_SIGNALS) {
    const matches = text.match(new RegExp(re.source, "gi"));
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      best = type;
      bestScore = score;
    }
  }
  return best;
}

/** `must` holds things the client ticked on the form: they go in as they are, ahead of anything read from the text. */
export function extractRequirementsHeuristic(text: string, must: string[] = []): Requirements {
  const sentences = splitSentences(text);
  const req = emptyRequirements();
  const goals: string[] = [];
  const constraints: string[] = [];
  const risks: string[] = [];
  const questions: string[] = [];
  const features: Feature[] = must.map((title) => newFeature(clampText(title, 60), "", "must"));

  for (const s of sentences) {
    const labelled = /^([A-Za-z ]{2,30}):\s*(.+)$/.exec(s);
    const label = labelled?.[1].toLowerCase() ?? "";
    const value = labelled?.[2] ?? s;

    if (QUESTION.test(s) || /^(q|question|open question|tbd|todo)\b/i.test(label)) {
      questions.push(value.replace(/^(q|question)\s*[:-]\s*/i, ""));
      continue;
    }
    if (/budget|timeline|deadline|launch|constraint/.test(label) || (CONSTRAINT.test(s) && !FEATURE_HINT.test(s))) {
      constraints.push(labelled ? `${labelled[1].trim()}: ${value}` : value);
      if (!RISK.test(s)) continue;
    }
    if (/risk|concern/.test(label) || RISK.test(s)) {
      risks.push(value);
      if (!MUST.test(s) && !FEATURE_HINT.test(s)) continue;
    }
    if (/goal|objective|outcome|why/.test(label) || (GOAL.test(s) && !MUST.test(s))) {
      goals.push(cleanSentence(value));
      continue;
    }
    if (MUST.test(s) || SHOULD.test(s) || COULD.test(s) || FEATURE_HINT.test(s) || /feature|requirement|scope/.test(label)) {
      const priority: Priority = COULD.test(s) ? "could" : MUST.test(s) ? "must" : "should";
      features.push(newFeature(featureTitle(value), clampText(value, 240), priority));
    }
  }

  req.integrations = findIntegrations(text);
  req.users = uniq(
    USER_ROLES.filter((role) => new RegExp(`\\b${role}\\b`, "i").test(text)).map((r) => r.replace(/s$/, "") + "s"),
    8,
  ).map((r) => r.replace(/ss$/, "s").replace(/staffs$/, "staff").replace(/leaderships$/, "leadership").replace(/teams$/, "team"));

  req.goals = uniq(goals, 8);
  req.constraints = uniq(constraints, 10);
  req.risks = uniq(risks, 8);
  req.questions = uniq(questions, 12);
  const seenTitles = new Set<string>();
  req.features = features
    .filter((f) => {
      const k = f.title.toLowerCase();
      if (seenTitles.has(k)) return false;
      seenTitles.add(k);
      return true;
    })
    .slice(0, 25);
  req.suggested_type = guessProjectType([...must, text].join("\n"));

  const firstMeaningful = sentences.find((s) => s.length > 30 && !QUESTION.test(s)) ?? sentences[0] ?? "";
  req.summary = clampText(firstMeaningful.replace(/^([A-Za-z ]{2,30}):\s*/, ""), 280);

  if (req.features.length === 0 && req.questions.length === 0) {
    req.questions.push("What are the three things this must do on day one?");
  }
  if (!req.constraints.some((c) => /budget|\$/i.test(c))) req.questions.push("What budget range are you working with?");
  if (!req.constraints.some((c) => /deadline|launch|by |week|month|go[- ]live/i.test(c)))
    req.questions.push("Is there a date this needs to be live by?");
  req.questions = uniq(req.questions, 12);
  return req;
}

/* ------------------------------------------------------------------ */
/* Plain-text form <-> structured requirements (for editing in admin). */
/* ------------------------------------------------------------------ */

export function featuresToText(features: Feature[]): string {
  return features
    .map((f) => `${f.priority}: ${f.title}${f.detail && f.detail !== f.title ? " — " + f.detail : ""}`)
    .join("\n");
}

export function featuresFromText(text: string): Feature[] {
  return lines(text).map((line) => {
    const m = /^(must|should|could)\s*[:-]\s*(.*)$/i.exec(line);
    const priority = (m ? m[1].toLowerCase() : "should") as Priority;
    const rest = m ? m[2] : line;
    const [title, ...detail] = rest.split(/\s+[—–-]{1,2}\s+/);
    return newFeature(clampText(title.trim(), 80), detail.join(" — ").trim(), priority);
  });
}

export function requirementsToMarkdown(req: Requirements): string {
  const section = (title: string, items: string[]) =>
    items.length ? `## ${title}\n${items.map((i) => `- ${i}`).join("\n")}\n` : "";
  const byPriority = (p: Priority) => req.features.filter((f) => f.priority === p).map((f) =>
      [
        f.title + (f.detail ? ` — ${f.detail}` : ""),
        f.description && clampText(f.description, 3000).replace(/^/gm, "  "),
        f.done.length > 0 && `  Finished when: ${f.done.join("; ")}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  return [
    req.summary,
    section("Goals", req.goals),
    section("Users", req.users),
    section("Must have", byPriority("must")),
    section("Should have", byPriority("should")),
    section("Nice to have", byPriority("could")),
    section("Integrations", req.integrations),
    section("Constraints", req.constraints),
    section("Risks", req.risks),
    section("Open questions", req.questions),
  ]
    .filter(Boolean)
    .join("\n");
}
