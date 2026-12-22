import { describe, expect, it } from "vitest";
import { BUSINESSES, NEED_MAX, NEED_SETS, TALK, foldNeeds, needSetsFor, needValue, needsFor, type NeedKey } from "../../src/content/needs";
import { extractRequirementsHeuristic, projectTypes, typeNames } from "../../src/lib/requirements";

const KEYS = Object.keys(NEED_SETS) as NeedKey[];

describe("answers to choose from", () => {
  it("fill the screen for every kind of project and business, with no repeats", () => {
    for (const key of KEYS)
      for (const b of [undefined, ...BUSINESSES.map((x) => x.key)]) {
        const list = needsFor(key, b);
        expect(list, `${key} ${b}`).toHaveLength(NEED_MAX.one);
        expect(new Set(list).size, `${key} ${b}`).toBe(list.length);
      }
  });

  it("are short, and only replace an everyday answer that exists", () => {
    for (const key of KEYS) {
      const { all, by } = NEED_SETS[key];
      const own = Object.values(by).flat();
      for (const n of own) if (typeof n !== "string") expect(all, `${key}: ${n[0]}`).toContain(n[1]);
      for (const text of [...all, ...own.map((n) => (typeof n === "string" ? n : n[0]))]) {
        expect(text.length, text).toBeLessThanOrEqual(33);
        expect(text, text).not.toMatch(/[|\n]/);
      }
    }
  });

  it("show each business its own answers first", () => {
    expect(needsFor("web_app", "construction")).toContain("Subcontractor paperwork");
    expect(needsFor("web_app", "restaurant")).not.toContain("Subcontractor paperwork");
    expect(needsFor("website", "restaurant", NEED_MAX.several).slice(0, 2)).toEqual(["Online orders", "Reservations"]);
    expect(needSetsFor([])).toEqual(["general"]);
    expect(needSetsFor(["other"])).toEqual(["general"]);
    expect(needSetsFor(["website", "other"])).toEqual(["website"]);
  });
});

describe("what the form sends", () => {
  it("keeps every kind of project chosen and says which answer belongs to which", () => {
    const out = foldNeeds({
      type: "website,dashboard,unsure",
      business: "restaurant",
      need: [needValue("website", "Online orders"), needValue("dashboard", "Food costs"), "website|<b>made up</b>", "nope|Food costs"].join("\n"),
      details: "",
    });
    expect(out).toEqual({ type: "website,dashboard", business: "Restaurant", needs: "Website: Online orders\nDashboard: Food costs", details: "" });
  });

  it("counts asking to talk as an answer", () => {
    expect(foldNeeds({ type: "website", need: needValue("talk", TALK) })).toMatchObject({ needs: "", details: `${TALK}.` });
  });

  it("names a project after what they chose", () => {
    expect(typeNames(projectTypes("website"))).toBe("Website");
    expect(typeNames(projectTypes("web_app,dashboard,web_app"))).toBe("Web app and Dashboard");
    expect(typeNames(projectTypes("web_app,website,ai_tool"))).toBe("Web app and 2 more");
    expect(projectTypes("toString,__proto__")).toEqual([]);
  });

  it("puts ticked answers first in the requirements", () => {
    const req = extractRequirementsHeuristic("Staff must log in to see the schedule.", ["Online orders", "Reservations"]);
    expect(req.features.slice(0, 2)).toMatchObject([
      { title: "Online orders", detail: "", priority: "must" },
      { title: "Reservations", detail: "", priority: "must" },
    ]);
    expect(req.features.length).toBeGreaterThan(2);
  });
});
