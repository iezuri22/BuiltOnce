import type { ContentKind, MarketingDraft } from "./ai";
import type { Settings } from "./settings";

/** Facts that feed a marketing draft, whether it comes from Claude or the built-in templates. */
export interface MarketingFacts {
  name: string;
  tagline?: string;
  audience?: string;
  problem?: string;
  solution?: string;
  features?: string[];
  stack?: string[];
  link?: string;
  /** The efficiency idea to lead with, written to the reader. */
  angle?: string;
  /** For outreach: the prospect. */
  prospectName?: string;
  prospectCompany?: string;
  prospectNotes?: string;
}

export function factsToText(f: MarketingFacts): string {
  return [
    `Name: ${f.name}`,
    f.tagline && `Summary: ${f.tagline}`,
    f.audience && `Who it's for: ${f.audience}`,
    f.problem && `Problem: ${f.problem}`,
    f.solution && `What was built: ${f.solution}`,
    f.features?.length && `Features:\n${f.features.map((x) => `- ${x}`).join("\n")}`,
    f.stack?.length && `Built with: ${f.stack.join(", ")}`,
    f.link && `Link: ${f.link}`,
    f.angle && `Angle (the time-saving idea to lead with): ${f.angle}`,
    f.prospectName && `Prospect: ${f.prospectName}${f.prospectCompany ? ` at ${f.prospectCompany}` : ""}`,
    f.prospectNotes && `Notes on prospect: ${f.prospectNotes}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function list(items: string[] | undefined, max = 5): string {
  return (items ?? []).slice(0, max).map((i) => `- ${i}`).join("\n");
}

function lowerFirst(s: string | undefined): string {
  if (!s) return "";
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Deterministic drafts for when Claude isn't configured. Good starting points, meant to be edited. */
export function templateDraft(kind: ContentKind, f: MarketingFacts, settings: Settings): MarketingDraft {
  const site = "builtonce.org";
  const sign = `— ${settings.owner_name.split(" ")[0]}`;
  switch (kind) {
    case "case_study":
      return {
        title: `${f.name}: ${f.tagline ?? "case study"}`,
        body: [
          "## The challenge",
          f.problem ?? `${f.audience ? `For ${f.audience}, ` : ""}the old way of working was slow and hard to keep track of.`,
          "",
          "## What we built",
          f.solution ?? `${f.name} — ${lowerFirst(f.tagline)}.`,
          "",
          "## How it works",
          list(f.features, 6),
          "",
          f.stack?.length ? `**Built with:** ${f.stack.join(", ")}` : "",
          "",
          "## Results so far",
          `${f.name} is in use today. If your team is dealing with something similar, [let's talk](/start).`,
        ].join("\n"),
      };
    case "article":
      return {
        title: `What we learned building ${f.name}`,
        body: [
          `When we started on ${f.name}, the goal was simple: ${lowerFirst(f.tagline ?? "make a messy process easy")}.`,
          "",
          "## Start with the problem, not the tech",
          f.problem ?? "Before writing code, we wrote down exactly what was slowing people down.",
          "",
          "## Build the smallest thing that removes the pain",
          list(f.features, 4),
          "",
          "## Let it grow",
          "What launches is finished and yours. Once real people use it, the ideas start coming, so a little time each month for changes and new features goes a long way.",
          "",
          `Thinking about something like this for your business? [Tell us about it](/start).`,
        ].join("\n"),
      };
    case "linkedin":
      return {
        title: `LinkedIn: ${f.name}`,
        body: [
          `${f.problem ? f.problem.split(".")[0] + "." : `Shipped: ${f.name}.`}`,
          "",
          `So we built ${f.name}${f.tagline ? ` — ${lowerFirst(f.tagline)}` : ""}.`,
          "",
          f.features?.length ? `What it does:\n${list(f.features, 4)}` : "",
          "",
          `If your team is still doing this by hand, we'd love to hear about it. More at ${site}.`,
          "",
          "#buildinpublic #smallbusiness #software",
        ]
          .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
          .join("\n"),
      };
    case "instagram":
      return {
        title: `Instagram: ${f.name}`,
        body: [
          `New build: ${f.name} ✨`,
          f.tagline ?? "",
          "",
          (f.features ?? []).slice(0, 3).map((x) => `→ ${x}`).join("\n"),
          "",
          "Need something built? Link in bio.",
          "",
          "#AIforbusiness #smallbusiness #automation #appdevelopment #builtonce",
        ].join("\n"),
      };
    case "email":
      return {
        title: `Something new we built: ${f.name}`,
        body: [
          "Hi there,",
          "",
          `Quick note to share something we recently built: ${f.name}${f.tagline ? ` — ${lowerFirst(f.tagline)}` : ""}.`,
          "",
          f.features?.length ? `A few things it does:\n${list(f.features, 4)}` : "",
          "",
          "If you've got a project on your list for next quarter (a website, an app, a dashboard or just a process that eats too much time), reply to this email. We're booking new work now.",
          "",
          sign,
          site,
        ].join("\n"),
      };
    case "referral":
      return {
        title: `A quick favor?`,
        body: [
          `Hi ${f.prospectName ?? "there"},`,
          "",
          `It was great working with you on ${f.name}. If you've been happy with how it turned out, would you be open to either of these?`,
          "",
          "1. A two- or three-sentence testimonial we can share on our site, or",
          "2. An intro to one person who could use help with their website, app or systems.",
          "",
          "Either one helps a lot. And if anything about the project could have gone better, we'd like to hear that too.",
          "",
          "Thank you!",
          sign,
        ].join("\n"),
      };
    case "outreach":
      return {
        title: `Idea for ${f.prospectCompany || f.prospectName || "your team"}`,
        body: [
          `Hi ${f.prospectName?.split(" ")[0] ?? "there"},`,
          "",
          `I'm ${settings.owner_name}. My team and I build the platforms, apps and automations that take the slow parts of running a business off a team's plate, each one designed around how that team works and owned outright, so there are no per-seat subscriptions to keep paying.${f.prospectNotes ? ` I noticed ${lowerFirst(f.prospectNotes.replace(/\.$/, ""))}.` : ""}`,
          "",
          f.angle
            ? `One idea: ${lowerFirst(f.angle)} We've done similar work before, like ${f.name}${f.tagline ? ` (${lowerFirst(f.tagline)})` : ""}, and we'd shape yours around how your team works.`
            : `One idea: we recently built ${f.name}${f.tagline ? `, ${lowerFirst(f.tagline)}` : ""}. Something built around your own way of working could save your team hours each week.`,
          "",
          "Open to a 15-minute call next week to see if it's a fit?",
          "",
          sign,
          site,
        ].join("\n"),
      };
  }
}
