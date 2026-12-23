import { shortDate } from "../lib/util";
import { Icon, type IconName } from "./portal-ui";

/** The timeline as one plain list to each week or phase. The portal and the admin both draw it with this. */

export type LineKind = "late" | "met" | "done" | "changed";

export interface Line {
  kind: LineKind;
  title: string;
  /** Who, or what it came to, after the title. */
  note: string;
  on: string | null;
  /** The one thing in colour: "4 days late", "To check". */
  flag?: [tone: "red" | "green" | "blue", words: string];
  /** The page it goes to, or the panel it opens. */
  href?: string;
  opens?: string;
  /** Goes after the rest, so it's the first to be folded away. */
  minor?: boolean;
}

export interface Stretch {
  id: string;
  title: string;
  /** The panel its title opens. */
  opens?: string;
  /** Its dates, and the phases it's in. */
  small: string[];
  state?: [tone: "red" | "green" | "blue" | "grey", words: string][];
  /** How it went, in a sentence. */
  word?: string;
  href?: string;
  lines: Line[];
  /** What to say when there are no lines. */
  none?: string;
  look: "past" | "now" | "next";
}

const KINDS: Record<LineKind, [icon: IconName, name: string]> = { late: ["alert", "Late"], met: ["messages", "Meeting"], done: ["check", "Finished"], changed: ["flag", "Decided or changed"] };
const SHOWN = 5;

/** What's late first, then the meetings, then dates that slipped, then the rest. */
const rank = (x: Line) => (x.minor ? 5 : x.kind === "late" ? 0 : x.kind === "met" ? 1 : x.flag?.[0] === "red" ? 2 : x.kind === "done" ? 3 : 4);

function Row({ x }: { x: Line }) {
  const [icon, name] = KINDS[x.kind];
  const inside = (
    <>
      <i role="img" aria-label={name} title={name}>
        <Icon name={icon} />
      </i>
      <span class="tl-text">
        <strong>{x.title}</strong> {x.note && <span>{x.note}</span>}
      </span>
      <span class="tl-when">
        {x.flag && <b class={`tl-${x.flag[0]}`}>{x.flag[1]}</b>} {x.on && <time datetime={x.on}>{shortDate(x.on)}</time>}
      </span>
    </>
  );
  return (
    <li class={`tl-is-${x.kind}`}>
      {x.href ? (
        <a class="tl-row" href={x.href}>
          {inside}
        </a>
      ) : x.opens ? (
        <button type="button" class="tl-row" popovertarget={x.opens}>
          {inside}
        </button>
      ) : (
        <span class="tl-row">{inside}</span>
      )}
    </li>
  );
}

function Step({ x }: { x: Stretch }) {
  const lines = [...x.lines].sort((a, b) => rank(a) - rank(b));
  // One over is no reason to fold the list.
  const shown = lines.length > SHOWN + 1 ? SHOWN : lines.length;
  return (
    <li class={`tl-step tl-${x.look}`} id={x.id}>
      <header>
        <h3>
          {x.opens ? (
            <button type="button" popovertarget={x.opens}>
              {x.title}
            </button>
          ) : (
            x.title
          )}
        </h3>
        {x.small.map((s) => (
          <p>{s}</p>
        ))}
        {x.state?.map(([tone, words]) => (
          <p class={`tl-state tl-${tone}`}>{words}</p>
        ))}
      </header>
      <div>
        {x.word && <p class="tl-word">{x.href ? <a href={x.href}>{x.word}</a> : x.word}</p>}
        {lines.length > 0 && (
          <ul>
            {lines.slice(0, shown).map((l) => (
              <Row x={l} />
            ))}
          </ul>
        )}
        {lines.length > shown && (
          <details>
            <summary>{lines.length - shown} more</summary>
            <ul>
              {lines.slice(shown).map((l) => (
                <Row x={l} />
              ))}
            </ul>
          </details>
        )}
        {!lines.length && !x.word && x.none && <p class="tl-none">{x.none}</p>}
      </div>
    </li>
  );
}

export const TimelineList = ({ steps }: { steps: Stretch[] }) => (
  <>
    <link rel="stylesheet" href="/css/timeline.css" />
    <ol class="tl">
      {steps.map((x) => (
        <Step x={x} />
      ))}
    </ol>
  </>
);
