import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * HR app icon: the Al-Farhain flame symbol (cut from public/brand/al-farhain-logo.png)
 * on white. The routes are static, so these files are read at build time only.
 *
 * - `any`: rounded white tile, flame large.
 * - `maskable`: full-bleed white; the flame stays inside the central safe zone
 *   that Android (and iOS for apple-touch-icon) crop to.
 * - `badge`: white silhouette on transparent, the status-bar icon Android tints.
 */
const FLAME_RATIO = 170 / 238; // width / height of the symbol

// Read once when the module loads (at build), as in Next's opengraph-image docs,
// so the icon routes stay prerendered instead of reading files per request.
const read = (file: string) =>
  readFile(join(process.cwd(), "src/lib/pwa", file), "base64").then((d) => `data:image/png;base64,${d}`);
const [FLAME, FLAME_BADGE] = await Promise.all([read("flame.png"), read("flame-badge.png")]);

export function appIcon(size: number, variant: "any" | "maskable" | "badge" = "any") {
  const badge = variant === "badge";
  const src = badge ? FLAME_BADGE : FLAME;
  const height = Math.round(size * (variant === "any" ? 0.74 : variant === "maskable" ? 0.6 : 0.84));
  const width = Math.round(height * FLAME_RATIO);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: badge ? "transparent" : "#ffffff",
          borderRadius: variant === "any" ? size * 0.22 : 0,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img> */}
        <img src={src} width={width} height={height} alt="" />
      </div>
    ),
    { width: size, height: size },
  );
}
