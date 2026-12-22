import { describe, expect, it } from "vitest";
import { seesBilling } from "../../src/lib/accounts";
import type { ClientOverview, RequestRow } from "../../src/lib/portal";
import { type ProjectTask, approval, isBuildStatus, isHealth } from "../../src/lib/progress";
import { type Requirements, countChanges, emptyRequirements, newFeature, requirementChanges, withIds } from "../../src/lib/requirements";
import { excerpt } from "../../src/lib/search";
import { type LibraryFile, type ProjectItem, type ProjectMessage, type ProjectWaiting, type StoredFile, libraryHref, readPin } from "../../src/lib/workspace";
import { countTodos, todoList } from "../../src/views/portal-todo";
import { numberPins } from "../../src/views/screens";

const brief = (): Requirements => ({ ...emptyRequirements(), summary: "Online booking", features: withIds([newFeature("Booking", "Pick a time", "must"), newFeature("Reports", "", "could")]) });

describe("what changed in the requirements", () => {
  const before = brief();
  const [booking, reports] = before.features as [Requirements["features"][number], Requirements["features"][number]];

  it("finds what's new, edited and gone", () => {
    const added = { ...newFeature("Reminders", "", "should"), id: "reminders" };
    const c = requirementChanges({ ...before, features: [{ ...booking, done: ["The office sees it"] }, added] }, before);
    expect([...c.added]).toEqual([added.id]);
    expect([...c.changed]).toEqual([booking.id]);
    expect(c.removed).toEqual(["Reports"]);
    expect(countChanges(c)).toBe(3);
  });

  it("counts the summary as one change", () => {
    expect(countChanges(requirementChanges({ ...before, summary: "New", goals: ["Fewer calls"] }, before))).toBe(1);
  });

  it("leaves out their order and the open questions", () => {
    expect(countChanges(requirementChanges({ ...before, features: [reports, booking], questions: ["Which days?"], risks: ["Old data"] }, before))).toBe(0);
  });
});

describe("approving the requirements", () => {
  const before = brief();
  const at = { requirements_shared_at: "2026-01-02T00:00:00Z", requirements_approved_at: null, requirements_approved_by: null };
  const was = { requirements_approved_at: "2026-01-01T00:00:00Z", requirements_approved_by: "Dana" };

  it("waits for a yes once they're shared, while there's work to do", () => {
    const p = { ...at, status: "active", shared_requirements_json: JSON.stringify(before), approved_requirements_json: null } as Parameters<typeof approval>[0];
    expect(approval(p)).toEqual({ waiting: true, changes: null, at: null, by: null });
    expect(approval({ ...p, status: "completed" as typeof p.status }).waiting).toBe(false);
    expect(approval({ ...p, shared_requirements_json: null }).waiting).toBe(false);
  });

  it("asks again only when something they agreed to is different", () => {
    const p = { ...at, ...was, status: "active", approved_requirements_json: JSON.stringify(before) } as Parameters<typeof approval>[0];
    expect(approval({ ...p, shared_requirements_json: JSON.stringify({ ...before, questions: ["Which days?"] }) })).toEqual({ waiting: false, changes: null, at: "2026-01-01T00:00:00Z", by: "Dana" });
    const next = approval({ ...p, shared_requirements_json: JSON.stringify({ ...before, summary: "Booking and reports" }) });
    expect(next).toMatchObject({ waiting: true, by: "Dana", changes: { brief: true } });
  });

  it("knows its own words only", () => {
    expect([isHealth("on_track"), isHealth("constructor"), isBuildStatus("ready"), isBuildStatus("toString"), isBuildStatus(undefined)]).toEqual([true, false, true, false, false]);
  });
});

const file = (id: string, more: Partial<StoredFile> = {}) => ({ id, project_id: "p1", type: "image/png", name: `${id}.png`, ...more }) as StoredFile;

describe("comments on a spot", () => {
  const item = { files: [file("f1"), file("f2", { type: "application/pdf" })] } as ProjectItem;

  it("takes a spot inside one of its screens", () => {
    expect(readPin({ pin_file: "f1", pin_x: "0.25004", pin_y: "1" }, item)).toEqual({ file: "f1", x: 0.25, y: 1 });
  });

  it("refuses anywhere else", () => {
    for (const bad of [{}, { pin_file: "f1" }, { pin_file: "f1", pin_x: "", pin_y: "" }, { pin_file: "f1", pin_x: "1.2", pin_y: "0" }, { pin_file: "f1", pin_x: "-1", pin_y: "0" }, { pin_file: "f1", pin_x: "x", pin_y: "0" }, { pin_file: "f2", pin_x: "0", pin_y: "0" }, { pin_file: "f9", pin_x: "0", pin_y: "0" }]) expect(readPin(bad, item)).toBeNull();
  });

  it("numbers them in the order they were left, for the version being looked at", () => {
    const m = (id: number, pin: string | null) => ({ id, pin_file_id: pin }) as ProjectMessage;
    expect(numberPins([m(1, "old"), m(2, "f1"), m(3, null), m(4, "f1")], [file("f1")]).map(({ m, n }) => [m.id, n])).toEqual([[2, 1], [4, 2]]);
  });
});

describe("where a file is", () => {
  it("links to what it's on", () => {
    const on = (kind: LibraryFile["on"]["kind"], id = "x1") => libraryHref({ project_id: "p1", on: { kind, id } } as LibraryFile);
    expect([on("message", ""), on("message", "req:ab"), on("request"), on("mockup"), on("requirement"), on("project")]).toEqual([
      "/portal/projects/p1/messages",
      "/portal/projects/p1/about?topic=req%3Aab",
      "/portal/requests/x1",
      "/portal/projects/p1/mockups/x1",
      "/portal/projects/p1/requirements/x1",
      "/portal/projects/p1/files",
    ]);
  });
});

describe("search", () => {
  it("shows the words around a match, without markdown", () => {
    expect(excerpt("**Families** pick a time", ["time"])).toBe("Families pick a time");
    const long = excerpt(`${"word ".repeat(60)}invoice ${"more ".repeat(60)}`, ["invoice"])!;
    expect(long).toMatch(/^… .*invoice.* …$/);
    expect(long.length).toBeLessThan(160);
    expect(excerpt("Nothing here", ["invoice"])).toBeNull();
    expect(excerpt(null, ["invoice"])).toBeNull();
  });
});

describe("who sees billing", () => {
  it("owners always do, others when they're allowed", () => {
    expect([seesBilling({ role: "owner", billing: 0 }), seesBilling({ role: "member", billing: 1 }), seesBilling({ role: "member", billing: 0 })]).toEqual([true, true, false]);
  });
});

describe("the to-do list", () => {
  const waiting = (more: Partial<ProjectWaiting> = {}): ProjectWaiting => ({ project_id: "p1", project_name: "Bright Path — Booking", messages: 0, last_message: null, mockups: 0, mockup: null, tasks: 0, approve: 0, ready: 0, updates: 0, ...more });
  const task = { id: "t1", project_id: "p1", project_name: "Bright Path — Booking", title: "Send the logo", detail: null, due_on: "2026-01-05", done_at: null } as ProjectTask & { project_name: string };
  const invoice = { id: "i1", project_id: "p2", project_name: "Bright Path — Website", number: "INV-1", token: "tok", description: "Bright Path — Website — Design", due_date: "2026-01-01", amount_cents: 50000, kind: "phase" };
  const base = { org: "Bright Path", today: "2026-01-10", requests: [] as RequestRow[] };
  const money = { invoices: [invoice], proposals: [], plans: [] } as unknown as Pick<ClientOverview, "invoices" | "proposals" | "plans">;

  it("gathers everything that's waiting, and marks what's late", () => {
    const all = todoList({ ...base, waiting: [waiting({ approve: 1, mockups: 1, mockup: "Home page", messages: 2, last_message: "Hello" })], tasks: [task], money });
    expect(all.map((t) => t.kind[0])).toEqual(["invoice", "to-do", "approval", "mockup", "message"]);
    expect(all[0]).toMatchObject({ href: "/i/tok", title: "Design", amount: "$500", late: true });
    expect(all.find((t) => t.title === "Send the logo")?.late).toBe(true);
  });

  it("keeps bills from people who don't see them, and to one project when asked", () => {
    expect(todoList({ ...base, waiting: [], tasks: [task] })).toHaveLength(1);
    expect(todoList({ ...base, waiting: [], tasks: [task], money, inside: "p1" }).map((t) => t.title)).toEqual(["Send the logo"]);
  });

  it("counts them in a line, short when there's a lot", () => {
    const t = (one: string, n = 1) => Array.from({ length: n }, () => ({ kind: [one, `${one}s`] })) as unknown as Parameters<typeof countTodos>[0];
    expect(countTodos([...t("invoice"), ...t("mockup", 2)])).toBe("1 invoice, 2 mockups");
    expect(countTodos([...t("invoice"), ...t("mockup", 2), ...t("task"), ...t("message", 3)])).toBe("1 invoice, 2 mockups and 4 more");
  });
});
