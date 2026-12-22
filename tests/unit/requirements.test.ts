import { describe, expect, it } from "vitest";
import {
  extractRequirementsHeuristic,
  featuresFromText,
  featuresToText,
  guessProjectType,
  parseStoredRequirements,
  requirementsToMarkdown,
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
    const features = [
      { title: "Online booking", detail: "Families request visits", priority: "must" as const },
      { title: "Reminders", detail: "", priority: "could" as const },
    ];
    expect(featuresFromText(featuresToText(features))).toEqual(features);
    expect(featuresFromText("Plain line")[0]).toEqual({ title: "Plain line", detail: "", priority: "should" });
  });

  it("parses stored JSON defensively", () => {
    expect(parseStoredRequirements(null)).toBeNull();
    expect(parseStoredRequirements("{not json")).toBeNull();
    expect(parseStoredRequirements(JSON.stringify({ nope: true }))).toBeNull();
    const req = extractRequirementsHeuristic(NOTES);
    expect(parseStoredRequirements(JSON.stringify(req))).toEqual(req);
    expect(requirementsToMarkdown(req)).toMatch(/## Must have/i);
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
