/**
 * Organisation logos shipped with the app (public/brand). A stopgap until
 * logos can be uploaded: `organisations.logo_path` exists, but there is no
 * public storage bucket or upload screen yet. Orgs not listed here keep the
 * letter monogram.
 */
export type OrgLogo = { src: string; width: number; height: number };

const LOGOS: Record<string, OrgLogo> = {
  // Al-Farhain Medical Centre: transparent PNG, teal wordmark. On the teal
  // band it sits on a white badge, or the lettering disappears.
  "al-farhain": { src: "/brand/al-farhain-logo.png", width: 1280, height: 238 },
};

export function orgLogo(slug: string): OrgLogo | null {
  return LOGOS[slug] ?? null;
}
