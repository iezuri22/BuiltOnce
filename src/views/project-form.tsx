import { PROJECT_TYPES } from "../lib/requirements";

export const TIMELINES = ["As soon as possible", "Within 1–2 months", "Within 3–6 months", "Flexible"];

/** The "tell us about the project" fields, shared by Start a project and the portal's New project. */
export function ProjectFields({ values, type, withSource = false }: { values: Record<string, string>; type?: string; withSource?: boolean }) {
  const v = (k: string) => values[k] ?? "";
  const picked = v("type") || type;
  return (
    <>
      <label>
        What kind of project is it?
        <select name="type">
          <option value="" selected={!picked}>
            Not sure yet
          </option>
          {Object.entries(PROJECT_TYPES).map(([key, label]) => (
            <option value={key} selected={picked === key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        What do you want to build or fix?
        <span class="hint">Paste notes or a rough list, or describe a task that takes too long. Messy is fine.</span>
        <textarea name="details" rows={7} required>
          {v("details")}
        </textarea>
      </label>
      <label>
        What would success look like? <span class="opt">optional</span>
        <textarea name="goals" rows={3}>
          {v("goals")}
        </textarea>
      </label>
      <div class="field-row">
        <label>
          Timeline
          <select name="timeline">
            {TIMELINES.map((t) => (
              <option selected={v("timeline") === t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Current website <span class="opt">optional</span>
          <input name="website" type="url" placeholder="https://" value={v("website")} />
        </label>
      </div>
      {withSource && (
        <label>
          How did you hear about us? <span class="opt">optional</span>
          <input name="source" value={v("source")} />
        </label>
      )}
    </>
  );
}

/** Trimmed string fields from a parsed form body. */
export function formValues(form: Record<string, unknown>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(form)) if (typeof v === "string") values[k] = v.trim().slice(0, 10000);
  return values;
}
