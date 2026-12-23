import { describe, expect, it } from "vitest";
import { type Change, type Item, type ProjectState, about, cameUp, changeBrief, checkChanges } from "../../src/lib/compare";
import { type Found, FoundSchema, addToRequirements, afterMeeting, checkFound, followUp, messageParts, parseFound, readFollowUp, readMeetingQuick } from "../../src/lib/meetings";
import { emptyRequirements, findIntegrations, newFeature } from "../../src/lib/requirements";
import { pairShifts } from "../../src/views/meeting";
import { findDate, findQuote, keepText, readTranscript } from "../../src/lib/transcript";
import { FORMATS, NO_NAMES, SUMMARY, TALK } from "./fixtures/transcripts";

const MET = "2026-12-22"; // a Tuesday
const OURS = ["Ifeanyi Ezurike", "Built Once"];
const fresh = (items: Item[] = [], earlier: ProjectState["earlier"] = []): ProjectState => ({
  standing: { on: MET, since: null, done: [], schedule: null, risks: [], open: [], questions: 0 },
  items,
  earlier,
});
const item = (kind: Item["kind"], id: string, title = id, status = "", due_on: string | null = null): Item => ({ kind, id, title, status, due_on });
const read = (raw: string, state = fresh(), now: Parameters<typeof readMeetingQuick>[0]["now"] = null) => readMeetingQuick({ transcript: readTranscript(raw), met: MET, ours: OURS, now, state });
/** A short exchange, with a hello and a goodbye around it so it reads as a conversation. */
const said = (...lines: string[]) => ["us: Hello, both.", "them: Good morning.", ...lines, "us: Thank you.", "them: Bye for now."].map((l) => l.replace(/^us: /, "Ifeanyi Ezurike: ").replace(/^them: /, "Maria Chen: ")).join("\n");
const moves = (f: Found) => f.changes.map((c) => [c.id, c.to, c.due_on ?? c.note]);

describe("reading a transcript", () => {
  const joined = (raw: string) => readTranscript(raw).turns.map((t) => t.text).join(" ");
  const words = TALK.map(([, , text]) => text).join(" ");

  it.each(Object.entries(FORMATS))("understands %s", (_, raw) => {
    const t = readTranscript(raw);
    expect(t.speakers).toEqual(["Ifeanyi Ezurike", "Maria Chen", "Devon Hill"]);
    expect(joined(raw)).toContain(words);
    expect(t.text).not.toMatch(/\d\d:\d\d|-->|WEBVTT/);
    // What's kept reads back the same.
    expect(readTranscript(t.text).turns).toEqual(t.turns);
  });

  it("copes with captions that don't name anyone, and with plain notes", () => {
    expect(readTranscript(NO_NAMES)).toMatchObject({ speakers: [], turns: [{ speaker: null, text: "We need the crew schedule on their phones. It has to work without signal." }] });
    expect(readTranscript(SUMMARY).speakers).toEqual([]);
    expect(readTranscript("").turns).toEqual([]);
  });

  it("keeps the names of a call where people speak only once", () => {
    const short = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nSam Lee: What should it do?\n\n2\n00:00:05.000 --> 00:00:09.000\nDana Reed: We need a map to each office.";
    expect(readTranscript(keepText(short)).speakers).toEqual(["Sam Lee", "Dana Reed"]);
    expect(keepText(FORMATS["Zoom captions (.vtt)"]!)).not.toContain("-->");
  });

  it("finds who said something, however it's punctuated", () => {
    const { turns } = readTranscript(FORMATS["Google Meet"]!);
    expect(turns[findQuote(turns, "it has to work without signal")]?.speaker).toBe("Devon Hill");
    expect(findQuote(turns, "we want a rocket ship")).toBe(-1);
  });

  it.each([
    ["by January 5th", "2027-01-05"],
    ["on the 5th of January", "2027-01-05"],
    ["by 1/5", "2027-01-05"],
    ["tomorrow", "2026-12-23"],
    ["by Friday", "2026-12-25"],
    ["next Friday", "2027-01-01"],
    ["on Monday", "2026-12-28"],
    ["by the end of the month", "2026-12-31"],
    ["in two weeks", "2027-01-05"],
    ["by the 28th", "2026-12-28"],
  ])("works out %s from the day of the meeting", (words, on) => expect(findDate(`I'll send it ${words}.`, MET)?.on).toBe(on));

  it("leaves other numbers alone", () => expect(findDate("We have 24/7 cover and 3 offices.", MET)).toBeNull());
});

describe("a first meeting, by keywords", () => {
  const f = read(FORMATS["Zoom captions (.vtt)"]!);

  it("finds what they need, with who said it", () => {
    expect(f.features.map((x) => [x.priority, x.title])).toEqual([
      ["must", "Crew schedule on their phones"],
      ["must", "Foremen see the gate code and parking notes"],
      ["must", "Work without signal"],
      ["could", "Mark a job as delayed"],
      ["should", "Timesheets the office can approve before payroll"],
    ]);
    expect(f.features.every((x) => x.quote)).toBe(true);
  });

  it("sorts next steps by whose they are, with dates", () => {
    expect(f.steps.map((s) => [s.owner, s.title, s.due_on])).toEqual([
      ["client", "Send us the list of cost codes", "2026-12-23"],
      ["client", "Give us access to QuickBooks", null],
      ["team", "Put together a first mockup of the schedule", "2027-01-05"],
      ["team", "Email the proposal", "2027-01-01"],
    ]);
  });

  it("keeps the open question, the budget and the goal apart", () => {
    expect(f.questions).toEqual(["I'm not sure yet who approves hours when the office manager is away."]);
    expect(f.constraints).toEqual(["Our budget is around $15k for the first phase."]);
    expect(f.goals).toHaveLength(1);
    expect(f.integrations).toEqual(["QuickBooks"]);
  });

  it("reads a Next steps list in someone's notes", () => {
    const s = read(SUMMARY);
    expect(s.steps.map((x) => x.owner)).toEqual(["client", "client", "team", "team"]);
    expect(s.features.length).toBeGreaterThan(0);
  });

  it("finds nothing in small talk", () => {
    const s = read(said("us: Hey, how was the weekend?", "them: Good, thanks. It rained the whole time.", "us: Same here."));
    expect([s.features, s.steps, s.questions, s.changes]).toEqual([[], [], [], []]);
  });

  it("only takes product names for products", () => {
    expect(findIntegrations("They want to make a booking and draw a square.")).toEqual([]);
    expect(findIntegrations("Payments go through Square.")).toEqual(["Square"]);
  });
});

describe("a later meeting, against the project", () => {
  const codes = item("task", "t1", "Send the list of cost codes", "", "2026-12-19");

  it("ticks off a to-do that's been done, said outright or as an answer", () => {
    expect(moves(read(said("them: I sent the cost codes over on Friday."), fresh([codes])))).toEqual([["t1", "done", ""]]);
    expect(moves(read(said("us: Did you get a chance to send the cost codes?", "them: Yes, they went out on Friday."), fresh([codes])))).toEqual([["t1", "done", ""]]);
  });

  it("moves one that's been promised for another day", () => {
    expect(moves(read(said("them: I'll send you the cost codes by Monday."), fresh([codes])))).toEqual([["t1", "moved", "2026-12-28"]]);
    expect(moves(read(said("us: Did you send the cost codes?", "them: Not yet. You'll have them by Monday."), fresh([codes])))).toEqual([["t1", "moved", "2026-12-28"]]);
  });

  it("doesn't add it to the list a second time", () => {
    const f = read(said("us: Can you send us the list of cost codes?"), fresh([codes]));
    expect([f.steps, f.changes]).toEqual([[], []]);
  });

  it("doesn't take a plan, a wish or a maybe for something done", () => {
    for (const line of ["them: I haven't sent the cost codes.", "them: Once the cost codes are done we can start.", "them: We need the cost codes finished.", "us: Are the cost codes done?"])
      expect(moves(read(said(line), fresh([codes]))), line).toEqual([]);
  });

  it("isn't thrown by a title with a word like waiting in it", () =>
    expect(moves(read(said("us: The waiting list is finished, so you can try it."), fresh([item("requirement", "w", "Waiting list")])))).toEqual([["w", "ready", ""]]));

  it("follows requirements: ready when we say so, done when they do", () => {
    const schedule = item("requirement", "crew-schedule", "Crew schedule", "building");
    expect(moves(read(said("us: The crew schedule is finished."), fresh([schedule])))).toEqual([["crew-schedule", "ready", ""]]);
    expect(moves(read(said("them: The crew schedule works great."), fresh([schedule])))).toEqual([["crew-schedule", "done", ""]]);
    expect(moves(read(said("them: The crew schedule works great."), fresh([{ ...schedule, status: "done" }])))).toEqual([]);
  });

  it("moves the schedule", () => {
    const f = read(said("us: We need to push the launch to January 20th."), fresh([item("phase", "ph", "Launch", "", "2027-01-09")]));
    expect(moves(f)).toEqual([["ph", "moved", "2027-01-20"]]);
    expect(f.risks).toEqual([]);
  });

  it("notes a delay nobody put a date on as a risk", () => expect(read(said("us: We're running behind on the approval screen.")).risks).toHaveLength(1));

  it("answers questions, closes risks and updates the budget", () => {
    const state = fresh([item("question", "Which phones do your foremen carry?"), item("risk", "Old phones"), item("limit", "Keep under 16k")]);
    const f = read(said("us: Which phones do the foremen carry?", "them: Mostly iPhones.", "them: The old phones are not a problem anymore.", "them: And we could go up to $18,000 on the budget."), state);
    expect(moves(f)).toEqual([
      ["Which phones do your foremen carry?", "answered", "Mostly iPhones."],
      ["Old phones", "closed", "The old phones are not a problem anymore."],
      ["Keep under 16k", "changed", "We could go up to $18,000 on the budget."],
    ]);
    expect(f.constraints).toEqual([]);
  });

  it("leaves a question open when they don't know", () =>
    expect(moves(read(said("us: Which phones do the foremen carry?", "them: I'm not sure, I have to check."), fresh([item("question", "Which phones do your foremen carry?")])))).toEqual([]));

  it("remembers what came up before, and what was left out", () => {
    const earlier = [
      { id: "n2", title: "Call", on: "2026-12-15", text: "Maria Chen: Hello.", recap: "", left: ["Weather for each site"] },
      { id: "n1", title: "Visit", on: "2026-11-12", text: "Maria Chen: A report of the hours by job would help.", recap: "", left: [] },
    ];
    expect(cameUp("Weather for each site", earlier)).toEqual({ note: "n2", on: "2026-12-15", left: true });
    expect(cameUp("Report of hours by job", earlier)).toEqual({ note: "n1", on: "2026-11-12", left: false });
    expect(cameUp("Sign in with a code", earlier)).toBeNull();
  });

  it("weighs a title by the words that matter", () => {
    expect(about("Send us the list of cost codes", "The cost codes are in.")).toBeGreaterThan(0.6);
    expect(about("Send us the list of cost codes", "Send us the photos.")).toBe(0);
  });
});

describe("checking what was found", () => {
  const transcript = readTranscript(said("them: The crew schedule works great."));
  const now = { ...emptyRequirements(), features: [{ ...newFeature("Crew schedule", "Today's jobs.", "must"), id: "crew-schedule" }], questions: ["Who signs?"] };
  const change = (c: Partial<Change>): Change => ({ kind: "requirement", id: "crew-schedule", title: "", was: "", to: "done", due_on: null, note: "", quote: "", sure: true, ...c });

  it("drops changes to things that aren't there, that aren't possible, or that change nothing", () => {
    const items = [item("requirement", "crew-schedule", "Crew schedule", "ready"), item("phase", "ph", "Build", "", "2027-01-02")];
    const kept = checkChanges(
      [
        change({ id: "made-up" }),
        change({ to: "answered" }),
        change({ to: "ready" }),
        change({ kind: "phase", id: "ph", to: "moved", due_on: "2027-01-02" }),
        change({ kind: "phase", id: "ph", to: "moved", due_on: "soon" }),
        change({ quote: "nobody said this" }),
        change({ to: "building" }),
      ],
      items,
      transcript,
    );
    expect(kept).toEqual([change({ title: "Crew schedule", was: "Ready to try" })]);
  });

  it("leaves anything that bills or deletes for a person to tick", () => {
    const items = [item("requirement", "crew-schedule", "Crew schedule"), item("phase", "ph", "Build")];
    const kept = checkChanges([change({ to: "dropped" }), change({ kind: "phase", id: "ph", to: "in_progress" })], items, transcript);
    expect(kept.map((c) => c.sure)).toEqual([false, false]);
  });

  it("clears invented quotes and dates, and what's already known", () => {
    const f = checkFound(
      FoundSchema.parse({
        source: "ai",
        features: [
          { match: "crew-schedule", title: "x", detail: "Today's jobs.", priority: "must" },
          { match: "", title: "Weather", priority: "could", quote: "never said" },
        ],
        steps: [{ owner: "team", title: "Send the price", due_on: "Friday" }],
        questions: ["who signs", "Who pays?"],
      }),
      { transcript, met: MET, ours: OURS, now, state: fresh() },
    );
    expect(f.features.map((x) => [x.title, x.quote])).toEqual([["Weather", ""]]);
    expect(f.steps[0]!.due_on).toBeNull();
    expect(f.questions).toEqual(["Who pays?"]);
  });

  it("adds to the brief without losing anything in it", () => {
    const picked = FoundSchema.parse({ source: "ai", features: [{ match: "crew-schedule", title: "Crew schedule", detail: "Shows the gate code.", priority: "must" }, { title: "Weekly report", priority: "should" }], questions: ["Who pays?"] });
    const { req, added, changed } = addToRequirements(now, picked);
    expect([added, changed]).toEqual([1, 1]);
    expect(req.features[0]).toMatchObject({ id: "crew-schedule", detail: "Today's jobs.", description: "Shows the gate code." });
    expect(req.questions).toEqual(["Who signs?", "Who pays?"]);
    expect(addToRequirements(req, picked)).toMatchObject({ added: 0, changed: 0 });
  });

  it("settles questions, risks and limits in the brief", () => {
    const req = { ...now, risks: ["Old phones"], constraints: ["Under 16k"] };
    const after = changeBrief(req, [change({ kind: "question", id: "Who signs?", to: "answered" }), change({ kind: "risk", id: "Old phones", to: "closed" }), change({ kind: "limit", id: "Under 16k", to: "changed", note: "Up to 18k" }), change({ to: "dropped" })]);
    expect(after).toMatchObject({ questions: [], risks: [], constraints: ["Up to 18k"], features: [] });
  });

  it("reads back what it saved, and shrugs at anything else", () => {
    const f = read(FORMATS["Google Meet"]!);
    expect(parseFound(JSON.stringify(f))).toEqual(f);
    expect(parseFound("{}")).toBeNull();
    expect(parseFound("nope")).toBeNull();
  });
});

it("reads a day of talking quickly", () => {
  const long = Array.from({ length: 400 }, () => TALK.map(([who, , text]) => `${who}: ${text}`).join("\n")).join("\n").slice(0, 390_000);
  const items = Array.from({ length: 60 }, (_, i) => item("task", `t${i}`, `Send the ${i} insurance papers`));
  const start = performance.now();
  read(long, fresh(items, [{ id: "n", title: "Before", on: "2026-12-01", text: long.slice(0, 240_000), recap: "", left: [] }]));
  expect(performance.now() - start).toBeLessThan(8000);
});

describe("showing what a meeting changed", () => {
  const base = read(said("us: Shall we start?"));

  it("reads dates in words, and leaves quotes and date fields alone", () => {
    const f = parseFound(
      JSON.stringify({
        ...base,
        recap: "Launch moves to 2027-01-20.",
        risks: ["Payroll starts 2027-02-01"],
        steps: [{ title: "Send the price", detail: "Before 2027-01-08", owner: "team", due_on: "2027-01-08", quote: "By 2027-01-08", before: null }],
      }),
    )!;
    expect(f.recap + f.risks + f.steps[0]!.detail).not.toMatch(/2027-\d\d-\d\d/);
    expect([f.steps[0]!.due_on, f.steps[0]!.quote]).toEqual(["2027-01-08", "By 2027-01-08"]);
  });

  it("lays out a message somebody has rewritten", () => {
    expect(messageParts("Hi Maria,\nGood call today.\n\nWhat we need from you:\r\n- The cost codes\n* Two foremen\n\nTalk Monday.")).toEqual([
      { title: "", lines: [], words: "Hi Maria,\nGood call today." },
      { title: "What we need from you", lines: ["The cost codes", "Two foremen"], words: "" },
      { title: "", lines: [], words: "Talk Monday." },
    ]);
    expect(messageParts("  \n\n ")).toEqual([]);
  });

  it("puts what was said before beside the row it belongs to, once", () => {
    const change = (title: string, quote: string) => ({ kind: "limit" as const, id: title, title, was: "", to: "changed", due_on: null, note: "", quote, sure: true });
    const shift = (before: string, quote: string, on = "2026-12-15") => ({ on, before, now: "Something else", quote });
    const changes = [change("Stay under $16,000", "we could stretch to eighteen"), change("Launch before February", "we could stretch to eighteen")];
    const { of, alone } = pairShifts({
      ...base,
      changes,
      shifts: [shift("The project has to stay under $16,000", "And if it costs more, we could stretch to eighteen."), shift("Crews wanted Android", "Everyone has an iPhone now."), shift("The project says $16,000", "we could stretch to eighteen", "")],
    });
    expect(of.get(changes[0]!)?.before).toBe("The project has to stay under $16,000");
    expect(of.has(changes[1]!)).toBe(false);
    expect(alone.map((s) => s.before)).toEqual(["Crews wanted Android"]);
  });

  describe("where the project is after it", () => {
    const change = (kind: Change["kind"], title: string, to: string, due_on: string | null = null, sure = true): Change => ({ kind, id: title, title, was: "", to, due_on, note: "", quote: "", sure });
    const phase = (name: string, status: string, start: string, end: string) => ({ name, status, start, end });
    const standing = {
      ...fresh().standing,
      done: ["Site photos", "Design phase"],
      schedule: { phases: [phase("Design", "done", "2026-12-01", "2026-12-14"), phase("Build", "in_progress", "2026-12-15", "2026-12-28"), phase("Launch", "planned", "2026-12-29", "2027-01-08")], at: 1, late: 0, end: "2027-01-08" },
      risks: ["Old phones", "Payroll in February"],
      open: [
        { who: "client" as const, title: "Send the cost codes", due_on: "2026-12-18" },
        { who: "client" as const, title: "Pick two foremen", due_on: "2026-12-21" },
        { who: "team" as const, title: "Fix the photo order", due_on: null },
      ],
      questions: 3,
    };
    const found: Found = {
      ...base,
      changes: [change("task", "Send the cost codes", "done"), change("task", "Pick two foremen", "moved", "2026-12-28"), change("ours", "Fix the photo order", "done", null, false), change("question", "Who approves hours?", "answered"), change("risk", "Old phones", "closed")],
      steps: [{ title: "Price the report", detail: "", owner: "team", due_on: "2026-12-23", quote: "", before: null }],
      questions: ["Which report first?"],
      risks: ["The build may slip"],
    };

    it("puts everything where it belongs now", () => {
      const now = afterMeeting(standing, found, false);
      expect(now.done.map((x) => x.title)).toEqual(["Send the cost codes", "Who approves hours?", "Old phones", "Site photos"]);
      expect(now.open.map((x) => [x.title, x.due_on, x.was, x.isNew])).toEqual([
        ["Price the report", "2026-12-23", null, true],
        ["Pick two foremen", "2026-12-28", "2026-12-21", false],
        ["Fix the photo order", null, null, false],
      ]);
      expect(now.questions).toBe(3);
      expect(now.risks).toEqual([{ title: "The build may slip", isNew: true }, { title: "Payroll in February", isNew: false }]);
    });

    it("counts what was unsure once it's been added", () => {
      expect(afterMeeting(standing, found, true).open.map((x) => x.title)).toEqual(["Price the report", "Pick two foremen"]);
    });

    it("writes the client a follow-up, and keeps our own work and the risks out of it", () => {
      const told = followUp({ ...found, standing, changes: [...found.changes, change("phase", "Build", "moved", "2027-01-04"), change("requirement", "Timesheets", "ready")] });
      expect(messageParts(told)).toEqual([
        { title: "Done", lines: ["Send the cost codes"], words: "" },
        { title: "Ready for you to try", lines: ["Timesheets"], words: "" },
        { title: "Decided", lines: ["Who approves hours?"], words: "" },
        { title: "Schedule", lines: ["Build now finishes Jan 4 (was Dec 28)", "Launch now finishes Jan 15 (was Jan 8)"], words: "" },
        { title: "What we need from you", lines: ["Pick two foremen, by Dec 28"], words: "" },
        { title: "Questions for you", lines: ["Which report first?"], words: "" },
      ]);
      const ours = followUp({ ...found, standing }, { ours: true });
      expect(ours).toMatch(/Done:\n- Send the cost codes\n- Fix the photo order/);
      expect(ours).toMatch(/What we're doing next:\n- Price the report, by Dec 23$/);
      expect(told + ours).not.toMatch(/may slip|Old phones|Payroll/);
    });

    it("reads a follow-up back into what happened, for the client's timeline", () => {
      const sent = followUp(
        {
          ...found,
          standing,
          changes: [...found.changes, change("phase", "Build", "moved", "2027-01-04"), change("requirement", "Timesheets", "ready"), { ...change("question", "Which days are you open?", "answered"), note: "Weekdays" }],
          features: [{ match: "", title: "Friday report", detail: "", priority: "should", description: "", done: [], quote: "", before: null }],
        },
        { ours: true },
      );
      const happened = readFollowUp(`Good to talk today.\n\n${sent}\n\nBudget:\n- Up to $9,500`);
      expect(happened.map((x) => [x.group, x.title, x.move, x.note])).toEqual([
        ["done", "Send the cost codes", "", ""],
        ["done", "Fix the photo order", "", ""],
        ["done", "Timesheets", "Ready to try", ""],
        ["changed", "Who approves hours?", "Decided", ""],
        ["changed", "Which days are you open?", "Answered", "Weekdays"],
        ["changed", "Build", "Now Jan 4", "Was Dec 28"],
        ["changed", "Launch", "Now Jan 15", "Was Jan 8"],
        ["changed", "Friday report", "Added", ""],
        ["theirs", "Pick two foremen, by Dec 28", "", ""],
      ]);
      // Reworded by hand, it still says something.
      expect(readFollowUp("Schedule:\n- Launch has started\n- We open in spring\n\nWhat's changing:\n- The logo").map((x) => [x.title, x.move])).toEqual([["Launch", "Started"], ["We open in spring", "Schedule"], ["The logo", "Changed"]]);
      expect(readFollowUp("Thanks for your time.")).toEqual([]);
    });

    it("says so when something we're waiting for is late", () => {
      expect(followUp({ ...found, standing, changes: [] })).toContain("- Send the cost codes (was due Dec 18)");
    });

    it("moves the phases after one that moved, and the finish with them", () => {
      const now = afterMeeting(standing, { ...found, changes: [change("phase", "Build", "moved", "2027-01-04")] }, false);
      expect(now.phases.map((x) => [x.name, x.state, x.end, x.was])).toEqual([
        ["Design", "done", "2026-12-14", null],
        ["Build", "now", "2027-01-04", "2026-12-28"],
        ["Launch", "next", "2027-01-15", "2027-01-08"],
      ]);
      expect([now.finish, now.moved, now.late]).toEqual(["2027-01-15", 7, 0]);
    });

    it("says how late the phase under way is", () => {
      expect(afterMeeting({ ...standing, on: "2026-12-31" }, { ...found, changes: [] }, false).late).toBe(3);
      expect(afterMeeting({ ...standing, on: "2026-12-31" }, { ...found, changes: [change("phase", "Build", "moved", "2027-01-04")] }, false).late).toBe(0);
    });
  });
});
