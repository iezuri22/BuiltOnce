/**
 * Abstract product illustrations for portfolio cards, drawn as SVG so every card looks
 * intentional even without a screenshot. Shape depends on the category; color on the project.
 */

export type ArtKind = "dashboard" | "mobile" | "webapp" | "website" | "automation" | "ai" | "internal";

export function artKindFor(category: string): ArtKind {
  const c = category.toLowerCase();
  if (c.includes("dashboard")) return "dashboard";
  if (c.includes("mobile")) return "mobile";
  if (c.includes("website")) return "website";
  if (c.includes("automation")) return "automation";
  if (c.includes("ai")) return "ai";
  if (c.includes("internal")) return "internal";
  return "webapp";
}

const SURF = "#1a1a1f";

function Browser({ children, hue }: { children: any; hue: number }) {
  return (
    <g>
      <rect x="40" y="30" width="400" height="250" rx="14" fill="#141418" stroke={`hsl(${hue} 25% 28%)`} />
      <rect x="40" y="30" width="400" height="30" rx="14" fill="#1d1d22" />
      <rect x="40" y="46" width="400" height="14" fill="#1d1d22" />
      <circle cx="60" cy="45" r="4.5" fill="#3a3a42" />
      <circle cx="75" cy="45" r="4.5" fill="#3a3a42" />
      <circle cx="90" cy="45" r="4.5" fill="#3a3a42" />
      <rect x="150" y="39" width="180" height="12" rx="6" fill="#2a2a30" />
      {children}
    </g>
  );
}

export function ProjectArt({ kind, hue, label }: { kind: ArtKind; hue: number; label?: string }) {
  // Written as light-theme lightness values, mapped onto the dark site: pale fills become dark
  // surfaces, mid tones stay as the bright accent, and dark "text" bars become light.
  const c = (l: number, s = 70) => {
    const L = l >= 60 ? 6 + (100 - l) * 0.62 : l >= 44 ? Math.min(l + 10, 66) : 100 - l * 0.75;
    const S = l >= 60 ? s * 0.45 : s;
    return `hsl(${hue} ${Math.round(S)}% ${Math.round(L)}%)`;
  };
  const bg = (
    <>
      <rect width="480" height="300" fill={c(95, 60)} />
      <circle cx="430" cy="20" r="120" fill={c(90, 70)} />
      <circle cx="20" cy="300" r="90" fill={c(92, 70)} />
    </>
  );
  let body: any;
  switch (kind) {
    case "dashboard":
      body = (
        <Browser hue={hue}>
          {[0, 1, 2].map((i) => (
            <g>
              <rect x={60 + i * 125} y="76" width="112" height="52" rx="8" fill={c(97, 40)} stroke={c(88, 40)} />
              <rect x={72 + i * 125} y="88" width="40" height="6" rx="3" fill={c(70, 20)} />
              <rect x={72 + i * 125} y="102" width={60 - i * 8} height="14" rx="4" fill={i === 0 ? c(45) : c(30, 20)} />
            </g>
          ))}
          <rect x="60" y="142" width="240" height="122" rx="8" fill={c(97, 40)} stroke={c(88, 40)} />
          {[38, 62, 48, 80, 66, 92, 74].map((h, i) => (
            <rect x={78 + i * 30} y={250 - h} width="18" height={h} rx="4" fill={i === 5 ? c(45) : c(78, 50)} />
          ))}
          <rect x="314" y="142" width="108" height="122" rx="8" fill={c(97, 40)} stroke={c(88, 40)} />
          <circle cx="368" cy="203" r="34" fill="none" stroke={c(85, 40)} stroke-width="12" />
          <circle cx="368" cy="203" r="34" fill="none" stroke={c(45)} stroke-width="12" stroke-dasharray="150 214" transform="rotate(-90 368 203)" />
        </Browser>
      );
      break;
    case "mobile":
      body = (
        <g>
          <rect x="170" y="18" width="140" height="270" rx="26" fill="#2a2a30" />
          <rect x="178" y="26" width="124" height="254" rx="20" fill="#0f0f12" />
          <rect x="218" y="32" width="44" height="10" rx="5" fill="#2a2a30" />
          <rect x="192" y="56" width="70" height="10" rx="5" fill={c(25, 20)} />
          <circle cx="240" cy="118" r="38" fill="none" stroke={c(90, 50)} stroke-width="10" />
          <circle cx="240" cy="118" r="38" fill="none" stroke={c(50)} stroke-width="10" stroke-dasharray="170 240" stroke-linecap="round" transform="rotate(-90 240 118)" />
          {[0, 1, 2].map((i) => (
            <g>
              <rect x="190" y={172 + i * 34} width="100" height="26" rx="8" fill={c(96, 50)} />
              <circle cx="204" cy={185 + i * 34} r="6" fill={i === 0 ? c(50) : c(80, 40)} />
              <rect x="216" y={181 + i * 34} width={56 - i * 10} height="7" rx="3.5" fill={c(40, 15)} />
            </g>
          ))}
          <rect x="60" y="80" width="90" height="56" rx="12" fill={SURF} stroke={c(88, 40)} />
          <rect x="72" y="94" width="40" height="7" rx="3.5" fill={c(50)} />
          <rect x="72" y="110" width="62" height="7" rx="3.5" fill={c(80, 30)} />
          <rect x="330" y="170" width="96" height="56" rx="12" fill={SURF} stroke={c(88, 40)} />
          <path d="M344 210 l12 -12 l10 8 l18 -18 l14 10" stroke={c(50)} stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        </g>
      );
      break;
    case "website":
      body = (
        <Browser hue={hue}>
          <rect x="60" y="78" width="70" height="8" rx="4" fill={c(30, 20)} />
          {[0, 1, 2].map((i) => (
            <rect x={300 + i * 40} y="78" width="30" height="8" rx="4" fill={c(75, 20)} />
          ))}
          <rect x="60" y="110" width="180" height="16" rx="5" fill={c(20, 25)} />
          <rect x="60" y="134" width="150" height="16" rx="5" fill={c(20, 25)} />
          <rect x="60" y="162" width="170" height="7" rx="3.5" fill={c(70, 15)} />
          <rect x="60" y="176" width="140" height="7" rx="3.5" fill={c(70, 15)} />
          <rect x="60" y="198" width="86" height="26" rx="13" fill={c(48)} />
          <rect x="262" y="104" width="160" height="150" rx="12" fill={c(82, 55)} />
          <circle cx="320" cy="160" r="26" fill={c(92, 60)} />
          <path d="M262 230 l50 -40 l40 30 l30 -20 l40 30 v24 h-160z" fill={c(65, 50)} />
        </Browser>
      );
      break;
    case "automation":
      body = (
        <g>
          {[
            [70, 70],
            [70, 200],
            [240, 135],
            [400, 70],
            [400, 200],
          ].map(([x, y], i) => (
            <g>
              <rect x={x - 50} y={y - 28} width="100" height="56" rx="14" fill={SURF} stroke={c(85, 40)} />
              <circle cx={x - 26} cy={y} r="11" fill={i === 2 ? c(50) : c(85, 50)} />
              <rect x={x - 8} y={y - 8} width="44" height="7" rx="3.5" fill={c(30, 15)} />
              <rect x={x - 8} y={y + 4} width="30" height="6" rx="3" fill={c(75, 15)} />
            </g>
          ))}
          <path d="M120 70 C 170 70, 160 135, 190 135 M120 200 C 170 200, 160 135, 190 135 M290 135 C 320 135, 320 70, 350 70 M290 135 C 320 135, 320 200, 350 200" stroke={c(55)} stroke-width="3" fill="none" stroke-dasharray="6 6" />
        </g>
      );
      break;
    case "ai":
      body = (
        <Browser hue={hue}>
          <rect x="60" y="78" width="200" height="40" rx="14" fill={c(95, 40)} />
          <rect x="74" y="92" width="150" height="7" rx="3.5" fill={c(40, 15)} />
          <rect x="74" y="104" width="100" height="7" rx="3.5" fill={c(60, 15)} />
          <rect x="200" y="132" width="222" height="62" rx="14" fill={c(50)} />
          <rect x="216" y="148" width="170" height="7" rx="3.5" fill="#fff" opacity=".9" />
          <rect x="216" y="160" width="185" height="7" rx="3.5" fill="#fff" opacity=".9" />
          <rect x="216" y="172" width="120" height="7" rx="3.5" fill="#fff" opacity=".9" />
          <rect x="60" y="232" width="362" height="34" rx="17" fill={SURF} stroke={c(85, 40)} />
          <circle cx="402" cy="249" r="11" fill={c(50)} />
          <path d="M80 210 l6 -14 l6 14 l14 6 l-14 6 l-6 14 l-6 -14 l-14 -6z" fill={c(60)} />
        </Browser>
      );
      break;
    case "internal":
      body = (
        <Browser hue={hue}>
          {[0, 1, 2].map((col) => (
            <g>
              <rect x={60 + col * 124} y="76" width="114" height="190" rx="10" fill={c(97, 40)} />
              <rect x={70 + col * 124} y="88" width="50" height="8" rx="4" fill={c(35, 20)} />
              {[0, 1, 2].slice(0, 3 - (col === 2 ? 1 : 0)).map((row) => (
                <g>
                  <rect x={70 + col * 124} y={106 + row * 50} width="94" height="40" rx="8" fill={SURF} stroke={c(88, 40)} />
                  <rect x={80 + col * 124} y={116 + row * 50} width={60 - row * 10} height="6" rx="3" fill={c(35, 15)} />
                  <rect x={80 + col * 124} y={128 + row * 50} width="24" height="8" rx="4" fill={row === 0 && col === 1 ? c(50) : c(85, 50)} />
                </g>
              ))}
            </g>
          ))}
        </Browser>
      );
      break;
    default:
      body = (
        <Browser hue={hue}>
          <rect x="40" y="60" width="86" height="220" fill={c(97, 40)} />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect x="54" y={80 + i * 24} width={i === 1 ? 58 : 46} height="9" rx="4.5" fill={i === 1 ? c(50) : c(78, 20)} />
          ))}
          <rect x="146" y="78" width="120" height="12" rx="6" fill={c(25, 20)} />
          <rect x="356" y="74" width="66" height="22" rx="11" fill={c(50)} />
          {[0, 1, 2, 3, 4].map((i) => (
            <g>
              <rect x="146" y={110 + i * 32} width="276" height="24" rx="6" fill={i % 2 ? SURF : c(97, 40)} />
              <circle cx="160" cy={122 + i * 32} r="6" fill={c(80, 40)} />
              <rect x="174" y={118 + i * 32} width="90" height="7" rx="3.5" fill={c(40, 15)} />
              <rect x="372" y={117 + i * 32} width="38" height="10" rx="5" fill={i === 0 ? c(85, 60) : c(92, 20)} />
            </g>
          ))}
        </Browser>
      );
  }
  return (
    <svg viewBox="0 0 480 300" role="img" aria-label={label ?? "Illustration"} xmlns="http://www.w3.org/2000/svg">
      {bg}
      {body}
    </svg>
  );
}
