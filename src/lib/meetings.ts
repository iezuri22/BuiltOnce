import { z } from "zod";
import { type Change, ChangeSchema, type ProjectState, SLIP, ShiftSchema, type Standing, StandingSchema, alike, cameUp, changesQuick, checkChanges, words } from "./compare";
import {
  type Feature,
  PRIORITIES,
  type Priority,
  type Requirements,
  emptyRequirements,
  extractRequirementsHeuristic,
  findIntegrations,
  guessProjectType,
  newFeature,
  withIds,
} from "./requirements";
import { NEXT_STEPS, type Transcript, type Turn, findDate, findQuote, isDay } from "./transcript";
import { addDays, clampText, sayDates, shortDate } from "./util";

/** What a meeting adds to a project and changes on it: found in its transcript, checked by the team, then added. */

export const OWNERS = { client: "Client", team: "Our team" } as const;
export type Owner = keyof typeof OWNERS;
export const isOwner = (v: unknown): v is Owner => typeof v === "string" && Object.hasOwn(OWNERS, v);

const list = z.array(z.string()).default([]);
/** An earlier meeting it also came up in, and whether it was left out then. */
const before = z.object({ note: z.string(), on: z.string(), left: z.boolean() }).nullable().default(null);

/** As it's kept with the meeting until it's added, and afterwards as a record. */
export const FoundSchema = z.object({
  source: z.enum(["ai", "quick"]),
  /** Why Claude didn't read it, when it should have. */
  problem: z.string().default(""),
  recap: z.string().default(""),
  /** What the client was told afterwards, once it's added. */
  followup: z.string().default(""),
  /** The note it was posted to their portal as. */
  posted: z.string().default(""),
  /** How it compares with where the project stood. Only the team sees it. */
  comparison: z.string().default(""),
  standing: StandingSchema.nullable().default(null),
  /** What it finishes, moves, answers or closes. */
  changes: z.array(ChangeSchema).default([]),
  /** What was said differently before. */
  shifts: z.array(ShiftSchema).default([]),
  /** What the project is, for a project that has no summary yet. */
  summary: z.string().default(""),
  features: z
    .array(
      z.object({
        /** The requirement it adds to, or empty for a new one. */
        match: z.string().default(""),
        /** Whether it was new to the project, kept once it's been added: by then every one has a requirement. */
        isNew: z.boolean().optional(),
        title: z.string(),
        detail: z.string().default(""),
        priority: z.enum(PRIORITIES),
        description: z.string().default(""),
        done: list,
        quote: z.string().default(""),
        before,
      }),
    )
    .default([]),
  steps: z
    .array(z.object({ owner: z.enum(["client", "team"]), title: z.string(), detail: z.string().default(""), due_on: z.string().nullable().default(null), quote: z.string().default(""), before }))
    .default([]),
  questions: list,
  goals: list,
  users: list,
  integrations: list,
  constraints: list,
  risks: list,
  /** Requirements and next steps that weren't ticked, so a later meeting can say so. */
  left: list,
});
export type Found = z.infer<typeof FoundSchema>;
export type FoundFeature = Found["features"][number];
export type FoundStep = Found["steps"][number];

export function parseFound(json: string | null | undefined): Found | null {
  if (!json) return null;
  try {
    const parsed = FoundSchema.safeParse(JSON.parse(json));
    return parsed.success ? inWords(parsed.data) : null;
  } catch {
    return null;
  }
}

/** What's read by people has its dates in words. Titles, ids and quotes stay as they are, because they're matched. */
function inWords(f: Found): Found {
  const all = (list: string[]) => list.map(sayDates);
  return {
    ...f,
    recap: sayDates(f.recap),
    comparison: sayDates(f.comparison),
    summary: sayDates(f.summary),
    changes: f.changes.map((x) => ({ ...x, note: sayDates(x.note) })),
    shifts: f.shifts.map((x) => ({ ...x, before: sayDates(x.before), now: sayDates(x.now) })),
    features: f.features.map((x) => ({ ...x, detail: sayDates(x.detail), description: sayDates(x.description), done: all(x.done) })),
    steps: f.steps.map((x) => ({ ...x, detail: sayDates(x.detail) })),
    questions: all(f.questions),
    goals: all(f.goals),
    constraints: all(f.constraints),
    risks: all(f.risks),
  };
}

export interface MeetingContext {
  transcript: Transcript;
  /** The day it was held. */
  met: string;
  /** Names of people on our side. */
  ours: string[];
  now: Requirements | null;
  /** Where the project stands, and what was said before. */
  state: ProjectState;
}

/** Leaves out what can't be right, what's already on the project, and quotes nobody said. */
export function checkFound(found: Found, { transcript, now, state }: MeetingContext): Found {
  const features = now?.features ?? [];
  const todos = state.items.filter((i) => (i.kind === "task" || i.kind === "ours") && i.status !== "done");
  // Something that's already on a list isn't a new step, but it can be a new date for it.
  const known = (s: FoundStep) => todos.find((t) => t.kind === (s.owner === "team" ? "ours" : "task") && alike(t.title, s.title));
  const moved = found.steps.flatMap((s) => {
    const t = known(s);
    return t && s.due_on ? [ChangeSchema.parse({ kind: t.kind, id: t.id, title: t.title, to: "moved", due_on: s.due_on, quote: s.quote })] : [];
  });
  const quote = (q: string) => (findQuote(transcript.turns, q) >= 0 ? clampText(q, 400) : "");
  const fresh = (items: string[], had: string[] = [], max = 20) => {
    const seen = new Set(had.map(words));
    return items.map((i) => i.trim()).filter((i) => i && !seen.has(words(i)) && Boolean(seen.add(words(i)))).slice(0, max);
  };
  const matched = new Set<string>();
  const before = (title: string) => cameUp(title, state.earlier);
  const changes = checkChanges([...found.changes, ...moved], state.items, transcript);
  const settled = (kind: string) => changes.filter((c) => c.kind === kind).map((c) => c.note || c.title);
  return {
    ...found,
    standing: state.standing,
    changes,
    shifts: found.shifts
      .filter((s) => s.before.trim() && s.now.trim() && words(s.before) !== words(s.now))
      .map((s) => ({ on: isDay(s.on) ? s.on : "", before: clampText(s.before, 300), now: clampText(s.now, 300), quote: quote(s.quote) }))
      .slice(0, 12),
    features: found.features
      .filter((f) => f.title.trim() || f.match)
      .map((f) => {
        const was = features.find((x) => x.id === f.match) ?? features.find((x) => words(x.title) === words(f.title));
        // What the write-up already says isn't news.
        const news = (t: string) => (was && words(t) && words(`${was.detail} ${was.description}`).includes(words(t)) ? "" : t);
        return { ...f, match: was?.id ?? "", title: was?.title ?? clampText(f.title, 80), detail: clampText(news(f.detail), 400), description: clampText(news(f.description), 8000), done: fresh(f.done, was?.done), quote: quote(f.quote), before: was ? null : before(f.title) };
      })
      // One entry for each requirement, and nothing for one that hasn't changed.
      .filter((f) => !f.match || (!matched.has(f.match) && Boolean(matched.add(f.match)) && Boolean(f.detail || f.description || f.done.length)))
      .slice(0, 40),
    steps: found.steps
      .filter((s, i, all) => s.title.trim() && !known(s) && all.findIndex((x) => words(x.title) === words(s.title)) === i)
      .map((s) => ({ ...s, title: clampText(s.title, 150), detail: clampText(s.detail, 2000), due_on: isDay(s.due_on) ? s.due_on : null, quote: quote(s.quote), before: before(s.title) }))
      .sort((a, b) => Number(a.owner === "team") - Number(b.owner === "team"))
      .slice(0, 40),
    questions: fresh(found.questions, now?.questions),
    goals: fresh(found.goals, now?.goals),
    users: fresh(found.users, now?.users),
    integrations: fresh(found.integrations, now?.integrations),
    constraints: fresh(found.constraints, [...(now?.constraints ?? []), ...settled("limit")]),
    // A new date that was just agreed is an update, so it isn't a worry as well.
    risks: fresh(found.risks, now?.risks).filter((r) => !changes.some((c) => c.quote && alike(c.quote, r))),
  };
}

export const foundNothing = (f: Found) => !f.features.length && !f.steps.length && !f.questions.length && !f.changes.length;

/* ------------------------------------------------------------------ */
/* Adding it to the requirements                                        */
/* ------------------------------------------------------------------ */

export type Picked = Pick<Found, "features" | "questions" | "goals" | "users" | "integrations" | "constraints" | "risks" | "summary">;

/** The requirements with what was picked added. Nothing that's already there is taken out or rewritten. */
export function addToRequirements(now: Requirements | null, picked: Picked, transcript = ""): { req: Requirements; added: number; changed: number } {
  const was = now ?? { ...emptyRequirements(), suggested_type: guessProjectType(transcript) };
  const more = (had: string[], items: string[]) => [...had, ...items.filter((i, n) => i.trim() && ![...had, ...items.slice(0, n)].some((h) => words(h) === words(i)))];
  const features: Feature[] = was.features.map((f) => ({ ...f }));
  let [added, changed] = [0, 0];
  for (const f of picked.features) {
    const old = features.find((x) => (f.match ? x.id === f.match : words(x.title) === words(f.title)));
    if (!old) {
      if (!f.title.trim()) continue;
      features.push({ ...newFeature(f.title.trim(), f.detail.trim(), f.priority), description: f.description.trim(), done: f.done });
      added++;
      continue;
    }
    const before = JSON.stringify(old);
    old.priority = f.priority;
    const news = [f.detail, f.description].map((s) => s.trim()).filter((s) => s && s !== old.detail && !old.description.includes(s));
    if (!old.detail && f.detail) old.detail = news.shift() ?? "";
    old.description = [old.description, ...news].filter(Boolean).join("\n\n");
    old.done = more(old.done, f.done);
    if (JSON.stringify(old) !== before) changed++;
  }
  return {
    added,
    changed,
    req: {
      ...was,
      summary: was.summary || picked.summary.trim(),
      features: withIds(features),
      questions: more(was.questions, picked.questions),
      goals: more(was.goals, picked.goals),
      users: more(was.users, picked.users),
      integrations: more(was.integrations, picked.integrations),
      constraints: more(was.constraints, picked.constraints),
      risks: more(was.risks, picked.risks),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Reading it without Claude: instant and free, but only by keywords.   */
/* ------------------------------------------------------------------ */

const FILLER =
  /^(?:(?:um+|uh+|er+|ah|hmm+|so|and|but|well|okay|ok|yeah|yep|also|plus|then|because|'cause)\b[\s,.…–—-]*|(?:no|yes|right|sure|great|perfect|cool|alright|all right|you know|i mean|i think|i guess|honestly|basically|actually|like|exactly|absolutely|definitely|of course|sounds good|got it|thanks|thank you)\b\s*[,.!…–—-]+\s*)+/i;

const ACTION =
  "(?:send|share|email|text|forward|get|give|check|ask|confirm|find|look into|follow up|schedule|set up|book|draft|write|put together|pull|invite|upload|export|call|talk to|speak to|review|finali[sz]e|prepare|introduce|grant|dig up|dig out|bring|sign|pay|order|pick|choose|decide|figure out|mock up|price|scope|circle back|make a list|collect|gather|update|fill out|fill in|print|scan|take photos|test|show)";
const SOFT = "(?:(?:also|just|definitely|probably|then|please|maybe|go ahead and|try and|try to|have to|need to|make sure to|guys|all)\\s+)*";

/** Someone saying they'll do it. */
const PROMISE = [
  new RegExp(`\\b(?:i|we)(?:'ll| will|'m going to|'re going to| am going to| are going to|'m gonna|'re gonna)\\s+${SOFT}(${ACTION}\\b.+)`, "i"),
  new RegExp("\\b(?:i|we) can\\s+(?:also |just )?((?:send|share|email|forward|upload|get you)\\b.+)", "i"),
  new RegExp("\\blet me\\s+(?:just\\s+)?((?:send|check|find out|ask|confirm|dig|pull together|put together)\\b.+)", "i"),
];
/** Someone asking the other side to do it. */
const ASK = [
  new RegExp(`\\b(?:can|could|would|will) you\\s+${SOFT}(${ACTION}\\b.+)`, "i"),
  new RegExp(`\\b(?:please|(?:i|we)(?:'ll| will|'d)? need you to|if you (?:can|could)(?: just| also)?)\\s+${SOFT}(${ACTION}\\b.+)`, "i"),
  new RegExp("\\byou(?:'ll| will| can)\\s+(?:also |just )?((?:send|share|email|forward|upload|invite) .+)", "i"),
];
const NEED_FROM = /\b(?:i|we)(?:'ll| will|'d)?(?: also| just| still)* need\s+(.{3,90}?)\s+from you\b/i;
const SOMEONE = new RegExp(`^(\\p{Lu}[\\p{L}'-]+)(?:'ll| will| is going to| needs to| can| to)\\s+${SOFT}(${ACTION}\\b.+)`, "iu");
/** Two promises in one breath. */
const AND_THEN = /(?:[,;]\s*|\s+)(?:and|but|then|and then)\s+(?=(?:i|we|you)(?:'ll|'m going| will| can| need)\b|(?:can|could|would) you\b)/i;
const NOBODY = /^(?:it|that|this|he|she|they|there|we|you|i|everyone|someone|somebody|nobody|what|who|which|people|then|the|a|need|able|want|try|like|used|trying)$/i;
const NOT_A_STEP =
  /^(?:share (?:my|your|the) screen|show (?:you|us|me) (?!how to\b)|(?:get|circle) (?:back to (?:that|it|this)|started|going|into|there|to (?:that|it|this|you))\b|check (?:it|that) out|call it|ask (?:you )?(?:a |one |another |some )?(?:quick )?questions?|give (?:you|us) (?:an?|the|some) (?:example|overview|background|context|idea|sense|minute|second)|find (?:it|that)\b|pull (?:it|that|this)? ?up|get (?:a|an) (?:notification|text|email|alert|sense)|write (?:that|it|this) down|(?:text|email|call) (?:it|that)\b)/i;

const WISH =
  /\b(?:needs?|must|ha(?:s|ve) to|should|wants?|(?:would|'d) (?:(?:still|also|really|just) )*(?:like|love|be (?:great|nice|good|helpful|amazing))|nice to have|wish|ideally|be able to|ability to|looking for)\b/i;
const NOT_A_WISH =
  /\b(?:need|want|have|has|should|like) to (?:go(?! in| to| through)|run|jump|hop|leave|talk|discuss|think|say|check|ask|figure|find out|know|look|decide|mention|be honest|tell|apologi[sz]e|remember|start by|meet)\b|\b(?:this|our|next|another|quick) (?:call|meeting|chat)\b|\b(?:my|your) screen\b|\brecording\b|\bmuted?\b|\bdo you (?:need|want)\b|\bwhat (?:we|you) need\b|\bdon'?t (?:really )?(?:need|want|have)\b|\bneed you\b|\bfrom you\b|\b(?:can|could) you hear\b/i;
const SAID_BY_US = /\bso you(?:'d| would)? (?:need|want|like)\b|\bthe (?:app|site|system|portal|website|tool|dashboard) (?:needs|should|must|has to)\b/i;
const COULD = /\b(?:nice to have|maybe|eventually|later|phase (?:2|two)|someday|if possible|down the road|not urgent|would be (?:nice|cool)|'d be (?:nice|cool))\b/i;
const MUST = /\b(?:must|needs?|ha(?:s|ve) to|critical|can't (?:launch|go live|work) without|non-negotiable)\b/i;
const OPEN =
  /\b(?:not sure|don't know yet|need to (?:find out|figure out|decide)|still (?:deciding|open|figuring)|up in the air|tbd|to be decided|have to (?:figure out|decide)|open question|haven't decided)\b/i;
const LIMIT = /\$\s?\d|\b\d+(?:k| thousand| grand)\b|\bbudget\b|\bdeadline\b|\bgo(?:es|ing)? live\b|\blive by\b|\blaunch(?:ed|ing)? (?:by|before|in)\b|\bhipaa\b/i;
const AIM = /\b(?:the goal is|our goal|we're trying to|what we really want|biggest (?:problem|issue|pain|headache)|the whole point)\b/i;
const WORRY = /\b(?:worried|concern(?:ed)?|nervous|afraid|risk(?:y)?)\b/i;

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
const DANGLING = /\s+(?:and|or|the|a|an|of|to|for|with|on|in|at|by|from|their|our|your|its|is|are|that|which|like|so|if|as|more than|than)$/i;
const trimEnd = (s: string) => {
  let t = s.replace(/[\s,;:.!?–—-]+$/, "");
  while (DANGLING.test(t)) t = t.replace(DANGLING, "");
  return t;
};

/** A to-do as an instruction to whoever has it. The client's are written from us to them. */
function stepTitle(said: string, by: Owner, owner: Owner, when: string | undefined): string {
  let t = when ? said.replace(when, " ") : said;
  t = t.split(/\s*(?:[,;]\s*(?:and|but|so|because|which|if|then|right|okay|yeah|just|i|we|you)\b|\bso (?:that|you|we|they|i)\b|\bbecause\b|\bif that\b|\bonce (?:we|you|i|they)\b|\bwhen (?:we|you|i|they)\b|[.?!](?:\s|$))/i)[0]!;
  t = t.replace(/\s+/g, " ").replace(/\s+(?:for you|right now|after this(?: call)?|as well|too|please|then|again|as soon as (?:i|we|you) can|if you can)\s*$/i, "");
  if (owner === "team") {
    t = t.replace(/^(send|give|get|show|email|text|forward|share)( over)? (?:you|us|me|them)(?: guys)?(?= \S)/i, "$1$2");
    t = by === "team" ? t.replace(/\byour\b/gi, "their").replace(/\byou\b/gi, "them") : t.replace(/\b(?:our|my)\b/gi, "their");
  } else if (by === "client") t = t.replace(/\byour\b/gi, "\u0001").replace(/\b(?:our|my)\b/gi, "your").replace(/\u0001/g, "our").replace(/\byou\b/gi, "us");
  else t = t.replace(/\bme\b/gi, "us").replace(/\bmy\b/gi, "our");
  return clampText(upper(trimEnd(t.trim())), 120);
}

const vague = (title: string) => count(title) < 2 || (count(title) <= 4 && /\b(?:it|that|this|him|her|them|those|these|one|stuff|something)$/i.test(title));

/** A short name for what someone asked for, out of the sentence they asked in. */
function featureName(said: string): string {
  let t = said
    .replace(/[.!?]+$/, "")
    .replace(/^.*?\b(?:it|that)?(?:'d| would) be (?:really |super |so |very )?(?:great|nice|good|helpful|amazing|cool) (?:if|to|for)\s+(?:(?:they|we|you|it|i) (?:could|can|would)\s+)?/i, "")
    .replace(/^(?:what )?(?:we|i|they|you|it)(?:'d| would)?(?: (?:also|really|just|still|definitely|probably|kind of|absolutely))* (?:needs?|wants?|like|love|must|have to|has to|should)(?: (?:to|be able to|have|get))*\s+/i, "")
    .replace(/\b(?:needs?|must|have to|has to|should|wants?)(?: to)?(?: be able to)?\s+/i, "")
    .replace(/^(?:a|an|the|some|like|to)\s+/i, "")
    .replace(/\bto be able to\s+/i, "")
    .replace(/^(\p{L}+(?: \p{L}+)?) to (?=(?:see|get|have|know|open|check|find|send|use|add|order|pay|book|sign|show|save)\b)/iu, "$1 ");
  const clause = t.split(/\s*(?:[,;]|\bso (?:that|we|they|the|you|i|it)\b|\bbecause\b|\binstead of\b|\bbut\b)/i)[0]!;
  if (clause.length > 7) t = clause;
  return clampText(upper(trimEnd(t.split(/\s+/).slice(0, 9).join(" "))), 70);
}

export function readMeetingQuick(ctx: MeetingContext): Found {
  const { transcript, met, ours, now } = ctx;
  const mine = ours.map((n) => n.toLowerCase()).filter((n) => n.length > 1);
  const isOurs = (name: string) => /^(?:me|you)$/i.test(name) || mine.some((n) => name.toLowerCase() === n || name.toLowerCase().split(/\s+/)[0] === n.split(/\s+/)[0]);
  const other = (o: Owner): Owner => (o === "client" ? "team" : "client");
  const spoken = transcript.speakers.length > 0;
  const found = FoundSchema.parse({ source: "quick" });

  /** `part` is the piece of the sentence it was said in, so a date in another piece isn't taken for its own. */
  const step = (said: string, part: string, quote: string, by: Owner, owner: Owner, who = "") => {
    if (NOT_A_STEP.test(said)) return false;
    const date = findDate(part, met);
    const title = stepTitle(said, by, owner, date?.said);
    if (vague(title)) return false;
    const same = found.steps.find((s) => s.owner === owner && alike(s.title, title));
    // Asked for by Friday, promised for tomorrow: the promise counts.
    if (same) same.due_on = date?.on ?? same.due_on;
    else found.steps.push({ owner, title, detail: who ? `For ${who}.` : "", due_on: date?.on ?? null, quote, before: null });
    return true;
  };

  /** One sentence. True if it was something to keep. */
  const read = (sentence: string, turn: Turn): boolean => {
    const s = sentence.replace(/’/g, "'").replace(/,? \b(?:um+|uh+)\b,?/gi, "").replace(/, (?:you know|i mean|like),/gi, ",").replace(FILLER, "");
    // Notes are ours, so "I'll" in them is one of us.
    const by: Owner = turn.speaker ? (isOurs(turn.speaker) ? "team" : "client") : "team";
    const steps = s.split(AND_THEN).map((part) => {
      const from = NEED_FROM.exec(part);
      if (from && step(`${/^(?:the |an? |your )?(?:access|login|admin)/i.test(from[1]!) ? "give" : "send"} us ${from[1]!}`, part, sentence, "team", other(by))) return true;
      const asked = ASK.map((p) => p.exec(part)).find(Boolean);
      if (asked) return step(asked[1]!, part, sentence, by, other(by));
      const promised = PROMISE.map((p) => p.exec(part)).find(Boolean);
      if (promised) return step(promised[1]!, part, sentence, by, by);
      const someone = SOMEONE.exec(part);
      if (!someone || NOBODY.test(someone[1]!)) return false;
      const owner: Owner = isOurs(someone[1]!) ? "team" : "client";
      return step(someone[2]!, part, sentence, by, owner, owner === "client" ? someone[1] : "");
    });
    if (steps.some(Boolean)) return true;
    if (!spoken) return false;
    if (OPEN.test(s)) return Boolean(found.questions.push(clampText(upper(s), 240)));
    if (by === "client" && LIMIT.test(s) && !/\?\s*$/.test(s)) return Boolean(found.constraints.push(clampText(upper(s), 240)));
    if (by === "client" && AIM.test(s)) return Boolean(found.goals.push(clampText(upper(s), 240)));
    if (by === "client" && WORRY.test(s)) return Boolean(found.risks.push(clampText(upper(s), 240)));
    if (SLIP.test(s) && !/\?\s*$/.test(s)) return Boolean(found.risks.push(clampText(upper(s), 240)));
    const n = count(s);
    if (n < 5 || n > 60 || /\?\s*$/.test(s) || !WISH.test(s) || NOT_A_WISH.test(s) || (by === "team" && !SAID_BY_US.test(s))) return false;
    const title = featureName(s);
    if (title.length < 6 || found.features.some((f) => alike(f.title, title))) return false;
    // More about something that's already asked for belongs with it.
    const was = now?.features.find((f) => alike(f.title, title));
    found.features.push({ match: was?.id ?? "", title, detail: clampText(upper(s), 300), priority: was ? was.priority : COULD.test(s) ? "could" : MUST.test(s) ? "must" : ("should" as Priority), description: "", done: [], quote: sentence, before: null });
    return true;
  };

  const rest: string[] = [];
  let listing = false;
  for (const turn of transcript.turns) {
    if (!turn.speaker) {
      if (NEXT_STEPS.test(turn.text)) {
        listing = true;
        continue;
      }
      const bullet = /^(?:[-*•–☐□]|\d+[.)]|\[[ xX]?\])\s*/.exec(turn.text);
      if (listing && (bullet || SOMEONE.test(turn.text) || /^\p{Lu}[\p{L}' -]{1,30}[:–—]\s/u.test(turn.text))) {
        const line = turn.text.replace(/^(?:(?:[-*•–☐□]|\d+[.)]|\[[ xX]?\])\s*)+/, "").replace(/\*\*/g, "");
        const named = SOMEONE.exec(line) ?? /^(\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+)?)\s*[:–—]\s*(.+)$/u.exec(line);
        const who = named && !NOBODY.test(named[1]!) ? named[1]! : "";
        const owner: Owner = who && !isOurs(who) && !/^(?:us|team|we)$/i.test(who) ? "client" : "team";
        // "Client: send the logo" is for whoever is there.
        step(who ? named![2]! : line, turn.text, turn.text, "team", owner, owner === "client" && !/^(?:client|customer|them)$/i.test(who) ? who.split(" ")[0] : "");
        continue;
      }
      listing = false;
    }
    let kept = false;
    for (const sentence of turn.text.split(/(?<=[.!?])\s+/)) kept = read(sentence.trim(), turn) || kept;
    if (!kept) rest.push(turn.text);
  }

  found.integrations = findIntegrations(transcript.text).filter((n) => !spoken || !["Zoom", "Teams"].includes(n));
  if (!spoken) {
    // Notes: what's left is read the way the brief always has been.
    const r = extractRequirementsHeuristic(rest.join("\n"));
    const said = (items: string[]) => items.filter((q) => words(rest.join(" ")).includes(words(q)));
    found.features = r.features.map((f) => ({ match: "", title: f.title, detail: f.detail, priority: f.priority, description: "", done: [], quote: "", before: null }));
    Object.assign(found, { questions: said(r.questions), goals: r.goals, constraints: r.constraints, risks: r.risks, users: now?.users.length ? [] : r.users, summary: count(r.summary) > 6 ? r.summary : "" });
  }
  found.features = found.features.slice(0, 20);
  found.changes = changesQuick(transcript, met, ctx.state.items, (t) => !t.speaker || isOurs(t.speaker));
  return checkFound(found, ctx);
}

/* ---------------- Where the project is once the meeting is taken in ---------------- */

export interface After {
  /** Each phase with its new end, and the old one when it moved. */
  phases: { name: string; state: "done" | "now" | "next"; end: string; was: string | null }[];
  finish: string | null;
  /** Days the finish moved: more is later. */
  moved: number;
  /** Days the phase that's under way is past its end. */
  late: number;
  /** With the update that finished it, when that was this meeting. */
  done: { title: string; how: string; side?: Owner; by?: Change }[];
  /** With the update that moved it, or the next step it came from. */
  open: { title: string; side: Owner; due_on: string | null; was: string | null; isNew: boolean; by?: Change; step?: FoundStep }[];
  questions: number;
  risks: { title: string; isNew: boolean }[];
}

const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const HOW: Partial<Record<Change["kind"], string>> = { requirement: "Requirement", question: "Question answered", risk: "No longer a risk" };

/** Everything in the place it belongs once this meeting counts: what it finished under done, what it closed off the risks. Before it's added, only what's ticked to begin with. */
export function afterMeeting(s: Standing, found: Found, added: boolean): After {
  const changes = found.changes.filter((x) => added || x.sure);
  const of = (kind: Change["kind"], title: string) => changes.find((x) => x.kind === kind && x.title === title);
  const steps = found.steps.filter((x) => added || !x.before?.left);

  // A new end for one phase moves every phase after it.
  let shift = 0;
  const phases = (s.schedule?.phases ?? []).map((x) => {
    const change = of("phase", x.name);
    const status = change && change.to !== "moved" ? change.to : x.status;
    let end = addDays(x.end, status === "done" ? 0 : shift);
    if (change?.to === "moved" && change.due_on) {
      shift += daysApart(end, change.due_on);
      end = change.due_on;
    }
    return { name: x.name, state: status === "done" ? ("done" as const) : status === "in_progress" ? ("now" as const) : ("next" as const), end, was: end === x.end ? null : x.end };
  });
  const finish = phases.at(-1)?.end ?? null;
  const current = phases.find((x) => x.state !== "done");

  const finished = changes.filter((x) => (x.kind === "task" || x.kind === "ours" || x.kind === "requirement" ? x.to === "done" : x.to === "answered" || x.to === "closed"));
  const done: After["done"] = finished.map((x) => ({ title: x.title, how: HOW[x.kind] ?? "", side: x.kind === "task" ? "client" : x.kind === "ours" ? "team" : undefined, by: x }));
  // Phases have their own row above.
  for (const title of s.done) if (!phases.some((x) => title === `${x.name} phase`) && !done.some((d) => alike(d.title, title))) done.push({ title, how: "" });

  const open: After["open"] = [
    ...s.open.flatMap((t) => {
      const change = of(t.who === "team" ? "ours" : "task", t.title);
      if (change?.to === "done") return [];
      const due = change?.to === "moved" ? change.due_on : t.due_on;
      return [{ title: t.title, side: t.who, due_on: due, was: due === t.due_on ? null : t.due_on, isNew: false, by: change }];
    }),
    ...steps.map((x) => ({ title: x.title, side: x.owner, due_on: x.due_on, was: null, isNew: true, step: x })),
  ].sort((a, b) => (a.due_on ?? "9").localeCompare(b.due_on ?? "9"));

  const kept = s.risks.filter((r) => !of("risk", r));
  return {
    phases,
    finish,
    moved: s.schedule && finish ? daysApart(s.schedule.end, finish) : 0,
    late: current && current.end < s.on ? daysApart(current.end, s.on) : 0,
    done,
    open,
    questions: Math.max(0, s.questions - changes.filter((x) => x.kind === "question").length) + found.questions.length,
    risks: [...found.risks.filter((r) => !kept.some((k) => alike(k, r))).map((title) => ({ title, isNew: true })), ...kept.map((title) => ({ title, isNew: false }))],
  };
}

/* ---------------- Telling the client ---------------- */

const SAYS = { done: "Done", ready: "Ready for you to try", decided: "Decided", schedule: "Schedule", changing: "What's changing", theirs: "What we need from you" } as const;

/**
 * What the client is told afterwards, from what's ticked: what's finished, decided and changing, and what they need to
 * do. Risks and limits are never in it, and our own list only when it's asked for.
 */
export function followUp(found: Found, opts: { ours?: boolean } = {}): string {
  const now = found.standing && afterMeeting(found.standing, found, true);
  const today = found.standing?.on ?? "";
  const of = (...kinds: Change["kind"][]) => found.changes.filter((x) => kinds.includes(x.kind));
  const by = (x: { title: string; due_on: string | null }) => `${x.title}${x.due_on ? (x.due_on < today ? ` (was due ${shortDate(x.due_on)})` : `, by ${shortDate(x.due_on)}`) : ""}`;
  const reqs = (to: string) => of("requirement").filter((x) => x.to === to).map((x) => x.title);
  const steps = (side: Owner) => found.steps.filter((x) => x.owner === side);
  // Everything we're waiting on them for, whenever it was asked.
  const theirs = now ? now.open.filter((x) => x.side === "client") : steps("client");
  const ours = opts.ours ? [...of("ours").filter((x) => x.to === "moved"), ...steps("team")] : [];
  const parts: [string, string[]][] = [
    [SAYS.done, [...of("task", ...(opts.ours ? (["ours"] as const) : []), "requirement").filter((x) => x.to === "done").map((x) => x.title), ...of("phase").filter((x) => x.to === "done").map((x) => `${x.title} phase`)]],
    [SAYS.ready, reqs("ready")],
    [SAYS.decided, of("question").map((x) => `${x.title.replace(/[\s:]+$/, "")} ${x.note}`.trim())],
    [
      SAYS.schedule,
      [
        ...of("phase").filter((x) => x.to === "in_progress").map((x) => `${x.title} has started`),
        ...(now?.phases ?? []).flatMap((x) => (x.was && x.state !== "done" ? [`${x.name} now finishes ${shortDate(x.end)} (was ${shortDate(x.was)})`] : [])),
      ],
    ],
    [
      SAYS.changing,
      [
        ...found.features.map((f) => `${f.match ? "More detail" : "Added"}: ${f.title}`),
        ...reqs("building").map((x) => `Being built: ${x}`),
        ...reqs("dropped").map((x) => `Taken out: ${x}`),
      ],
    ],
    [SAYS.theirs, theirs.map(by)],
    ["Questions for you", found.questions],
    ["What we're doing next", ours.map(by)],
  ];
  return parts
    .filter(([, lines]) => lines.length)
    .map(([title, lines]) => `${title}:\n${lines.map((l) => `- ${l.replace(/\s*\n\s*/g, " ")}`).join("\n")}`)
    .join("\n\n");
}

export interface Told {
  group: "done" | "changed" | "theirs";
  title: string;
  /** "Answered", "Now Jan 20", "Added". Empty for what's finished. */
  move: string;
  note: string;
}

/** What a follow-up says happened, read back from under the headings it's written with. Anything someone typed in their own way is left alone. */
export function readFollowUp(text: string): Told[] {
  return messageParts(text).flatMap(({ title: under, lines }) =>
    lines.flatMap((line): Told[] => {
      const told = (group: Told["group"], title = line, move = "", note = ""): Told[] => [{ group, title, move, note }];
      if (under === SAYS.done) return told("done");
      if (under === SAYS.ready) return told("done", line, "Ready to try");
      if (under === SAYS.theirs) return told("theirs");
      if (under === SAYS.decided) {
        const [, asked, answer] = /^(.+?\?)\s+(.+)$/.exec(line) ?? [];
        return asked ? told("changed", asked, "Answered", answer) : told("changed", line, "Decided");
      }
      if (under === SAYS.schedule) {
        const [, phase, day, was] = /^(.+) now finishes (.+?)(?: \(was (.+)\))?$/.exec(line) ?? [];
        if (phase) return told("changed", phase, `Now ${day}`, was && `Was ${was}`);
        const [, begun] = /^(.+) has started$/.exec(line) ?? [];
        return begun ? told("changed", begun, "Started") : told("changed", line, "Schedule");
      }
      if (under === SAYS.changing) {
        const [, how, what] = /^(More detail|Added|Being built|Taken out): (.+)$/.exec(line) ?? [];
        return what ? told("changed", what, how) : told("changed", line, "Changed");
      }
      return [];
    }),
  );
}

/** A message in its parts, to lay out: a heading with a line for each thing under it, or plain words. */
export function messageParts(text: string): { title: string; lines: string[]; words: string }[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .flatMap((block) => {
      const rows = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const at = rows.findIndex((l) => /^[-•*]\s/.test(l));
      if (at < 0) return rows.length ? [{ title: "", lines: [], words: rows.join("\n") }] : [];
      const title = at > 0 && /:$/.test(rows[at - 1]!) ? rows[at - 1]!.slice(0, -1) : "";
      const above = rows.slice(0, title ? at - 1 : at);
      const lines = rows.slice(at).map((l) => l.replace(/^[-•*]\s+/, ""));
      return [...(above.length ? [{ title: "", lines: [], words: above.join("\n") }] : []), { title, lines, words: "" }];
    });
}
