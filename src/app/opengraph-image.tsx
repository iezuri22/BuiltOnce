import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

export const alt = `${site.name}: ${site.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0d1117", color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 700 }}>
          <div style={{ display: "flex", width: 56, height: 56, borderRadius: 12, background: "white", color: "#0d1117", alignItems: "center", justifyContent: "center", fontSize: 26 }}>B1</div>
          <div style={{ display: "flex" }}>Built<span style={{ color: "#e8542a" }}>Once</span></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>Software that runs your business.</div>
          <div style={{ fontSize: 40, color: "#e8542a" }}>{site.tagline}</div>
        </div>
        <div style={{ fontSize: 28, color: "#9ca3af" }}>{`${site.owner} · Apps, platforms, integrations and monthly care · Chicago`}</div>
      </div>
    ),
    size,
  );
}
