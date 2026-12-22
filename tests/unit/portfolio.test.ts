import { describe, expect, it } from "vitest";
import { GOALS, PORTFOLIO, PROOF, portfolioBySlug } from "../../src/content/portfolio";

describe("portfolio", () => {
  it("gives every project a short outcome headline", () => {
    for (const p of PORTFOLIO) {
      expect(p.outcome.length, p.slug).toBeGreaterThan(10);
      expect(p.outcome.length, p.slug).toBeLessThanOrEqual(60);
      expect(p.outcome.endsWith("."), p.slug).toBe(false);
    }
  });

  it("says what people can do with each project, in one plain sentence", () => {
    const technical = /\b(API|OCR|codebase|serverless|Postgres|React|Next\.js|TypeScript|Supabase|proxy|backend|scoped|vector|DOM)\b/i;
    for (const p of PORTFOLIO) {
      expect(p.now.endsWith("."), p.slug).toBe(true);
      expect(p.now.split(" ").length, p.slug).toBeLessThanOrEqual(16);
      for (const text of [p.now, p.solution, ...p.features]) expect(text, p.slug).not.toMatch(technical);
    }
  });

  it("sorts every business project under something an owner wants", () => {
    for (const p of PORTFOLIO) expect(p.helps.length > 0, p.slug).toBe(!p.everyday);
    for (const g of GOALS) expect(PORTFOLIO.filter((p) => p.helps.includes(g.key)).length, g.key).toBeGreaterThanOrEqual(2);
  });

  it("only uses proof numbers that come from a project's own numbers", () => {
    for (const p of PROOF) {
      const item = portfolioBySlug(p.slug);
      expect(item, p.slug).toBeDefined();
      expect(item?.numbers ?? [], p.source).toContain(p.source);
      expect(p.source.startsWith(p.value), p.source).toBe(true);
    }
  });
});
