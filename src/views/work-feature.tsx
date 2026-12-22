import { portfolioBySlug } from "../content/portfolio";
import { WorkMedia } from "./site";

/** The projects that open Work, each with one figure. `source` must be one of the project's own numbers. */
export const FEATURED: { slug: string; source: string; value: string; label: string }[] = [
  { slug: "vitaltouch-ops", source: "16 scheduled jobs", value: "16", label: "reminders and checks that run on their own" },
  { slug: "program-dashboards", source: "4,200+ automatic refreshes", value: "4,200+", label: "updates published without anyone building a slide" },
  { slug: "war-room", source: "Two-way Smartsheet sync", value: "Two-way", label: "updates with the task list the team already used" },
  { slug: "please-follow-up", source: "Gmail and Microsoft 365", value: "Every reply", label: "tracked in Gmail or Microsoft 365" },
];

/** Four projects on one large screen. Without WORK_JS they simply follow one another. */
export function WorkFeature() {
  return (
    <div class="feature" data-rise="1">
      {FEATURED.map((f, i) => {
        const item = portfolioBySlug(f.slug);
        if (!item) return null;
        return (
          <>
            <h3 class="feature-head">
              <button class="feature-tab" type="button" aria-controls={`feature-${i}`} aria-expanded="true">
                <span class="feature-pain">{item.pain}</span>
                <span class="feature-title">{item.outcome}</span>
                <i aria-hidden="true" />
              </button>
            </h3>
            <div class="feature-panel" id={`feature-${i}`}>
              <WorkMedia item={item} eager={i === 0} />
              <div class="feature-foot">
                <p>
                  <strong>{f.value}</strong> {f.label}
                </p>
                <a href={`/work/${item.slug}`}>See the project</a>
              </div>
            </div>
          </>
        );
      })}
      <button class="feature-hold" type="button" aria-pressed="false">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path class="is-pause" d="M4 3h3v10H4zM9 3h3v10H9z" />
          <path class="is-play" d="M4 2.5v11l9-5.5z" />
        </svg>
        <span>Pause</span>
      </button>
    </div>
  );
}
