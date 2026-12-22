/** One conversation, written the way each tool exports it. */
type Line = [who: string, at: string, text: string];

export const TALK: Line[] = [
  ["Ifeanyi Ezurike", "00:00:03", "Hey Maria, can you hear me okay? Great. Let me share my screen."],
  ["Maria Chen", "00:00:09", "Yeah, I can hear you. So, um, the biggest problem is the foremen call the office all day to ask where they're going next."],
  ["Maria Chen", "00:00:21", "We need the crew schedule on their phones. And foremen need to see the gate code and parking notes for each job."],
  ["Devon Hill", "00:00:40", "It has to work without signal, because half our sites have none."],
  ["Ifeanyi Ezurike", "00:00:49", "Got it. So you want the photos saved to the job too?"],
  ["Devon Hill", "00:00:55", "Yes. It'd be nice if they could mark a job as delayed, maybe later."],
  ["Maria Chen", "00:01:10", "We'd like timesheets the office can approve before payroll. Our budget is around $15k for the first phase."],
  ["Ifeanyi Ezurike", "00:01:24", "Okay. Can you send me the list of cost codes by Friday?"],
  ["Maria Chen", "00:01:31", "Sure, I'll send you the cost codes tomorrow. I'm not sure yet who approves hours when the office manager is away."],
  ["Ifeanyi Ezurike", "00:01:44", "No problem. I'll put together a first mockup of the schedule by January 5th, and we'll need access to QuickBooks from you."],
  ["Devon Hill", "00:02:02", "Can you email us the proposal next week?"],
  ["Ifeanyi Ezurike", "00:02:08", "Of course. Talk soon."],
];

const short = (at: string) => at.replace(/^00:0?/, "");
const seconds = (at: string) => at.split(":").reduce((n, x) => n * 60 + Number(x), 0);
const plus = (at: string, s: number) => new Date((seconds(at) + s) * 1000).toISOString().slice(11, 19);

export const FORMATS: Record<string, string> = {
  "Zoom captions (.vtt)": `WEBVTT\n\n${TALK.map(([who, at, text], i) => `${i + 1}\n${at}.120 --> ${plus(at, 5)}.480\n${who}: ${text}`).join("\n\n")}\n`,
  "Teams captions (.vtt)": `WEBVTT\n\n${TALK.map(([who, at, text], i) => `8d1f-${i}/12-0\n${at}.120 --> ${plus(at, 5)}.480\n<v ${who}>${text}</v>`).join("\n\n")}\n`,
  "Zoom chat file": TALK.map(([who, at, text]) => `[${who}] ${at}\n${text}\n`).join("\n"),
  "Zoom web page": TALK.map(([who, at, text]) => `${who}\n${at}\n${text}`).join("\n"),
  "Teams pasted from Word": TALK.map(([who, at, text]) => `${who}   ${short(at)}\n${text}\n`).join("\n"),
  "Teams web page": TALK.map(([who, at, text]) => `${who}\n${seconds(at) >= 60 ? `${Math.floor(seconds(at) / 60)} minutes ` : ""}${seconds(at) % 60} seconds${short(at)}\n${text}`).join("\n"),
  "Google Meet": `Northside kickoff - Transcript\nAttendees\nIfeanyi Ezurike, Maria Chen, Devon Hill\nTranscript\n00:00:00\n${TALK.map(([who, , text]) => `${who}: ${text}`).join("\n")}\n00:05:00`,
  Otter: TALK.map(([who, at, text]) => `${who}  ${short(at)}  \n${text}\n`).join("\n"),
  Fathom: TALK.map(([who, at, text]) => `${short(at)} - ${who} (Northside Builders)\n  ${text}\n`).join("\n"),
  "Timed lines": TALK.map(([who, at, text]) => `[${at}] ${who}: ${text}`).join("\n"),
};

export const NO_NAMES = `1\n00:00:01,000 --> 00:00:04,000\nWe need the crew schedule\n\n2\n00:00:04,000 --> 00:00:08,000\non their phones.\n\n3\n00:00:08,000 --> 00:00:11,000\nIt has to work without signal.\n`;

export const SUMMARY = `Discovery call with Bright Path

They need online booking for families.
Staff must see their shifts on a phone.
Budget: around $8k

Next steps
- Dana: send the list of services by 1/8
- Dana will share the logo files
- Ifeanyi to draft a proposal by next Friday
- Set up a review call

Thanks everyone.`;
