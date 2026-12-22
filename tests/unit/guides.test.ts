import { describe, expect, it } from "vitest";
import { GUIDES, guideBySlug, readingMinutes } from "../../src/content/guides";
import { CHECKUP } from "../../src/content/checkup";
import { portfolioBySlug } from "../../src/content/portfolio";
import { isProjectType, projectTypes } from "../../src/lib/requirements";
import { FEATURED } from "../../src/views/work-feature";

describe("guides", () => {
  it("have their own addresses and a summary", () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    for (const g of GUIDES) {
      expect(g.slug).toMatch(/^[a-z0-9-]+$/);
      expect(g.summary.length, g.slug).toBeGreaterThan(10);
      expect(guideBySlug(g.slug)).toBe(g);
      expect(readingMinutes(g.body)).toBeGreaterThan(0);
    }
  });

  it("only link to project types the start form knows", () => {
    for (const g of GUIDES) for (const m of g.body.matchAll(/\/start\?type=(\w+)/g)) expect(isProjectType(m[1]), `${g.slug}: ${m[1]}`).toBe(true);
  });
});

describe("featured projects", () => {
  it("quote a figure from the project itself and have a real screenshot", () => {
    for (const f of FEATURED) {
      const item = portfolioBySlug(f.slug);
      expect(item?.numbers, f.slug).toContain(f.source);
      expect(item?.shots?.length, f.slug).toBeGreaterThan(0);
    }
  });
});

describe("the check-up", () => {
  it("sends every part of the business to a real guide and a real kind of project", () => {
    expect(new Set(CHECKUP.map((a) => a.guide)).size).toBe(CHECKUP.length);
    for (const a of CHECKUP) {
      expect(guideBySlug(a.guide), a.key).toBeDefined();
      expect(projectTypes(a.type), a.key).toHaveLength(a.type.split(",").length);
    }
  });
});
