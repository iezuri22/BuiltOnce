/*
 * How a project goes, from the client's side: what it takes from them, what
 * they have after each step, and the worries owners raise before saying yes.
 */

/** Each step: what it's like for them, and what they have at the end of it. */
export const STEPS = [
  ["Tell us about your week", "A 30-minute call, in plain words. We write up what we heard, and you correct anything we got wrong.", "A written brief"],
  ["See the whole plan", "The work is split into phases. You’ll know what each one gives you and when it will be ready.", "Dates for every phase"],
  ["Know the price", "Every phase has one fixed price, and you pay for it when it starts. Nothing begins until you say yes.", "A fixed price"],
  ["Try it as it’s built", "You get a link to the real thing and an update each week, so you can ask for changes while they’re easy to make.", "Weekly updates and a preview"],
  ["Go live, and keep it", "We handle launch day and show your team how it works. After that it’s yours, and help is there if you want it.", "The code and every login"],
];

export const PHASES = [
  ["Discovery", "1 wk"],
  ["Design", "2 wks"],
  ["Build", "4 wks"],
  ["Launch", "1 wk"],
];

type PhaseState = [status: string, cls: "" | "active" | "paid"];

/** How the example project reads at each step. PROCESS_JS moves through them. */
export const PROPOSAL_STATES: { chip: string; ok?: boolean; note: string; rows: PhaseState[] }[] = [
  { chip: "Draft", note: "After the call you have a brief to check and correct.", rows: [["In progress", "active"], ["To plan", ""], ["To plan", ""], ["To plan", ""]] },
  { chip: "Planned", note: "Every phase now has a length and a date.", rows: [["Done", "paid"], ["Scheduled", ""], ["Scheduled", ""], ["Scheduled", ""]] },
  { chip: "Accepted", ok: true, note: "Every phase has a fixed price. You pay for each one when it starts.", rows: [["Done", "paid"], ["Starts next", "active"], ["Scheduled", ""], ["Scheduled", ""]] },
  { chip: "In progress", note: "You can see what’s done and what’s being built.", rows: [["Done", "paid"], ["Done", "paid"], ["In progress", "active"], ["Scheduled", ""]] },
  { chip: "Complete", ok: true, note: "Finished, launched and handed over to you.", rows: [["Done", "paid"], ["Done", "paid"], ["Done", "paid"], ["Done", "paid"]] },
];

/** The same eight-week example, split into what the client does and what we do. `weeks` is how long the phase lasts. */
export const WEEKS: { when: string; phase: string; weeks: number; you: string[]; us: string[] }[] = [
  { when: "Week 1", phase: "Discovery", weeks: 1, you: ["A 30-minute call", "Check our notes"], us: ["Write the brief", "Plan the dates", "Price each phase"] },
  { when: "Weeks 2 and 3", phase: "Design", weeks: 2, you: ["Choose the look you like", "Approve the design"], us: ["Design every screen", "Make your changes", "Get ready to build"] },
  { when: "Weeks 4 to 7", phase: "Build", weeks: 4, you: ["Try the preview when it suits you", "Tell us what to change"], us: ["Build it", "Connect the software you’re keeping", "Test it", "Send you an update every week"] },
  { when: "Week 8", phase: "Launch", weeks: 1, you: ["Pick the day", "Let your team try it"], us: ["Move your information over", "Show your team how it works", "Put it live"] },
];

/** Each finishes the sentence "What if…". */
export const WORRIES = [
  ["I’m not sure what I need?", "Tell us what takes too long or keeps going wrong. We’ll suggest what to fix first and write the brief with you."],
  ["I don’t have time for this?", "We start with a 30-minute call at a time that suits you. After that we need quick answers when a choice is yours, and your OK before each phase."],
  ["I don’t like what I see?", "Say so. You see the work every week, and every phase includes a round of changes."],
  ["It ends up costing more?", "The price of each phase is fixed before it starts. If you ask for something new, you’ll see what it costs before you decide."],
  ["I need to stop?", "You can stop at the end of any phase. You won’t owe anything for the ones that haven’t started."],
  ["My team won’t use it?", "They can try it while it’s being built, so anything that gets in their way is fixed early. We show everyone how it works before launch."],
  ["We already pay for other software?", "We can usually connect to it, move your records out of it, or replace it."],
  ["Something needs changing later?", "It’s yours, so anyone you choose can work on it. If you’d like us on call, you can add a monthly plan and cancel anytime."],
];
