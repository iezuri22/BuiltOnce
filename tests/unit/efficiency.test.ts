import { describe, expect, it } from "vitest";
import { HELPS, PLAY_GROUPS, PLAYS, playByKey, suggestPlay } from "../../src/content/efficiency";
import { HELP_ART_KEYS } from "../../src/routes/help-art";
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

  it("covers every part of the business, and each way we help on the home page draws on real plays", () => {
    for (const g of PLAY_GROUPS) expect(PLAYS.filter((p) => p.group === g.key).length, g.key).toBeGreaterThanOrEqual(2);
    expect(HELPS).toHaveLength(6);
    for (const h of HELPS) {
      expect(isProjectType(h.service), h.key).toBe(true);
      expect(h.plays.length, h.key).toBeGreaterThan(0);
      for (const k of h.plays) expect(playByKey(k), `${h.key}: ${k}`).toBeDefined();
      expect(h.title.split(" ").length, h.key).toBeLessThanOrEqual(6);
      expect(HELP_ART_KEYS, `${h.key} has a before and after drawn`).toContain(h.key);
    }
  });

  it("each play names the problem and a project type that fixes it", () => {
    for (const play of PLAYS) {
      expect(play.problem.split(" ").length, play.key).toBeLessThanOrEqual(4);
      expect(play.after.split(" ").length, play.key).toBeLessThanOrEqual(8);
      expect(isProjectType(play.service), play.key).toBe(true);
    }
  });

  it("every project says what problem it solved", () => {
    for (const item of PORTFOLIO) expect(item.pain.length, item.slug).toBeGreaterThan(0);
    expect(PORTFOLIO.some((p) => !p.everyday)).toBe(true);
  });

  it("keys are unique", () => {
    expect(new Set(PLAYS.map((p) => p.key)).size).toBe(PLAYS.length);
    expect(new Set(HELPS.map((h) => h.key)).size).toBe(HELPS.length);
  });

  it("matches a prospect to the most relevant play", () => {
    expect(suggestPlay("Still uses PDF forms and paper signatures for client intake").key).toBe("intake");
    expect(suggestPlay("Their reps visit hospitals to build referrals").key).toBe("referrals");
    expect(suggestPlay("Builds weekly reports for funders in Excel").key).toBe("reporting");
    expect(suggestPlay("Bills every visit and re-types invoices into QuickBooks").key).toBe("billing");
    expect(suggestPlay("Shifts are covered by group text and call-outs leave gaps").key).toBe("shifts");
    expect(suggestPlay("Timesheets are on paper and payroll takes a whole day").key).toBe("timesheets");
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
