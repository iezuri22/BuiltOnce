import { describe, expect, it } from "vitest";
import {
  emptyRequirements,
  extractRequirementsHeuristic,
  featuresFromText,
  featuresToText,
  guessProjectType,
  keepDetails,
  newFeature,
  parseStoredRequirements,
  requirementsToMarkdown,
  withIds,
} from "../../src/lib/requirements";

const NOTES = `Kickoff call with Dana, Bright Path Home Care.
They need an online booking form so families can request a visit.
Staff must be able to log in and see the schedule.
We would like text reminders through Twilio the day before.
Eventually a client portal for invoices would be nice to have.
Goal: reduce phone calls to the office by half.
Budget: around $8,000.
Deadline: launch by March.
Concern: the old scheduling system is slow and the data migration is unclear.
Do they want Spanish translations?`;

describe("extractRequirementsHeuristic", () => {
  const req = extractRequirementsHeuristic(NOTES);

  it("sorts sentences into features with priorities", () => {
    const titles = req.features.map((f) => `${f.priority}:${f.title}`);
    expect(titles.some((t) => t.startsWith("must:") && /booking form/i.test(t))).toBe(true);
    expect(titles.some((t) => t.startsWith("must:") && /log in/i.test(t))).toBe(true);
    expect(titles.some((t) => t.startsWith("should:") && /text reminders/i.test(t))).toBe(true);
    expect(titles.some((t) => t.startsWith("could:") && /portal/i.test(t))).toBe(true);
  });

  it("finds goals, constraints, risks, questions, users and integrations", () => {
    expect(req.goals.join(" ")).toMatch(/reduce phone calls/i);
    expect(req.constraints.join(" ")).toMatch(/\$8,000/);
    expect(req.constraints.join(" ")).toMatch(/March/);
    expect(req.risks.join(" ")).toMatch(/migration/i);
    expect(req.questions.join(" ")).toMatch(/Spanish/);
    expect(req.integrations).toContain("Twilio");
    expect(req.users).toContain("staff");
  });

  it("does not ask about budget or deadline when the notes answer them", () => {
    expect(req.questions.join(" ")).not.toMatch(/budget range/i);
    expect(req.questions.join(" ")).not.toMatch(/live by/i);
  });

  it("asks the basics when notes are thin", () => {
    const thin = extractRequirementsHeuristic("Hello there.");
    expect(thin.questions).toContain("What budget range are you working with?");
    expect(thin.questions).toContain("Is there a date this needs to be live by?");
  });
});

describe("guessProjectType", () => {
  it("recognises common project shapes", () => {
    expect(guessProjectType("An iPhone app on the App Store with push notifications")).toBe("mobile_app");
    expect(guessProjectType("A KPI dashboard with reports for leadership")).toBe("dashboard");
    expect(guessProjectType("Redesign our website and landing page for SEO")).toBe("website");
    expect(guessProjectType("Where could we use AI to save time in our office?")).toBe("process_audit");
    expect(guessProjectType("We need an AI strategy before we spend money on tools")).toBe("process_audit");
    expect(guessProjectType("We waste so much time on paperwork, where does our time go?")).toBe("process_audit");
    expect(guessProjectType("Can you do a process review of our front office?")).toBe("process_audit");
    expect(guessProjectType("We need an online training platform with courses, quizzes and certificates for new staff")).toBe("elearning");
    expect(guessProjectType("Our caregivers need an LMS for state-required lessons")).toBe("elearning");
    expect(guessProjectType("Automate our invoices so we stop manual entry into QuickBooks")).toBe("automation");
    expect(guessProjectType("An AI assistant that summarizes our meeting notes")).toBe("ai_tool");
    expect(guessProjectType("Run Google Ads for us, our ad spend is wasted")).toBe("advertising");
    expect(guessProjectType("Just a quick fix to the contact form")).toBe("small_job");
    expect(guessProjectType("")).toBe("other");
  });
});

describe("feature text round-trip", () => {
  it("survives editing as plain text", () => {
    const features = [newFeature("Online booking", "Families request visits", "must"), newFeature("Reminders", "", "could")];
    expect(featuresFromText(featuresToText(features))).toEqual(features);
    expect(featuresFromText("Plain line")[0]).toEqual(newFeature("Plain line", "", "should"));
  });

  it("parses stored JSON defensively", () => {
    expect(parseStoredRequirements(null)).toBeNull();
    expect(parseStoredRequirements("{not json")).toBeNull();
    expect(parseStoredRequirements(JSON.stringify({ nope: true }))).toBeNull();
    const req = extractRequirementsHeuristic(NOTES);
    expect(parseStoredRequirements(JSON.stringify(req))).toEqual({ ...req, features: withIds(req.features) });
    expect(requirementsToMarkdown(req)).toMatch(/## Must have/i);
  });
});

describe("a requirement's id and write-up", () => {
  const stored = (features: object[]) => parseStoredRequirements(JSON.stringify({ ...emptyRequirements(), features }))!.features;
  const written = { ...newFeature("Crew schedule", "Today's jobs", "must"), id: "crew", description: "All of it.", done: ["It loads"], files: ["f1"] };

  it("gives older requirements the same ids every time", () => {
    const old = [{ title: "Crew schedule", detail: "", priority: "must" }, { title: "Crew schedule!", detail: "", priority: "could" }, { title: "日本", detail: "", priority: "could" }];
    expect(stored(old).map((f) => f.id)).toEqual(["crew-schedule", "crew-schedule-2", "requirement"]);
    expect(stored(old)).toEqual(stored(old));
    expect(stored(old)[0]).toMatchObject({ description: "", done: [], files: [] });
  });

  it("stays with it when the list is rewritten", () => {
    const next = keepDetails([newFeature("Photos", "", "must"), newFeature("crew schedule", "New line", "should")], [written]);
    expect(next[0]).toMatchObject({ id: "photos", description: "", files: [] });
    expect(next[1]).toEqual({ ...written, title: "crew schedule", detail: "New line", priority: "should" });
  });

  it("follows one renamed line, and nothing less certain", () => {
    const other = { ...newFeature("Photos", "", "must"), id: "photos" };
    const renamed = [newFeature("Daily schedule", "", "must"), newFeature("Photos", "", "must")];
    expect(keepDetails(renamed, [written, other], true)[0]).toMatchObject({ id: "crew", description: "All of it.", title: "Daily schedule" });
    expect(keepDetails(renamed, [written, other])[0]).toMatchObject({ id: "daily-schedule", description: "" });
    // Another word for the same line is a new name. A different line altogether is a different requirement.
    expect(keepDetails([newFeature("Rota", written.detail, written.priority), other], [written, other], true)[0]).toMatchObject({ id: "crew" });
    expect(keepDetails([newFeature("Pay online", "Card or bank", "should"), other], [written, other], true)[0]).toMatchObject({ id: "pay-online", description: "" });
    expect(keepDetails([newFeature("A", "", "must"), newFeature("B", "", "must")], [written, other], true).map((f) => f.files)).toEqual([[], []]);
    expect(keepDetails([newFeature("Daily schedule", "", "must")], [written, other], true)[0].files).toEqual([]);
  });

  it("keeps what's written by hand when Claude writes the brief again", () => {
    const next = keepDetails([{ ...newFeature("Crew schedule", "", "must"), description: "Shorter.", done: [] }], [written]);
    expect(next[0]).toMatchObject({ description: "All of it.", done: ["It loads"], files: ["f1"] });
  });

  it("gives the plan the whole write-up", () => {
    const text = requirementsToMarkdown({ ...emptyRequirements(), features: [written] });
    expect(text).toContain("Crew schedule — Today's jobs\n  All of it.\n  Finished when: It loads");
  });
});

describe("isProjectType", () => {
  it("rejects inherited object keys", async () => {
    const { isProjectType } = await import("../../src/lib/requirements");
    expect(isProjectType("web_app")).toBe(true);
    expect(isProjectType("toString")).toBe(false);
    expect(isProjectType("__proto__")).toBe(false);
  });
});
