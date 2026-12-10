import { ImageResponse } from "next/og";

/**
 * MyCareer app icon, drawn in code (no image files to keep in sync).
 * `maskable` keeps the mark inside the safe zone that Android crops to;
 * `badge` is the white-on-transparent mark Android shows in the status bar.
 */
export function appIcon(size: number, variant: "any" | "maskable" | "badge" = "any") {
  const mark = variant === "maskable" ? size * 0.42 : size * 0.56;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: variant === "badge" ? "transparent" : "#0B7672",
          borderRadius: variant === "any" ? size * 0.22 : 0,
        }}
      >
        <div style={{ position: "relative", display: "flex", width: mark, height: mark }}>
          {/* Briefcase body */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: mark * 0.68,
            borderRadius: mark * 0.12, background: "#ffffff" }} />
          {/* Handle */}
          <div style={{ position: "absolute", left: mark * 0.3, top: mark * 0.06, width: mark * 0.4, height: mark * 0.3,
            borderRadius: mark * 0.08, border: `${Math.max(2, mark * 0.08)}px solid #ffffff` }} />
          {/* Clasp */}
          {variant !== "badge" && (
            <div style={{ position: "absolute", left: mark * 0.42, top: mark * 0.5, width: mark * 0.16, height: mark * 0.14,
              borderRadius: mark * 0.03, background: "#1BA7A1" }} />
          )}
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
