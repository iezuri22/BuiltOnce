import { z } from "zod";
import type { Requirements } from "./requirements";
import { type Transcript, type Turn, findDate, findQuote, isDay } from "./transcript";
import { clampText, shortDate } from "./util";

/**
 * A new meeting read against the project as it stands: what it finishes, moves, answers or changes, and what was
 * already said in earlier meetings. standing.ts collects the state; nothing here touches the database.
 */

/** What a meeting can update, and what can happen to each. */
export const MOVES = {
  task: { done: "Done", moved: "New date" },
  ours: { done: "Done", moved: "New date" },
  requirement: { building: "Being built", ready: "Ready to try", done: "Done", dropped: "Take it out" },
  phase: { in_progress: "Started", done: "Finished", moved: "New end date" },
  question: { answered: "Answered" },
  risk: { closed: "No longer a risk" },
  limit: { changed: "Changed" },
} as const;
export type Kind = keyof typeof MOVES;
const KINDS = Object.keys(MOVES) as [Kind, ...Kind[]];

export const KIND_NAMES: Record<Kind, string> = { task: "Client's to-do", ours: "Our next step", requirement: "Requirement", phase: "Schedule", question: "Open question", risk: "Risk", limit: "Limit" };

/** Something on the project now. Questions, risks and limits have no id of their own, so their words are the id. */
export interface Item {
  kind: Kind;
  id: string;
  title: string;
  /** Where it is, in the words of MOVES or a requirement's build status. Empty for one that's simply open. */
  status: string;
  due_on: string | null;
}

export const ChangeSchema = z.object({
  kind: z.enum(KINDS),
  id: z.string(),
  title: z.string(),
  /** What it was before, to show beside the change. */
  was: z.string().default(""),
  to: z.string(),
  due_on: z.string().nullable().default(null),
  /** The answer, the new wording, or why. */
  note: z.string().default(""),
  quote: z.string().default(""),
  /** Clear enough to be ticked for you. */
  sure: z.boolean().default(true),
});
export type Change = z.infer<typeof ChangeSchema>;

/** Something said differently in an earlier meeting. */
export const ShiftSchema = z.object({ on: z.string().default(""), before: z.string(), now: z.string(), quote: z.string().default("") });
export type Shift = z.infer<typeof ShiftSchema>;

/** Where the project stood when the meeting was read. Kept with it, so each meeting has its own picture. */
export const StandingSchema = z.object({
  on: z.string(),
  /** The meeting before it. */
  since: z.object({ on: z.string(), title: z.string() }).nullable(),
  /** Finished since then, latest first. */
  done: z.array(z.string()),
  schedule: z
    .object({
      phases: z.array(z.object({ name: z.string(), status: z.string(), start: z.string(), end: z.string() })),
      /** The phase that's under way or up next. -1 when they're all finished. */
      at: z.number(),
      /** Days past its date. */
      late: z.number(),
      end: z.string(),
    })
    .nullable(),
  risks: z.array(z.string()),
  open: z.array(z.object({ who: z.enum(["client", "team"]), title: z.string(), due_on: z.string().nullable() })),
  questions: z.number(),
});
export type Standing = z.infer<typeof StandingSchema>;

export interface Earlier {
  id: string;
  title: string;
  on: string;
  /** What was said, with a speaker to each line. */
  text: string;
  recap: string;
  /** Found in it, and left out when it was checked. */
  left: string[];
}

export interface ProjectState {
  standing: Standing;
  items: Item[];
  /** Other meetings and notes, latest first. */
  earlier: Earlier[];
}

/* ---------------- Telling when two things are the same ---------------- */

export const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const alike = (a: string, b: string) => {
  const [x, y] = [a, b].map((s) => new Set(words(s).split(" ").filter((w) => w.length > 2)));
  const shared = [...x!].filter((w) => y!.has(w)).length;
  return shared > 0 && shared / Math.max(x!.size, y!.size) >= 0.7;
};

/** Words that say nothing about what a title is about. */
const PLAIN = new Set(
  "a an the of to for us our your their them they we you i it its is are be and or in on at by with from as that this which who what when where how should would could can will do does did has have had need needs want wants get gets give gives send sends share shares put pick picks make makes let new first next one some all any each every more them out up if not into per via about look like use using".split(" "),
);
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ings?|ed|es|s)$/, "") : w.replace(/s$/, ""));
const gist = (s: string) => [...new Set(words(s).split(" ").filter((w) => (w.length > 2 || /\d/.test(w)) && !PLAIN.has(w)).map(stem))];

/** How much of a title turns up in a sentence, from 0 to 1. */
export function about(title: string, sentence: string): number {
  const t = gist(title);
  if (!t.length) return 0;
  const said = new Set(words(sentence).split(" ").map(stem));
  const hits = t.filter((w) => said.has(w)).length;
  return hits >= Math.min(2, t.length) ? hits / t.length : 0;
}

/** The one a sentence is most about. */
function best<T extends { title: string }>(items: T[], sentence: string): { item: T; score: number } | null {
  let top: { item: T; score: number } | null = null;
  for (const item of items) {
    const score = about(item.title, sentence);
    if (score >= 0.5 && (!top || score > top.score)) top = { item, score };
  }
  return top;
}

/* ---------------- Checking changes, whoever found them ---------------- */

const label = (i: Item) => (i.due_on ? `by ${shortDate(i.due_on)}` : ((MOVES[i.kind] as Record<string, string>)[i.status] ?? (i.kind === "requirement" ? "Planned" : "")));

/** Leaves out changes to things that aren't there, and ones that change nothing. One for each thing. */
export function checkChanges(changes: Change[], items: Item[], transcript: Transcript): Change[] {
  const seen = new Set<string>();
  return changes
    .flatMap((c): Change[] => {
      const item = items.find((i) => i.kind === c.kind && i.id === c.id);
      const key = `${c.kind}:${c.id}`;
      const note = clampText(c.note.trim(), 500);
      if (!item || !Object.hasOwn(MOVES[c.kind], c.to) || c.to === item.status || seen.has(key)) return [];
      if (c.to === "moved" && (!isDay(c.due_on) || c.due_on === item.due_on)) return [];
      if (c.to === "changed" && (!note || words(note) === words(item.id))) return [];
      seen.add(key);
      return [
        {
          ...c,
          title: item.title,
          was: label(item),
          due_on: c.to === "moved" ? c.due_on : null,
          note,
          quote: findQuote(transcript.turns, c.quote) >= 0 ? clampText(c.quote, 400) : "",
          // Starting a phase can bill for it, and taking a requirement out loses its write-up.
          sure: c.sure && c.to !== "in_progress" && c.to !== "dropped",
        },
      ];
    })
    .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))
    .slice(0, 60);
}

/** Changes the brief itself: questions answered, risks closed, limits reworded, requirements taken out. */
export function changeBrief(req: Requirements, changes: Change[]): Requirements {
  const gone = (kind: Kind, to: string) => new Set(changes.filter((c) => c.kind === kind && c.to === to).map((c) => c.id));
  const [answered, closed, dropped] = [gone("question", "answered"), gone("risk", "closed"), gone("requirement", "dropped")];
  const reworded = new Map(changes.filter((c) => c.kind === "limit" && c.note.trim()).map((c) => [c.id, c.note.trim()]));
  return {
    ...req,
    features: req.features.filter((f) => !dropped.has(f.id)),
    questions: req.questions.filter((q) => !answered.has(q)),
    risks: req.risks.filter((r) => !closed.has(r)),
    constraints: [...new Set(req.constraints.map((l) => reworded.get(l) ?? l))],
  };
}

/** The last time something came up: in what was said, or as something left out when it was checked. */
export function cameUp(title: string, earlier: Earlier[]): { note: string; on: string; left: boolean } | null {
  const left = earlier.find((e) => e.left.some((l) => alike(l, title)));
  if (left) return { note: left.id, on: left.on, left: true };
  const t = gist(title);
  if (t.length < 2) return null;
  // Looks for the words before splitting anything up: these can be long.
  const need = Math.ceil(t.length * 0.75);
  for (const e of earlier) {
    const text = e.text.toLowerCase();
    if (t.filter((w) => text.includes(w)).length < need) continue;
    if (text.split("\n").some((line) => t.filter((w) => line.includes(w)).length >= need && about(title, line) >= 0.75)) return { note: e.id, on: e.on, left: false };
  }
  return null;
}

/* ---------------- Finding them without Claude ---------------- */

const FINISHED =
  /\b(?:sent|emailed|texted|shared|uploaded|finished|completed?|done|got (?:it|them|those|you|the|your)|received|picked|chose|decided on|signed|paid|invited|gave|given|booked|called|talked to|approved|set up|took care|taken care|all set|fixed|drafted|wrote|written|updated|reviewed|changed|added|built|ordered|collected|(?:is|are) in|came (?:in|through)|went out|have (?:the|your|access))\b/i;
const WORKS = /\b(?:works?|working|finished|done|completed?|built|live|ready|tested|approved|(?:looks?|is|are) (?:really |so |just )?(?:good|great|perfect)|love)\b/i;
const NOT_YET = /\b(?:not|never|still|yet|until|once|when|if|will|going to|gonna|needs?|should|could|can you|would|want|wants|almost|waiting|tomorrow|has to|have to|must)\b|n't\b|'ll\b/i;
const MAKING = /\b(?:working on|started (?:on|building)|building|in the middle of|halfway)\b/i;
/** A question that "yes" settles. */
const ASKED = /\b(?:did (?:you|we|they|it|that)|have (?:you|they|we)|has (?:it|that|the|your)|were you able|(?:is|are) .{0,80}\b(?:done|ready|working|finished|live|sorted|in))\b/i;
const YES = /^(?:(?:um+|uh+|oh|so|well)[\s,]+)*(?:yes|yep|yeah|yup|we did|i did|it is|it does|they are|they do|done|all done|all set|sent|already|absolutely|definitely)\b/i;
const NO = /^(?:(?:um+|uh+|oh|so|well|sorry)[\s,]+)*(?:no|nope|not (?:yet|quite)|still|almost|haven't|i haven't|we haven't|i forgot|i'm sorry)\b/i;
/** Something running late or moving. */
export const SLIP =
  /\b(?:behind schedule|(?:running|getting|falling|fell|are|we're) (?:a (?:bit|little|week|few days) )?(?:behind|late)|slipp(?:ed|ing)|push(?:ed|ing)? (?:it |that |this |(?:the |our )?[\w ]{1,30} )?(?:back|out|to)|mov(?:e|ed|ing) (?:it |that |the |our )?[\w ]{0,30}(?:to|back)|(?:might|may|won't|can't|not going to) (?:not )?(?:make|hit|be ready|be done)|(?:needs?|take|takes) (?:another|a few more|a couple more|\w+ more) (?:days?|weeks?)|at risk)\b/i;
const SORTED = /\b(?:no longer|not (?:a|an|really an?) (?:issue|problem|worry|concern|risk)|sorted|solved|fixed|resolved|taken care|replaced|handled)\b/i;
const MONEY = /\$\s?(\d[\d,.]*)\s?(k|thousand|grand)?|\b(\d[\d,.]*)\s?(k|thousand|grand)\b/i;
const SPEND = /\b(?:budget|spend|spending|under|cap|max(?:imum)?|cost|price)\b/i;

const amount = (s: string) => {
  const m = MONEY.exec(s);
  return m ? Number((m[1] ?? m[3])!.replace(/,/g, "").replace(/\.$/, "")) * (m[2] ?? m[4] ? 1000 : 1) : null;
};

/** `isTeam` says whether a turn is one of us. Changes come back unchecked: put them through checkChanges. */
export function changesQuick(transcript: Transcript, met: string, items: Item[], isTeam: (t: Turn) => boolean): Change[] {
  const of = (...kinds: Kind[]) => items.filter((i) => kinds.includes(i.kind));
  const todos = of("task", "ours").filter((i) => i.status !== "done");
  const reqs = of("requirement").filter((i) => i.status !== "done");
  const [questions, risks, limits, phases] = [of("question"), of("risk"), of("limit"), of("phase").filter((i) => i.status !== "done")];
  const out: Change[] = [];
  /** As it would be written down, without the "and" or "yeah" it was said with. */
  const plain = (s: string, max: number) => {
    const t = s.replace(/^(?:(?:and|so|but|well|okay|ok|yeah|yes|oh|honestly|um+|uh+)\b[\s,.]*)+/i, "");
    return clampText(t.charAt(0).toUpperCase() + t.slice(1), max);
  };
  const add = (item: Item, to: string, quote: string, score: number, more: Partial<Change> = {}) => {
    // Later in the meeting counts over earlier.
    const at = out.findIndex((c) => c.kind === item.kind && c.id === item.id);
    if (at >= 0) out.splice(at, 1);
    out.push({ kind: item.kind, id: item.id, title: item.title, was: "", to, due_on: null, note: "", quote, sure: score >= 0.6, ...more });
  };
  /** What the last question was about, until someone answers. */
  let asked: { item: Item; score: number; team: boolean } | null = null;

  for (const turn of transcript.turns) {
    const team = isTeam(turn);
    const sentences = turn.text.replace(/’/g, "'").split(/(?<=[.!?])\s+/);
    if (asked && (asked.team !== team || !turn.speaker)) {
      const { item, score } = asked;
      const first = sentences[0]!;
      const date = findDate(turn.text, met);
      if (item.kind === "question") {
        if (!/\?\s*$/.test(first) && !/\b(?:not sure|don't know|no idea|have to (?:ask|check|think)|get back to you)\b/i.test(turn.text)) add(item, "answered", first, score, { note: plain(/^(?:yes|yeah|yep|no|nope|right|sure|okay|so|well)\b/i.test(first) && first.length < 25 ? sentences.slice(0, 2).join(" ") : first, 400) });
      } else if (NO.test(first)) {
        if (date && item.kind !== "requirement") add(item, "moved", sentences.find((s) => findDate(s, met)) ?? first, score, { due_on: date.on });
      } else if (YES.test(first)) add(item, item.kind === "requirement" && team ? "ready" : "done", first, score);
      asked = null;
    }
    for (const s of sentences) {
      if (/\?\s*$/.test(s)) {
        const q = best(questions, s);
        const done = ASKED.test(s) ? best([...todos, ...reqs], s) : null;
        const top = done && (!q || done.score >= q.score) ? done : q;
        if (top) asked = { ...top, team };
        continue;
      }
      // A "waiting list" isn't something still waiting, so its own words don't count.
      const settledFor = (title: string) => {
        const own = new Set(words(title).split(" "));
        return !NOT_YET.test(s.split(" ").filter((w) => !own.has(words(w))).join(" "));
      };
      const settled = !NOT_YET.test(s);
      const date = findDate(s, met);
      const todo = best(todos, s);
      if (todo && settledFor(todo.item.title) && FINISHED.test(s)) add(todo.item, "done", s, todo.score);
      else if (todo && date && !settledFor(todo.item.title)) add(todo.item, "moved", s, todo.score, { due_on: date.on });

      const req = best(reqs, s);
      if (req && settledFor(req.item.title) && WORKS.test(s)) add(req.item, team ? "ready" : "done", s, req.score);
      else if (req && team && req.item.status === "" && MAKING.test(s) && settledFor(req.item.title)) add(req.item, "building", s, req.score);

      for (const p of phases) {
        const named = new RegExp(String.raw`\b(?:the |our |this |that )?${p.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\b(?! (?:a|the|an|it|on|for)\b)`, "i").test(s);
        if (!named) continue;
        if (SLIP.test(s) && date) add(p, "moved", s, 1, { due_on: date.on });
        else if (settled && /\b(?:finished|done|complete[d]?|wrapped up|signed off|approved)\b/i.test(s)) add(p, "done", s, 1);
        else if (settled && /\b(?:started|kicked off|under ?way)\b/i.test(s) && p.status !== "in_progress") add(p, "in_progress", s, 1);
      }

      const risk = best(risks, s);
      if (risk && SORTED.test(s)) add(risk.item, "closed", s, risk.score, { note: plain(s, 300) });

      const spend = amount(s);
      if (!team && spend !== null && SPEND.test(s)) {
        const was = limits.find((l) => SPEND.test(l.title) && amount(l.title) !== null && amount(l.title) !== spend);
        if (was) add(was, "changed", s, 1, { note: plain(s, 300) });
      }
      const q = best(questions, s);
      if (q && !team && !/\b(?:not sure|don't know|no idea|have to (?:ask|check|think|decide)|figure out|haven't decided)\b/i.test(s)) add(q.item, "answered", s, q.score - 0.1, { note: plain(s, 400) });
    }
  }
  return out;
}
