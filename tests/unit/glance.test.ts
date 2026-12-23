import { describe, expect, it } from "vitest";
import { type OpenItems, byNeed, glance, nothingOpen } from "../../src/lib/glance";
import type { PipelineProject } from "../../src/lib/pipeline";
import { roadmap } from "../../src/lib/portal";
import type { Phase } from "../../src/lib/types";
import { howLong } from "../../src/views/plan";

const TODAY = "2026-12-22";
const phase = (name: string, weeks: number, status: Phase["status"]): Phase => ({ id: name.toLowerCase(), project_id: "p", position: 0, name, description: null, deliverables: null, weeks, hours: 8, price_cents: 0, status });
const project = (start: string | null, phases: Phase[], more: Partial<PipelineProject> = {}) =>
  ({ id: "p", name: "Crew app", status: "active", client_name: "Maria Chen", start_date: start, phases, plan: start && phases.length ? roadmap(phases, start, TODAY) : null, quote: null, open_invoices: 0, care: 0, ...more }) as PipelineProject;
const open = (more: Partial<OpenItems> = {}): OpenItems => ({ ...nothingOpen(), ...more });
const task = (side: "team" | "client", title: string, due_on: string | null) => ({ id: title, side, title, due_on });

describe("how a project is going", () => {
  const onTime = project("2026-12-07", [phase("Design", 1, "done"), phase("Build", 4, "in_progress"), phase("Launch", 1, "planned")]);

  it("is on track when nothing is late", () => {
    const g = glance(onTime, open({ tasks: [task("team", "Connect the card reader", "2026-12-24")] }), TODAY);
    expect([g.health, g.why, g.phase]).toEqual(["on_track", "", { name: "Build", end: "2027-01-10", late: false, started: true }]);
  });

  it("is at risk with something late, on either side", () => {
    const g = glance(onTime, open({ tasks: [task("client", "Send the menu", "2026-12-20"), task("team", "Price list", "2026-12-21")] }), TODAY);
    expect([g.health, g.why]).toEqual(["at_risk", "2 late"]);
  });

  it("is delayed once the phase is past its date, and says which", () => {
    const g = glance(project("2026-11-02", [phase("Design", 2, "done"), phase("Build", 4, "in_progress")]), open(), TODAY);
    expect([g.health, g.why]).toEqual(["delayed", "Build was due Dec 13"]);
    expect(g.ours[0]).toMatchObject({ title: "Finish Build", due: "2026-12-13", late: true });
  });

  it("takes a recent update's word for it, and not an old one's", () => {
    const update = { id: "u", health: "delayed" as const, summary: "Launch moves to January.", on: "2026-12-17" };
    expect(glance(onTime, open({ update }), TODAY)).toMatchObject({ health: "delayed", why: "From the Dec 17 update" });
    expect(glance(onTime, open({ update: { ...update, on: "2026-11-20" } }), TODAY).health).toBe("on_track");
  });

  it("isn't judged before work starts", () => {
    const g = glance(project(null, [], { status: "inquiry" }), open(), TODAY);
    expect([g.health, g.phase, g.ours.map((m) => m.title)]).toEqual([null, null, ["Add a meeting"]]);
  });
});

describe("whose move it is", () => {
  const p = project("2026-12-07", [phase("Build", 6, "in_progress")]);

  it("puts late first, then what can be done now, then by date", () => {
    const g = glance(p, open({ unread: "Maria Chen", updateDue: true, tasks: [task("team", "Later", "2027-01-05"), task("team", "Sooner", "2026-12-23"), task("team", "Someday", null), task("team", "Overdue", "2026-12-19")] }), TODAY);
    expect(g.ours.map((m) => m.title)).toEqual(["Overdue", "Reply to Maria Chen", "Sooner", "Later", "Someday", "Post a weekly update"]);
    expect(g.theirs).toEqual([]);
  });

  it("counts bills, quotes and reviews as the client's", () => {
    const g = glance(p, open({ invoices: [{ number: "INV-1", amount_cents: 900_000, due_date: "2026-12-10" }], mockups: ["Schedule"], approve: true, ready: 2 }), TODAY);
    expect(g.theirs.map((m) => m.title)).toEqual(["Pay INV-1, $9,000", "Approve the requirements", "Review the Schedule mockup", "Try 2 finished features"]);
  });

  it("asks for the next phase to start when nothing is under way", () => {
    const g = glance(project("2026-12-14", [phase("Discovery", 1, "done"), phase("Design", 2, "planned")]), open(), TODAY);
    expect(g.ours[0]).toMatchObject({ title: "Start Design", due: "2026-12-21", late: true });
    expect(g.phase).toMatchObject({ name: "Design", started: false });
  });

  it("asks for what the plan is missing", () => {
    expect(glance(project(null, []), open(), TODAY).ours[0]!.title).toBe("Add the plan");
    expect(glance(project(null, [phase("Build", 1, "planned")]), open(), TODAY).ours[0]!.title).toBe("Set a start date");
  });
});

it("lists the ones in trouble first, then the first to finish", () => {
  const soon = glance(project("2026-12-14", [phase("Soon", 2, "in_progress")], { id: "soon" }), open(), TODAY);
  const later = glance(project("2026-12-14", [phase("Later", 6, "in_progress")], { id: "later" }), open(), TODAY);
  const late = glance(project("2026-11-02", [phase("Late", 2, "in_progress")], { id: "late" }), open(), TODAY);
  const lead = glance(project(null, [], { id: "lead", status: "inquiry" }), open(), TODAY);
  expect([lead, later, soon, late].sort(byNeed).map((g) => g.project.id)).toEqual(["late", "soon", "later", "lead"]);
});

it("says how long a phase is the way people do", () => {
  expect([7, 21, 18, 1, 65, 63].map(howLong)).toEqual(["1 week", "3 weeks", "18 days", "1 day", "About 9 weeks", "9 weeks"]);
});
