import { describe, expect, it } from "vitest";
import { PORTFOLIO, PROOF, portfolioBySlug } from "../../src/content/portfolio";

describe("portfolio", () => {
  it("gives every project a short outcome headline", () => {
    for (const p of PORTFOLIO) {
      expect(p.outcome.length, p.slug).toBeGreaterThan(10);
      expect(p.outcome.length, p.slug).toBeLessThanOrEqual(60);
      expect(p.outcome.endsWith("."), p.slug).toBe(false);
    }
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
