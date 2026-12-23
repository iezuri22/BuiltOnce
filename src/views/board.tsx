import type { Detail } from "../lib/details";
import { type Transcript, findQuote } from "../lib/transcript";
import { isImage } from "../lib/workspace";
import { Panel, type Tone } from "./admin-layout";
import { Attachments } from "./files";
import { Icon, type IconName } from "./portal-ui";

/** Lists under coloured headings, whose rows open to what's behind them. The meeting page is made of these. */

export const daysLate = (due: string, today: string) => Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000);
export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** Who said it. Opens the transcript at their words. */
export function Source({ said, transcript, label }: { said: string; transcript: Transcript; label?: string }) {
  const at = said ? findQuote(transcript.turns, said) : -1;
  if (at < 0) return null;
  return (
    <button type="button" class="quote" popovertarget="transcript" popovertargetaction="show" data-turn={at} title={`“${said}”`}>
      <Icon name="messages" />
      {label ?? (transcript.turns[at]!.speaker || "In the notes")}
    </button>
  );
}

/** Their own words, and who said them. */
export const Said = ({ said, transcript }: { said: string; transcript: Transcript }) => (
  <figure class="said">
    <blockquote>{said}</blockquote>
    <figcaption>
      <Source said={said} transcript={transcript} />
    </figcaption>
  </figure>
);

/* ---------------- Rows under a coloured heading ---------------- */

/** A heading in its own colour, how many, and what sits under it. An empty one stays hidden until something moves into it. */
export function Band({ title, icon, tone, n, note, group, action, children }: { title: string; icon: IconName; tone: Tone; n?: number; note?: string; group?: string; action?: any; children: any }) {
  return (
    <section class={`band t-${tone}`} data-group={group} hidden={group !== undefined && !n}>
      <h3>
        <Icon name={icon} />
        {title}
        {n !== undefined && <span class="count">{n}</span>}
        {note && <small>{note}</small>}
        {action}
      </h3>
      {children}
    </section>
  );
}

const SHOWN = 6;

export function Column({ title, note, icon, tone, items, empty }: { title: string; note?: string; icon: IconName; tone: Tone; items: any[]; empty: string }) {
  // One or two over is no reason to fold the list.
  const shown = items.length > SHOWN + 2 ? SHOWN : items.length;
  return (
    <Band title={title} note={note} icon={icon} tone={tone} n={items.length}>
      {items.length ? <ul>{items.slice(0, shown)}</ul> : <p class="muted">{empty}</p>}
      {items.length > shown && (
        <details>
          <summary>{items.length - shown} more</summary>
          <ul>{items.slice(shown)}</ul>
        </details>
      )}
    </Band>
  );
}

export const Fresh = ({ on }: { on: boolean }) => (on ? <span class="chip t-blue">New</span> : null);

/** Everything known about one thing on the board. */
export interface About {
  id: string;
  title: string;
  kind: string;
  /** The field on the page to check that says it, so an edit there shows here. */
  from?: string;
  /** The answer, or what came of it. */
  answer?: string;
  about?: string;
  /** Two dates side by side, like when it was due and when it was done. */
  dates?: [label: string, value: string, small?: string][];
  quote?: string;
  /** Its date after the meeting, when that's what moved. */
  when?: string;
  /** Where it was said, on a page without the transcript. */
  where?: { href: string; label: string };
  detail: Detail | null;
}

export const opens = (x: About) => Boolean(x.detail || x.answer || x.about || x.quote || x.where || x.dates);

/** One thing on the board. Pressing it opens its photos, the answer and who said it, when there are any. */
export function Entry({ x, small, fresh = false, chip }: { x: About; small?: any; fresh?: boolean; chip?: [tone: Tone, words: string] }) {
  const photos = filesOf(x.detail).filter(isImage);
  const inside = (
    <>
      <span>
        {x.title}
        {small && <small>{small}</small>}
        {photos.length > 0 && (
          <span class="thumbs">
            {photos.slice(0, 4).map((f) => (
              <img src={`/admin/files/${f.id}`} alt="" loading="lazy" />
            ))}
            {photos.length > 4 && <b>+{photos.length - 4}</b>}
          </span>
        )}
      </span>
      <Fresh on={fresh} />
      {chip && <span class={`chip t-${chip[0]}`}>{chip[1]}</span>}
    </>
  );
  return opens(x) ? (
    <li class="opens">
      <button type="button" popovertarget={x.id}>
        {inside}
        <Icon name="next" />
      </button>
    </li>
  ) : (
    <li>{inside}</li>
  );
}

const filesOf = (d: Detail | null) => (d ? [...d.files, ...d.replies.flatMap((r) => r.files)] : []);

export function AboutPanel({ x, transcript }: { x: About; transcript?: Transcript }) {
  const d = x.detail;
  const files = d?.files ?? [];
  const about = x.about || d?.about;
  if (!opens(x)) return null;
  return (
    <Panel id={x.id} title={x.title} sub={[x.kind, x.when ?? d?.when].filter(Boolean).join(" · ")}>
      <div class="about">
        {x.dates && (
          <dl class="about-dates">
            {x.dates.map(([label, value, small]) => (
              <div>
                <dt>{label}</dt>
                <dd>
                  {value} {small && <small>{small}</small>}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {x.answer && (
          <section class="about-answer">
            <h3>{x.kind === "Question answered" ? "The answer" : "What happened"}</h3>
            <p data-from={x.from}>{x.answer}</p>
          </section>
        )}
        {about && (
          <section>
            <h3>Details</h3>
            <p>{about}</p>
          </section>
        )}
        {files.length > 0 && (
          <section>
            <h3>{files.every(isImage) ? "Photos" : files.some(isImage) ? "Photos and files" : "Files"}</h3>
            <Attachments files={files} base="/admin/files" />
          </section>
        )}
        {d && d.replies.length > 0 && (
          <section>
            <h3>What they wrote</h3>
            {d.replies.map((r) => (
              <div class="about-reply">
                <small>
                  {r.by}, {r.on}
                </small>
                <p>{r.body}</p>
                <Attachments files={r.files} base="/admin/files" />
              </div>
            ))}
          </section>
        )}
        {x.quote && (
          <section>
            <h3>In the meeting</h3>
            {transcript ? (
              <Said said={x.quote} transcript={transcript} />
            ) : (
              <figure class="said">
                <blockquote>{x.quote}</blockquote>
              </figure>
            )}
          </section>
        )}
        {(d?.link || x.where) && (
          <footer>
            {d && (d.kind === "Requirement" || d.kind === "Mockup") && !filesOf(d).some(isImage) && <p class="muted">No photos on this yet.</p>}
            {d?.link && (
              <a class="btn btn-ghost" href={d.link.href}>
                {d.link.label}
              </a>
            )}
            {x.where && (
              <a class="btn btn-ghost" href={x.where.href}>
                {x.where.label}
              </a>
            )}
          </footer>
        )}
      </div>
    </Panel>
  );
}

/** The project with this meeting taken in: the schedule, then what's finished, what's left and what could go wrong. */
