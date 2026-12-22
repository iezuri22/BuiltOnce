import { addDays } from "./util";

/**
 * Reads a pasted meeting transcript, whatever it came out of: Zoom, Teams, Google Meet, Otter, Fathom, Fireflies, a
 * captions file (.vtt or .srt), or plain notes. Timestamps and cue numbers go; who said what stays.
 */

export interface Turn {
  /** Null when the transcript doesn't say who's talking. */
  speaker: string | null;
  text: string;
}

export interface Transcript {
  turns: Turn[];
  /** The same words without timestamps, one turn to a paragraph. Notes come back as they were written. */
  text: string;
  /** Everyone who speaks, in the order they first do. Empty for notes. */
  speakers: string[];
}

/** Around seven hours of talking. */
export const MAX_TRANSCRIPT = 400_000;

const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?(?:\s?[AaPp]\.?[Mm]\.?)?`;
const NAME = String.raw`\p{Lu}[\p{L}\p{M}\d'’.\-]*(?: (?:\([^)\n]{1,40}\)|[\p{L}\d][\p{L}\p{M}\d'’.\-]*)){0,5}`;

const CUE = new RegExp(String.raw`^${TIME}\s*-->\s*${TIME}`);
const ONLY_TIME = new RegExp(String.raw`^[\[(]?${TIME}(?:\s*[-–]\s*${TIME})?[\])]?$`);
/** Teams spells it out in a Word export: "1 minute 12 seconds". */
const SPOKEN_TIME = /^(?:\d+ (?:hours?|minutes?|seconds?)\s*)+(?:\d{1,2}:\d{2}(?::\d{2})?)?$/i;
const NAME_THEN_TIME = new RegExp(String.raw`^\[?(${NAME})\]?\s*[-–|·,]?\s*(?:\d+ (?:hours?|minutes?|seconds?)\s*)*[\[(]?${TIME}[\])]?:?$`, "u");
const TIME_THEN_NAME = new RegExp(String.raw`^[@\[(]*${TIME}[\])]?\s*[-–|·]?\s*(${NAME}):?$`, "u");
const SAYS = new RegExp(String.raw`^(?:[\[(]?${TIME}[\])]?\s*[-–|]?\s*)?(?:\*\*)?(${NAME})(?:\*\*)?\s*(?:[\[(]${TIME}[\])])?:(?:\*\*)?\s+(\S.*)$`, "u");
const TIMED = new RegExp(String.raw`^[\[(]?${TIME}[\])]?`);
const JUST_NAME = new RegExp(String.raw`^(${NAME})$`, "u");
const VOICE = /^<v(?:\.[^ >]+)?\s+([^>]+)>(.*)$/;

/** Words that come before a colon in notes and aren't anyone's name. */
const LABEL =
  /^(?:budget|goals?|notes?|next steps?|action items?|to-?dos?|tasks?|follow[- ]?ups?|time ?line|deadline|launch|questions?|open questions?|agenda|date|time|duration|location|attendees|participants|host|topics?|subject|from|to|cc|sent|re|fwd|summary|overview|recap|decisions?|requirements?|features?|must|should|could|must have|should have|nice to have|users?|integrations?|constraints?|risks?|concerns?|scope|phase \d+|step \d+|option \w+|example|e\.g|i\.e|p\.?s|https?|link|email|phone|address|company|client|project|type|status|priority|owner|due|cost|price|total|problem|solution|background|context|current|today|important|update|updates|meeting|call|website|other)$/i;

/** A heading over a list of who does what next, as in the summary most meeting tools write. */
export const NEXT_STEPS = /^(?:#+\s*)?(?:\*\*)?(?:next steps?|action items?|to-?dos?|follow[- ]?ups?|tasks)(?:\*\*)?\s*:?(?:\*\*)?$/i;
const HEADING = /^(?:#+\s+\S|\*\*[^*]+\*\*:?$)/;

const tidy = (s: string) => s.replace(/<[^>\n]{1,60}>/g, "").replace(/\s+/g, " ").trim();
const plainName = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, "").trim();

export function readTranscript(raw: string): Transcript {
  const source = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/[\u00A0\u202F]/g, " ").trim();
  const rows = source.split("\n").map((l) => l.trim());
  const cues = rows.some((l) => CUE.test(l));

  // "Maria: …" is only a person if Maria keeps talking, or there's a time beside the name.
  const said = new Map<string, number>();
  let stamped = false;
  for (const l of rows) {
    const says = SAYS.exec(l);
    const name = says?.[1] ?? NAME_THEN_TIME.exec(l)?.[1] ?? TIME_THEN_NAME.exec(l)?.[1];
    if (!name || LABEL.test(name)) continue;
    const timed = !says || TIMED.test(l);
    stamped ||= timed && !(says && cues);
    said.set(plainName(name), (said.get(plainName(name)) ?? 0) + (timed || cues ? 2 : 1));
  }
  const regulars = new Set([...said].filter(([, n]) => n > 1).map(([name]) => name));
  // Once it's clearly a conversation, someone who speaks once counts too.
  const capitals = (name: string) => name.split(" ").length <= 3 && name.split(" ").every((w) => /^[\p{Lu}\d]/u.test(w));
  const isSpeaker = (name: string) => !LABEL.test(name) && (regulars.has(plainName(name)) || (regulars.size > 1 && capitals(plainName(name))));

  const turns: Turn[] = [];
  let speaker: string | null = null;
  const add = (text: string) => {
    const words = tidy(text);
    if (!words) return;
    const last = turns.at(-1);
    // A long stretch by one person is broken up, so a quote can point close to where it was said.
    if (last && last.speaker === speaker && (speaker || cues) && last.text.length < 500) last.text += ` ${words}`;
    else turns.push({ speaker, text: words });
  };

  for (let i = 0; i < rows.length; i++) {
    const l = rows[i]!;
    if (!l || CUE.test(l) || ONLY_TIME.test(l) || SPOKEN_TIME.test(l)) continue;
    if (cues && (/^(?:WEBVTT|NOTE|STYLE|REGION|Kind:|Language:)/.test(l) || CUE.test(rows[i + 1] ?? ""))) continue;
    if (NEXT_STEPS.test(l) || HEADING.test(l)) speaker = null;
    const voice = VOICE.exec(l);
    if (voice) {
      speaker = plainName(voice[1]!.trim());
      add(voice[2]!);
      continue;
    }
    const head = NAME_THEN_TIME.exec(l)?.[1] ?? TIME_THEN_NAME.exec(l)?.[1];
    if (head && isSpeaker(head)) {
      speaker = plainName(head);
      continue;
    }
    // A name on its own line, with the time under it.
    const alone = JUST_NAME.exec(l)?.[1];
    if (alone && !LABEL.test(alone) && (ONLY_TIME.test(rows[i + 1] ?? "") || SPOKEN_TIME.test(rows[i + 1] ?? ""))) {
      speaker = plainName(alone);
      continue;
    }
    const says = SAYS.exec(l);
    if (says && isSpeaker(says[1]!)) {
      speaker = plainName(says[1]!);
      add(says[2]!);
      continue;
    }
    add(l);
  }

  const speakers = [...new Set(turns.flatMap((t) => (t.speaker ? [t.speaker] : [])))];
  if (speakers.length && turns.filter((t) => t.speaker).length >= 2 && (speakers.length > 1 || cues || stamped))
    return { turns, speakers, text: turns.map((t) => (t.speaker ? `${t.speaker}: ${t.text}` : t.text)).join("\n\n") };
  // Captions with no names: just the words, in paragraphs.
  if (cues) return { turns: turns.map((t) => ({ speaker: null, text: t.text })), speakers: [], text: turns.map((t) => t.text).join("\n\n") };
  return { turns: rows.filter(Boolean).map((text) => ({ speaker: null, text })), speakers: [], text: source };
}

/** What to save of a pasted transcript: the clean text, unless a call was so short that the names would no longer read as people. */
export function keepText(raw: string): string {
  const t = readTranscript(raw);
  return readTranscript(t.text).speakers.length === t.speakers.length ? t.text : raw.trim();
}

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Which turn a quote is from, or -1 if nobody said it. */
export function findQuote(turns: Turn[], quote: string): number {
  const wanted = plain(quote);
  if (wanted.length < 8) return -1;
  return turns.findIndex((t) => plain(t.text).includes(wanted));
}

/* ---------------- Dates people say out loud ---------------- */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, "a couple of": 2, "a couple": 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const LEAD = String.raw`(?:\b(?:by|on|before|until|for|due|around|no later than)\s+)?(?:the\s+)?`;

const iso = (y: number, m: number, d: number) => {
  const at = new Date(Date.UTC(y, m, d));
  return at.getUTCMonth() === m && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
};

export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && iso(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8)) === v;

/** The first date mentioned, worked out from the day of the meeting, and the words it was said in. */
export function findDate(text: string, met: string): { on: string; said: string } | null {
  const [year, month] = [+met.slice(0, 4), +met.slice(5, 7) - 1];
  const weekday = new Date(`${met}T00:00:00Z`).getUTCDay();
  /** This coming one, or next year's if it's gone by. */
  const ahead = (m: number, d: number, y?: number) => {
    const on = iso(y ?? year, m, d);
    return on && !y && on < met ? iso(year + 1, m, d) : on;
  };
  const friday = addDays(met, weekday === 6 ? 6 : 5 - weekday);
  const rules: [RegExp, (m: RegExpExecArray) => string | null][] = [
    [new RegExp(String.raw`${LEAD}\b(\d{4}-\d{2}-\d{2})\b`, "i"), (m) => (isDay(m[1]) ? m[1] : null)],
    [new RegExp(String.raw`${LEAD}\b${MONTH}\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(20\d{2}))?`, "i"), (m) => ahead(MONTHS.findIndex((x) => x.startsWith(m[1]!.slice(0, 3).toLowerCase())), +m[2]!, m[3] ? +m[3] : undefined)],
    [new RegExp(String.raw`${LEAD}\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}(?=[\s,.]|$)`, "i"), (m) => ahead(MONTHS.findIndex((x) => x.startsWith(m[2]!.slice(0, 3).toLowerCase())), +m[1]!)],
    [new RegExp(String.raw`${LEAD}\b(\d{1,2})/(\d{1,2})(?:/(20\d{2}|\d{2}))?\b(?!/)`, "i"), (m) => ahead(+m[1]! - 1, +m[2]!, m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined)],
    [/(?:\bby\s+)?(?:the\s+)?\bend of (?:the |this )?week\b|\b(?:by |later )?this week\b/i, () => friday],
    [/(?:\bby\s+)?(?:the\s+)?\bend of next week\b|\b(?:by |sometime )?next week\b/i, () => addDays(friday, 7)],
    [/(?:\bby\s+)?(?:the\s+)?\bend of (?:the |this )?month\b/i, () => new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10)],
    [new RegExp(String.raw`${LEAD}\b(next |this |this coming )?(${DAYS.join("|")})\b`, "i"), (m) => {
      const day = DAYS.indexOf(m[2]!.toLowerCase());
      const until = (day - weekday + 7) % 7 || 7;
      // "Next Friday" on a Tuesday is the one after this week's.
      const thisWeek = (day || 7) > (weekday || 7);
      return addDays(met, /next/i.test(m[1] ?? "") && thisWeek ? until + 7 : until);
    }],
    [/\b(?:by |before |first thing )?tomorrow(?: morning| afternoon| night)?\b/i, () => addDays(met, 1)],
    [/\b(?:by )?(?:today|tonight|(?:the )?end of (?:the )?day|eod)\b/i, () => met],
    [/\b(?:in|within)(?: the next)? (a couple of|a couple|an?|one|two|three|four|five|six|seven|ten|\d{1,2}) (day|week)s?\b/i, (m) => addDays(met, (COUNT[m[1]!.toLowerCase()] ?? +m[1]!) * (m[2]!.toLowerCase() === "week" ? 7 : 1))],
    [/\b(?:by|on|before) the (\d{1,2})(?:st|nd|rd|th)\b/i, (m) => {
      const now = iso(year, month, +m[1]!);
      return now && now > met ? now : iso(month === 11 ? year + 1 : year, (month + 1) % 12, +m[1]!);
    }],
  ];
  let first: { on: string; said: string; at: number } | null = null;
  for (const [pattern, work] of rules) {
    const m = pattern.exec(text);
    const on = m && work(m);
    if (m && on && (!first || m.index < first.at)) first = { on, said: m[0], at: m.index };
  }
  return first && { on: first.on, said: first.said };
}
