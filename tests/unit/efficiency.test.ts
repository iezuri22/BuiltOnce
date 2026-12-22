import { describe, expect, it } from "vitest";
import { PLAY_GROUPS, PLAYS, playByKey, suggestPlay } from "../../src/content/efficiency";
import { PORTFOLIO } from "../../src/content/portfolio";
import { templateDraft } from "../../src/lib/marketing";
import { isProjectType } from "../../src/lib/requirements";
import { DEFAULT_SETTINGS } from "../../src/lib/settings";

describe("efficiency plays", () => {
  it("a play that names a proof project points at a real one", () => {
    const slugs = new Set(PORTFOLIO.map((p) => p.slug));
    for (const play of PLAYS) if (play.proof) expect(slugs.has(play.proof), play.key).toBe(true);
    expect(PLAYS.filter((p) => p.proof).length).toBeGreaterThan(PLAYS.length / 2);
  });

  it("covers every part of the business", () => {
    for (const g of PLAY_GROUPS) expect(PLAYS.filter((p) => p.group === g.key).length, g.key).toBeGreaterThanOrEqual(2);
  });

  it("each play says the problem in a short plain sentence, and a project type that fixes it", () => {
    for (const play of PLAYS) {
      expect(play.problem.split(" ").length, play.key).toBeGreaterThanOrEqual(4);
      expect(play.problem.split(" ").length, play.key).toBeLessThanOrEqual(9);
      expect(play.after.split(" ").length, play.key).toBeLessThanOrEqual(11);
      expect(isProjectType(play.service), play.key).toBe(true);
    }
  });

  it("every project says what problem it solved", () => {
    for (const item of PORTFOLIO) expect(item.pain.length, item.slug).toBeGreaterThan(0);
    expect(PORTFOLIO.some((p) => !p.everyday)).toBe(true);
  });

  it("keys are unique", () => {
    expect(new Set(PLAYS.map((p) => p.key)).size).toBe(PLAYS.length);
  });

  it("matches a prospect to the most relevant play", () => {
    expect(suggestPlay("Still uses PDF forms and paper signatures for client intake").key).toBe("intake");
    expect(suggestPlay("Their reps visit hospitals to build referrals").key).toBe("referrals");
    expect(suggestPlay("Builds weekly reports for funders in Excel").key).toBe("reporting");
    expect(suggestPlay("Bills every visit and re-types invoices into QuickBooks").key).toBe("billing");
    expect(suggestPlay("Shifts are covered by group text and call-outs leave gaps").key).toBe("shifts");
    expect(suggestPlay("Timesheets are on paper and payroll takes a whole day").key).toBe("timesheets");
  });

  it("pitches a platform they own when nothing matches", () => {
    expect(suggestPlay("").key).toBe("outgrown");
    expect(suggestPlay("Met at a conference, wants to talk").key).toBe("outgrown");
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
