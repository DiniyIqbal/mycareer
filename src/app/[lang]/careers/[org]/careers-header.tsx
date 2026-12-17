import Image from "next/image";
import Link from "next/link";
import { orgLogo } from "@/lib/branding";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";
import { getOrganisationBySlug } from "@/lib/jobs/queries";
import { SkipLink } from "@/components/skip-link";
import { CareersNav } from "./careers-nav";

/**
 * The candidate side's own header: the organisation's mark and name, and
 * navigation for applicants (Jobs · My applications · Your data · language).
 * Deliberately separate from the HR app's header.
 */
export async function CareersHeader({ params }: { params: Promise<{ org: string; lang: string }> }) {
  const { org: slug, lang } = await params;
  if (!isLang(lang)) return <HeaderShell />;
  const org = await getOrganisationBySlug(slug);
  if (!org) return <HeaderShell />;
  const t = dict(lang);
  const logo = orgLogo(org.slug);
  return (
    <HeaderShell lang={lang}>
      <SkipLink label={t.nav.skip} />
      <Link href={careersHref(lang, org.slug)} className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg outline-offset-2 focus-visible:outline-2 focus-visible:outline-band-ink">
        {logo ? (
          <>
            {/* White badge: the teal wordmark would disappear on the teal band. */}
            <span className="flex h-11 shrink-0 items-center rounded-lg bg-white px-2.5">
              <Image src={logo.src} width={logo.width} height={logo.height} alt={org.name} priority
                sizes="(min-width: 640px) 172px, 140px" className="h-[26px] w-auto sm:h-8" />
            </span>
            <span className="hidden text-sm font-semibold sm:block">{t.nav.careers}</span>
            <span className="sr-only sm:hidden">{t.nav.careers}</span>
          </>
        ) : (
          <>
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-lg font-bold text-brand">
              {org.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-semibold">{org.name}</span>
              <span className="block text-xs">{t.nav.careers}</span>
            </span>
          </>
        )}
      </Link>
      <CareersNav
        lang={lang}
        links={[
          { href: careersHref(lang, org.slug), label: t.nav.jobs, match: "jobs" },
          { href: careersHref(lang, org.slug, "/my"), label: t.nav.myApplications, match: "my" },
          { href: careersHref(lang, org.slug, "/privacy"), label: t.nav.yourData, match: "privacy" },
        ]}
        switchLabel={t.footer.switchTo}
        switchShort={t.nav.switchShort}
        menuLabel={t.nav.menu}
        staffLabel={t.nav.staff}
      />
    </HeaderShell>
  );
}

export function HeaderShell({ children, lang }: { children?: React.ReactNode; lang?: string }) {
  return (
    <header lang={lang} className="sticky top-0 z-20 bg-band text-band-ink">
      <div className="mx-auto flex h-(--careers-header-h) w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">{children}</div>
    </header>
  );
}
