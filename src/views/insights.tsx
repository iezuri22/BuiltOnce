import { readingMinutes } from "../content/guides";

type Art = "rings" | "waves" | "bars";

/** A cover drawn in dots, in the same language as the scenes on the bands. Drawn on the server; nothing to load. */
export function DotArt({ kind }: { kind: Art }) {
  // One path per size: a zero-length line with round caps is a dot.
  const paths: Record<"s" | "m" | "l" | "t", string> = { s: "", m: "", l: "", t: "" };
  const cols = 40;
  const rows = 20;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const v = r / (rows - 1);
      let q = 0;
      if (kind === "rings") {
        const d = Math.hypot((u - 0.62) * 2, v - 0.5);
        q = d < 0.13 ? 1 : Math.max(0, Math.cos(d * 21)) * Math.max(0, 1.05 - d);
      } else if (kind === "waves") {
        const y = 0.52 + Math.sin(u * 7.5) * 0.2 * (1.1 - u);
        q = Math.max(0, 1 - Math.abs(v - y) * (2.2 + u * 6));
      } else {
        const h = 0.16 + 0.62 * u ** 1.4 + 0.1 * Math.abs(Math.sin(c * 2.3));
        q = c % 3 === 2 ? 0 : 1 - v < h ? 0.35 + 0.65 * ((1 - v) / h) : 0;
      }
      const size = q > 0.86 ? "t" : q > 0.6 ? "l" : q > 0.3 ? "m" : "s";
      paths[size] += `M${8 + c * 8} ${8 + r * 8}h0`;
    }
  }
  return (
    <svg class="dot-art" viewBox="0 0 328 168" preserveAspectRatio="xMidYMid slice" aria-hidden="true" stroke-linecap="round" fill="none">
      <path d={paths.s} stroke="#b9c6e0" stroke-width="1.5" />
      <path d={paths.m} stroke="#7f98dc" stroke-width="2.6" />
      <path d={paths.l} stroke="#1f47d2" stroke-width="3.8" />
      <path d={paths.t} stroke="#149a94" stroke-width="4.8" />
    </svg>
  );
}

export function PostCard({ href, kind, title, summary, art, note }: { href: string; kind: string; title: string; summary: string; art: Art; note: string }) {
  return (
    <a class="post" href={href}>
      <span class="post-art">
        <DotArt kind={art} />
      </span>
      <span class="post-kind">{kind}</span>
      <h3>{title}</h3>
      <p class="muted">{summary}</p>
      <span class="post-note">{note}</span>
    </a>
  );
}

export const readingNote = (body: string) => `${readingMinutes(body)} min read`;

const FIELDS = [
  { name: "people", label: "People who do it", unit: "people", min: 1, max: 20, value: 10 },
  { name: "hours", label: "Hours each spends a week", unit: "hours a week", min: 1, max: 10, value: 4 },
  { name: "rate", label: "What an hour of their time costs", unit: "an hour", min: 15, max: 100, value: 25 },
];

/** What a repeated task costs in a year. The figures below are the starting example, worked out; CALC_JS takes over. */
export function CostCalculator() {
  return (
    <div class="calc" data-rise="1">
      <form class="calc-form" hidden>
        {FIELDS.map((f) => (
          <div class="calc-field">
            <label for={`calc-${f.name}`}>{f.label}</label>
            <output for={`calc-${f.name}`} data-for={f.name}>
              {f.name === "rate" ? `$${f.value}` : f.value}
            </output>
            <input
              class="slider"
              id={`calc-${f.name}`}
              name={f.name}
              type="range"
              min={String(f.min)}
              max={String(f.max)}
              value={String(f.value)}
              data-unit={f.unit}
              autocomplete="off"
            />
          </div>
        ))}
        <p class="calc-note">An estimate: people × hours × cost × 52 weeks.</p>
      </form>
      <div class="calc-out">
        <div class="calc-top">
          <p class="calc-total">
            <strong data-out="cost">$52,000</strong> <span>a year</span>
          </p>
          <a class="btn" href="/start?type=process_audit">
            Book a process review
          </a>
        </div>
        <canvas aria-hidden="true" />
        <p class="calc-axis" aria-hidden="true">
          <span>January</span>
          <span>Each dot is a working day</span>
          <span>December</span>
        </p>
        <ul class="calc-facts">
          <li>
            <strong data-out="hours">2,080</strong> hours
          </li>
          <li>
            <strong data-out="days">260</strong> working days
          </li>
          <li>
            <strong data-out="jobs">1</strong> <span data-out="jobs-word">full-time job</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
