import { describe, expect, it } from "vitest";
import { PLAYS, playByKey, suggestPlay } from "../../src/content/efficiency";
import { PORTFOLIO } from "../../src/content/portfolio";
import { templateDraft } from "../../src/lib/marketing";
import { isProjectType } from "../../src/lib/requirements";
import { DEFAULT_SETTINGS } from "../../src/lib/settings";

describe("efficiency plays", () => {
  it("each play points at a real portfolio project", () => {
    const slugs = new Set(PORTFOLIO.map((p) => p.slug));
    for (const play of PLAYS) expect(slugs.has(play.proof), play.key).toBe(true);
  });

  it("each play names the problem and a project type that fixes it", () => {
    for (const play of PLAYS) {
      expect(play.problem.split(" ").length, play.key).toBeLessThanOrEqual(4);
      expect(play.chore.length, play.key).toBeGreaterThan(0);
      expect(isProjectType(play.service), play.key).toBe(true);
    }
  });

  it("every project says what problem it solved", () => {
    for (const item of PORTFOLIO) expect(item.pain.length, item.slug).toBeGreaterThan(0);
    expect(PORTFOLIO.some((p) => !p.everyday)).toBe(true);
  });

  it("keys are unique and the home page shows six", () => {
    expect(new Set(PLAYS.map((p) => p.key)).size).toBe(PLAYS.length);
    expect(PLAYS.filter((p) => p.featured)).toHaveLength(6);
  });

  it("matches a prospect to the most relevant play", () => {
    expect(suggestPlay("Still uses PDF forms and paper signatures for client intake").key).toBe("intake");
    expect(suggestPlay("Their reps visit hospitals to build referrals").key).toBe("referrals");
    expect(suggestPlay("Builds weekly reports for funders in Excel").key).toBe("reporting");
    expect(suggestPlay("Bills every visit and re-types invoices into QuickBooks").key).toBe("billing");
  });

  it("matches whole words only", () => {
    // "platform" and "information" contain "form" but say nothing about forms.
    expect(suggestPlay("Information platform for weekly status updates").key).toBe("status");
  });

  it("outreach templates lead with the play's pitch", () => {
    const play = playByKey("intake")!;
    const draft = templateDraft(
      "outreach",
      { name: "VitalTouch Operations Platform", angle: play.pitch, prospectName: "Dana Whitfield", prospectCompany: "Bright Path" },
      DEFAULT_SETTINGS,
    );
    expect(draft.body).toContain("your intake forms could fill in your records");
    expect(draft.body).toContain("VitalTouch Operations Platform");
  });
});
