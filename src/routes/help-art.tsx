/* Small flat drawings for each way we help: how it looks today, and once we've helped.
   Drawn from plain shapes (sheets, lines, bars) so they read at a glance without words. */

import type { Child } from "hono/jsx";

type Pane = () => Child;

/** A sheet of paper with a few lines of text on it. */
function Sheet({ x, y, w, h, lines, r }: { x: number; y: number; w: number; h: number; lines: number[]; r?: number }) {
  const body = (
    <>
      <rect class="sheet" x={x} y={y} width={w} height={h} rx="4" />
      <path class="ln" d={lines.map((len, i) => `M${x + 9} ${y + 14 + i * 10}h${len}`).join("")} />
    </>
  );
  return r ? <g transform={`rotate(${r} ${x + w / 2} ${y + h / 2})`}>{body}</g> : <g>{body}</g>;
}

/** A filled square or circle with a tick in it, that pops in after the ones before it. */
function Tick({ x, y, i, round }: { x: number; y: number; i: number; round?: boolean }) {
  return (
    <g class="pop" style={`--i:${i}`}>
      {round ? <circle class="acc" cx={x} cy={y} r="10" /> : <rect class="acc" x={x - 7} y={y - 7} width="14" height="14" rx="3" />}
      <path class="tick" d={round ? `M${x - 4.5} ${y}l3 3l6 -6.5` : `M${x - 3.5} ${y}l2.5 2.5l5 -5.5`} />
    </g>
  );
}

const ART: Record<string, [Pane, Pane]> = {
  // Records spread across folders and binders, then one list that's all up to date.
  audit: [
    () => (
      <>
        <Sheet x={16} y={20} w={52} h={64} lines={[30, 22, 28]} r={-14} />
        <Sheet x={88} y={12} w={52} h={64} lines={[28, 20, 30]} r={10} />
        <Sheet x={50} y={50} w={54} h={60} lines={[32, 18, 26]} r={-4} />
        <Sheet x={106} y={64} w={42} h={48} lines={[22, 16]} r={18} />
      </>
    ),
    () => (
      <>
        <rect class="sheet" x="28" y="6" width="104" height="108" rx="6" />
        {[0, 1, 2, 3].map((i) => (
          <>
            <Tick x={48} y={28 + i * 22} i={i} />
            <path class="ln" d={`M64 ${28 + i * 22}h${52 - i * 8}`} />
          </>
        ))}
      </>
    ),
  ],
  // A pile of slide decks and weeks on the calendar, then a short path with each step done.
  onboard: [
    () => (
      <>
        {[3, 2, 1, 0].map((i) => (
          <rect class="sheet" x={12 + i * 5} y={30 - i * 7 + 21} width="66" height="50" rx="4" />
        ))}
        <path class="ln" d="M22 66h40M22 76h30M22 86h36" />
        <rect class="sheet" x="94" y="28" width="56" height="64" rx="4" />
        <path class="ln" d="M94 42h56" />
        {[0, 1, 2, 3].flatMap((row) => [0, 1, 2, 3].map((col) => <circle class="dot" cx={104 + col * 12} cy={54 + row * 11} r="2.6" />))}
      </>
    ),
    () => (
      <>
        <path class="ln" d="M22 60H138" />
        <path class="acc-s draw" pathLength="1" d="M22 60H98" />
        {[22, 60, 98].map((x, i) => (
          <Tick x={x} y={60} i={i} round />
        ))}
        <circle class="ring" cx="138" cy="60" r="10" />
        <path class="ln" d="M12 88h20M50 88h20M88 88h20M128 88h20" />
      </>
    ),
  ],
  // The same form filled in three times, then once, with the rest kept up to date from it.
  hours: [
    () => (
      <>
        {[8, 58, 108].map((x) => (
          <Sheet x={x} y={34} w={44} h={58} lines={[26, 18, 22, 14]} />
        ))}
        <path class="ln dash" d="M38 28q15 -14 30 0M88 28q15 -14 30 0" />
      </>
    ),
    () => (
      <>
        <Sheet x={10} y={30} w={50} h={62} lines={[30, 22, 26, 16]} />
        <path class="acc-s draw" pathLength="1" d="M60 61C84 61 88 26 108 26M60 61H108M60 61C84 61 88 96 108 96" />
        {[26, 61, 96].map((y, i) => (
          <g class="pop" style={`--i:${i + 1}`}>
            <rect class="acc" x="108" y={y - 11} width="40" height="22" rx="4" />
            <path class="tick" d={`M${121} ${y}l3 3l6 -6.5`} />
          </g>
        ))}
      </>
    ),
  ],
  // Rows doubled up, out of line and missing, then a clean chart.
  numbers: [
    () => (
      <>
        {[
          [14, 0],
          [14, 0],
          [14, 1],
          [19, 0],
          [14, 2],
        ].map(([x, gap], i) => (
          <g>
            <rect class="cell" x={x} y={14 + i * 19} width="40" height="11" rx="2" />
            {gap === 1 ? <rect class="hole" x={x + 46} y={14 + i * 19} width="30" height="11" rx="2" /> : <rect class="cell" x={x + 46} y={14 + i * 19} width="30" height="11" rx="2" />}
            {gap === 2 ? <rect class="hole" x={x + 82} y={14 + i * 19} width="48" height="11" rx="2" /> : <rect class="cell" x={x + 82} y={14 + i * 19} width="48" height="11" rx="2" />}
          </g>
        ))}
      </>
    ),
    () => (
      <>
        {[30, 44, 54, 68, 86].map((h, i) => (
          <rect class="acc grow" style={`--i:${i}`} x={18 + i * 26} y={104 - h} width="18" height={h} rx="3" />
        ))}
        <path class="ln" d="M10 106H150" />
      </>
    ),
  ],
  // A website, a map listing and an AI answer each saying something different, then all saying the same.
  found: [
    () => (
      <>
        <Place y={8} x={10} kind="web" lines={[62, 40]} />
        <Place y={46} x={20} kind="pin" lines={[34, 72]} r={-3} />
        <Place y={84} x={8} kind="chat" lines={[80, 26]} r={2} />
      </>
    ),
    () => (
      <>
        {(["web", "pin", "chat"] as const).map((kind, i) => (
          <>
            <Place y={8 + i * 38} x={10} kind={kind} lines={[66, 44]} on />
            <Tick x={138} y={23 + i * 38} i={i} round />
          </>
        ))}
      </>
    ),
  ],
  // Paperwork piling up as the business grows, then growth with the paperwork staying flat.
  grow: [
    () => (
      <>
        {[1, 2, 4, 7].map((n, col) =>
          Array.from({ length: n }, (_, k) => <rect class="sheet" x={16 + col * 36} y={100 - k * 9} width="26" height="7" rx="2" />),
        )}
        <path class="ln dash" d="M29 82L65 70L101 50L137 22" />
      </>
    ),
    () => (
      <>
        {[0, 1, 2, 3].map((col) => (
          <rect class="sheet" x={16 + col * 36} y="100" width="26" height="7" rx="2" />
        ))}
        <path class="acc-s draw" pathLength="1" d="M29 82L65 64L101 44L137 16" />
        {[
          [29, 82],
          [65, 64],
          [101, 44],
          [137, 16],
        ].map(([x, y], i) => (
          <circle class="acc pop" style={`--i:${i + 1}`} cx={x} cy={y} r="5" />
        ))}
      </>
    ),
  ],
};

/** A website, a map listing or a chat answer, as a small card with two lines of detail. */
function Place({ x, y, kind, lines, r, on }: { x: number; y: number; kind: "web" | "pin" | "chat"; lines: number[]; r?: number; on?: boolean }) {
  const gx = x + 14;
  const gy = y + 15;
  const glyph =
    kind === "web" ? (
      <path class="glyph" d={`M${gx - 8} ${gy - 6}h16v12h-16zM${gx - 8} ${gy - 2}h16`} />
    ) : kind === "pin" ? (
      <path class="glyph" d={`M${gx} ${gy + 8}c-5 -6 -7 -9 -7 -12a7 7 0 0 1 14 0c0 3 -2 6 -7 12z`} />
    ) : (
      <path class="glyph" d={`M${gx - 8} ${gy - 6}h16v10h-9l-4 4v-4h-3z`} />
    );
  const body = (
    <>
      <rect class="sheet" x={x} y={y} width={on ? 116 : 136} height="30" rx="5" />
      {glyph}
      <path class="ln" d={`M${x + 30} ${y + 11}h${lines[0] * (on ? 0.9 : 1)}M${x + 30} ${y + 20}h${lines[1] * (on ? 0.9 : 1)}`} />
    </>
  );
  return r ? <g transform={`rotate(${r} ${x + 68} ${y + 15})`}>{body}</g> : <g>{body}</g>;
}

/** Before and after for one way we help, with what each shows spelled out for screen readers. */
export function HelpArt({ k, label }: { k: string; label: string }) {
  const panes = ART[k];
  if (!panes) return null;
  const [Before, After] = panes;
  return (
    <div class="help-art" role="img" aria-label={label}>
      <div class="help-pane is-before">
        <span class="help-pane-label">Before</span>
        <svg viewBox="0 0 160 120" aria-hidden="true">
          <Before />
        </svg>
      </div>
      <div class="help-pane is-after">
        <span class="help-pane-label">After</span>
        <svg viewBox="0 0 160 120" aria-hidden="true">
          <After />
        </svg>
      </div>
    </div>
  );
}

export const HELP_ART_KEYS = Object.keys(ART);
