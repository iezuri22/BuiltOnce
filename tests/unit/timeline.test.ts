import { describe, expect, it } from "vitest";
import { type Happening, type PhaseInfo, type Timeline, type TimelineMeeting, byPhase, byWeek, daysLater, phaseOn, span } from "../../src/lib/timeline";
import { inOrder } from "../../src/views/timeline-list";

const TODAY = "2026-12-23"; // a Wednesday
const phase = (name: string, status: string, start: string | null, end: string | null): PhaseInfo => ({ id: name.toLowerCase(), name, status, about: "", includes: [], start, end, invoice: null });
const meeting = (id: string, on: string): TimelineMeeting => ({ id, title: id, kind: "meeting", on, waiting: false, lead: "", steps: [], risks: [], text: "", shared: false });
const did = (title: string, on: string, group: Happening["group"] = "done"): Happening => ({ on, group, title, look: title, what: "", move: "", note: "", days: 0, quote: "", meeting: null });
const PHASES = [phase("Discovery", "done", "2026-11-16", "2026-11-22"), phase("Build", "in_progress", "2026-11-23", "2026-12-20"), phase("Launch", "planned", "2026-12-21", "2027-01-08")];
const t = (over: Partial<Timeline> = {}): Timeline => ({ base: "/admin/projects/p", meetings: [], happened: [], late: [], updates: [], phases: PHASES, ...over });

describe("a project's timeline", () => {
  it("puts each day in a phase, and keeps a late one open", () => {
    const names = ["2026-11-10", "2026-11-16", "2026-11-22", "2026-11-23", TODAY].map((day) => PHASES[phaseOn(PHASES, day)]?.name ?? "before");
    // Launch was meant to start on the 21st, but the build isn't finished.
    expect(names).toEqual(["before", "Discovery", "Discovery", "Build", "Build"]);
    expect(PHASES.length - 1).toBe(phaseOn(PHASES.map((x) => ({ ...x, status: "done" })), "2027-02-01"));
    expect(phaseOn([phase("Build", "planned", null, null)], TODAY)).toBe(-1);
  });

  it("goes week by week, latest first, with quiet weeks put together", () => {
    const weeks = byWeek(t({ meetings: [meeting("Second", "2026-12-22"), meeting("First", "2026-11-18")], happened: [did("Photos", "2026-12-14"), did("New date", "2026-12-20", "changed")] }), TODAY);
    expect(weeks.map((x) => [x.title, x.meetings.length, x.done.length, x.changed.length, x.quiet, x.phases])).toEqual([
      ["This week", 1, 0, 0, 0, ["Build"]],
      ["Last week", 0, 1, 1, 0, ["Build"]],
      ["3 quiet weeks", 0, 0, 0, 3, ["Build"]],
      ["Nov 16 to 22", 1, 0, 0, 0, ["Discovery"]],
    ]);
    expect([weeks[2]!.from, weeks[2]!.to]).toEqual(["2026-11-23", "2026-12-13"]);
    expect(byWeek(t(), TODAY).map((x) => [x.title, x.quiet])).toEqual([["This week", 1]]);
  });

  it("goes phase by phase in order, with what came before the work on top", () => {
    const steps = byPhase(t({ meetings: [meeting("Kickoff", "2026-11-02"), meeting("Weekly", TODAY)], happened: [did("Discovery phase", "2026-11-20"), did("Photos", "2026-12-01")] }));
    expect(steps.map((x) => [x.title, x.meetings.map((m) => m.title), x.done.map((d) => d.title)])).toEqual([
      ["Before the work began", ["Kickoff"], []],
      // Its own card says it's done.
      ["Discovery", [], []],
      ["Build", ["Weekly"], ["Photos"]],
      ["Launch", [], []],
    ]);
    expect(byPhase(t({ phases: [phase("Build", "planned", null, null)] }))).toEqual([]);
  });

  it("puts what's late in the week and the phase it is now, and gives a week its update", () => {
    const late = [{ ...did("Send the logo", "2026-12-18", "done"), group: "late" as const, days: 5 }];
    const updates = [{ id: "u", on: "2026-12-11", health: "delayed" as const, summary: "Sign-in took longer than planned." }];
    const weeks = byWeek(t({ late, updates }), TODAY);
    expect(weeks.map((x) => [x.title, x.late.length, x.update?.health, x.quiet])).toEqual([
      ["This week", 1, undefined, 0],
      ["Last week", 0, undefined, 1],
      ["Dec 7 to 13", 0, "delayed", 0],
    ]);
    const steps = byPhase(t({ late, happened: [{ ...did("Discovery phase", "2026-11-24"), days: 2 }] }), TODAY);
    // Discovery finished two days after its date, and the build is three past its own.
    expect(steps.map((x) => [x.title, x.late.length, x.days])).toEqual([["Discovery", 0, 2], ["Build", 1, 3], ["Launch", 0, 0]]);
    expect(steps.flatMap((x) => x.done)).toEqual([]);
  });

  it("lists a week with what's late on top, then the latest day first", () => {
    const line = (kind: "late" | "met" | "done" | "changed", on: string) => ({ kind, on, title: `${kind} ${on.slice(-2)}`, note: "" });
    const week = [line("done", "2026-12-14"), line("changed", "2026-12-15"), line("met", "2026-12-15"), line("late", "2026-12-21"), line("done", "2026-12-17"), line("late", "2026-12-18")];
    expect(week.sort(inOrder).map((x) => x.title)).toEqual(["late 18", "late 21", "done 17", "met 15", "changed 15", "done 14"]);
  });

  it("counts how far a date moved", () => {
    expect([daysLater("by Dec 18", "Dec 28"), daysLater("Was Jan 8", "Now Jan 20"), daysLater("Dec 28", "Jan 4"), daysLater("Jan 4", "Dec 28"), daysLater("", "Jan 4")]).toEqual([10, 12, 7, -7, 0]);
  });

  it("says a stretch of days in as few words as it can", () => {
    expect([span("2026-12-14", "2026-12-20"), span("2026-12-28", "2027-01-03"), span("2026-12-14", "2026-12-14")]).toEqual(["Dec 14 to 20", "Dec 28 to Jan 3", "Dec 14"]);
  });
});
