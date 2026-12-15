import { describe, expect, it } from "vitest";
import { complexityFactor, draftPlanFromTemplate, nextMonday, priceFor, roundHalf, scheduleTimeline } from "../../src/lib/planning";
import { emptyRequirements } from "../../src/lib/requirements";

describe("pricing", () => {
  it("rounds hours × rate to the nearest $50", () => {
    expect(priceFor(10, 10000)).toBe(100000);
    expect(priceFor(10.3, 10000)).toBe(105000);
    expect(priceFor(10.2, 10000)).toBe(100000);
    expect(priceFor(0, 10000)).toBe(0);
  });

  it("rounds weeks to halves with a floor of half a week", () => {
    expect(roundHalf(1.26)).toBe(1.5);
    expect(roundHalf(0.1)).toBe(0.5);
  });
});

describe("complexity", () => {
  it("is 1 for small scopes and capped at 2.5", () => {
    expect(complexityFactor(null)).toBe(1);
    const big = emptyRequirements();
    big.features = Array.from({ length: 60 }, (_, i) => ({ title: `F${i}`, detail: "", priority: "must" as const }));
    big.integrations = Array.from({ length: 10 }, (_, i) => `I${i}`);
    expect(complexityFactor(big)).toBe(2.5);
  });

  it("scales build phases and folds must-haves into deliverables", () => {
    const req = emptyRequirements();
    req.features = Array.from({ length: 9 }, (_, i) => ({ title: `Must ${i}`, detail: "", priority: "must" as const }));
    const base = draftPlanFromTemplate("web_app", null);
    const scaled = draftPlanFromTemplate("web_app", req);
    const baseBuild = base.find((p) => /build/i.test(p.name))!;
    const scaledBuild = scaled.find((p) => /build/i.test(p.name))!;
    expect(scaledBuild.hours).toBeGreaterThan(baseBuild.hours);
    expect(scaledBuild.deliverables[0]).toBe("Must 0");
    expect(scaledBuild.deliverables.length).toBeLessThanOrEqual(7);
    // Discovery is not a build phase and stays the same size.
    expect(scaled[0].hours).toBe(base[0].hours);
  });
});

describe("scheduleTimeline", () => {
  it("lays phases end to end in calendar days", () => {
    const t = scheduleTimeline(
      [
        { name: "Discovery", weeks: 1 },
        { name: "Build", weeks: 2.5 },
        { name: "Launch", weeks: 0.5 },
      ],
      "2027-01-04",
    );
    expect(t.totalDays).toBe(7 + 18 + 4);
    expect(t.phases[0]).toMatchObject({ start: "2027-01-04", end: "2027-01-10", offset: 0 });
    expect(t.phases[1].start).toBe("2027-01-11");
    expect(t.phases[2].end).toBe(t.end);
    const widths = t.phases.reduce((s, p) => s + p.width, 0);
    expect(widths).toBeCloseTo(1, 10);
  });

  it("finds the next Monday", () => {
    expect(nextMonday("2026-12-14")).toBe("2026-12-14"); // a Monday
    expect(nextMonday("2026-12-15")).toBe("2026-12-21");
    expect(nextMonday("2026-12-20")).toBe("2026-12-21"); // Sunday
  });
});
