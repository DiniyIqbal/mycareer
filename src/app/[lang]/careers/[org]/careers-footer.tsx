import { io } from "next/cache";
import { dict, isLang } from "@/lib/i18n/careers";
import { getOrganisationBySlug } from "@/lib/jobs/queries";

/** The year for the copyright line, read per request (not frozen into the cached page). */
function currentYear() {
  return new Date().getFullYear();
}

/**
 * A slim copyright bar fixed to the bottom of the screen on every careers page.
 * The links it used to carry live in the header (Jobs · My applications ·
 * Your data · language · Staff login).
 */
export async function CareersFooter({ params }: { params: Promise<{ org: string; lang: string }> }) {
  const { org: slug, lang } = await params;
  if (!isLang(lang)) return <FooterShell />;
  const org = await getOrganisationBySlug(slug);
  await io();
  return (
    <FooterShell lang={lang}>
      {dict(lang).footer.copyright(currentYear(), org?.name ?? "Al-Farhain")}
    </FooterShell>
  );
}

export function FooterShell({ children, lang }: { children?: React.ReactNode; lang?: string }) {
  return (
    <footer lang={lang}
      className="fixed inset-x-0 bottom-0 z-20 bg-band pb-[env(safe-area-inset-bottom)] text-band-ink">
      <p className="mx-auto flex min-h-11 w-full max-w-5xl items-center justify-center px-4 text-center text-sm">
        {children ?? " "}
      </p>
    </footer>
  );
}
