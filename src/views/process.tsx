import { PHASES, PROPOSAL_STATES, WEEKS } from "../content/process";

/** An example project, which keeps up with the step being read. */
export function ExampleProposal() {
  // Without scripts it shows a project partway through.
  const shown = PROPOSAL_STATES[3];
  const widths = ["12%", "25%", "50%", "13%"];
  return (
    <>
      <div class="hero-card" aria-label="Example of a phased proposal" data-states={JSON.stringify(PROPOSAL_STATES)}>
        <div class="hero-card-head">
          <span class="eyebrow">Example project</span>
          <span class="chip">{shown.chip}</span>
        </div>
        <p class="hero-card-title">Client portal and online booking</p>
        <div class="hero-timeline" aria-hidden="true">
          {shown.rows.map(([, cls], i) => (
            <span style={`width:${widths[i]}`} class={cls === "paid" ? "done" : cls} />
          ))}
        </div>
        <ul class="hero-phases">
          {PHASES.map(([name, dur], i) => (
            <li>
              <span class={`dot ${shown.rows[i][1]}`} />
              <span class="hp-name">{name}</span>
              <span class="muted hp-dur">{dur}</span>
              <span class={`hp-status ${shown.rows[i][1]}`}>{shown.rows[i][0]}</span>
            </li>
          ))}
        </ul>
      </div>
      <p class="plan-note">{shown.note}</p>
    </>
  );
}

/** Eight weeks, with the client's few tasks over everything we do in the same time. */
export function WeekBoard() {
  return (
    <div class="weeks">
      <div class="weeks-side" aria-hidden="true">
        <b>You</b>
        <b>Us</b>
      </div>
      {WEEKS.map((w, i) => (
        <section class="week" data-rise={String(i)}>
          <h3>
            {w.when} <span>{w.phase}</span>
            <i aria-hidden="true">
              {Array.from({ length: w.weeks }, () => (
                <u />
              ))}
            </i>
          </h3>
          <div class="week-you">
            <h4>You</h4>
            <ul>
              {w.you.map((x) => (
                <li>{x}</li>
              ))}
            </ul>
          </div>
          <div class="week-us">
            <h4>Us</h4>
            <ul>
              {w.us.map((x) => (
                <li>{x}</li>
              ))}
            </ul>
          </div>
        </section>
      ))}
    </div>
  );
}
