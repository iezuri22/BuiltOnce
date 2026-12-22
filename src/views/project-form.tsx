/** What we can help with, as tiles to choose from. */
export interface QuizChoice {
  value: string;
  label: string;
  /** What they'd get from it, in a few words. */
  note: string;
  glyph: string;
}

export const TIMELINES = ["As soon as possible", "Within 1–2 months", "Within 3–6 months", "Flexible"];

/** One tile to tap: a tick box or a radio button underneath. */
export function Pick({ type, name, value, label, note, glyph, checked }: { type: "radio" | "checkbox"; name: string; value: string; label: string; note?: string; glyph?: string; checked?: boolean }) {
  return (
    <label class="pick">
      <input type={type} name={name} value={value} checked={checked} data-label={label} />
      {glyph && (
        <svg class="pick-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={glyph} />
        </svg>
      )}
      <span class="pick-text">
        <span>{label}</span>
        {note && <small>{note}</small>}
      </span>
      <i class="pick-mark" aria-hidden="true" />
    </label>
  );
}

/** The portal's New project fields. Start a project asks the same things one at a time (start-quiz.tsx). */
export function ProjectFields({ values, choices, type }: { values: Record<string, string>; choices: QuizChoice[]; type?: string }) {
  const v = (k: string) => values[k] ?? "";
  const picked = (v("type") || type || "").split(",");
  return (
    <>
      <fieldset>
        <legend>
          What do you need? <span class="opt">choose any</span>
        </legend>
        <div class="picks picks-tiles">
          {choices.map((o) => (
            <Pick type="checkbox" name="type" value={o.value} label={o.label} note={o.note} glyph={o.glyph} checked={picked.includes(o.value)} />
          ))}
        </div>
      </fieldset>
      <label>
        Tell us about it
        <textarea name="details" rows={6} required placeholder="A few words, a rough list or pasted notes are all fine.">
          {v("details")}
        </textarea>
      </label>
      <fieldset>
        <legend>When do you need it?</legend>
        <div class="seg">
          {TIMELINES.map((t) => (
            <label>
              <input type="radio" name="timeline" value={t} checked={v("timeline") === t} />
              <span>{t}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div class="field-row">
        <label>
          What would success look like? <span class="opt">optional</span>
          <input name="goals" value={v("goals")} />
        </label>
        <label>
          Current website <span class="opt">optional</span>
          <input name="website" type="url" placeholder="https://" value={v("website")} />
        </label>
      </div>
    </>
  );
}

/** Trimmed string fields from a parsed form body. */
export function formValues(form: Record<string, unknown>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(form)) if (typeof v === "string") values[k] = v.trim().slice(0, 10000);
  return values;
}
