import Link from "next/link";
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
  return (
    <HeaderShell lang={lang}>
      <SkipLink label={t.nav.skip} />
      <Link href={careersHref(lang, org.slug)} className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-lg font-bold text-white">
          {org.name.trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-semibold text-zinc-900 dark:text-zinc-100">{org.name}</span>
          <span className="block text-xs text-brand dark:text-teal-400">{t.nav.careers}</span>
        </span>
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
      />
    </HeaderShell>
  );
}

export function HeaderShell({ children, lang }: { children?: React.ReactNode; lang?: string }) {
  return (
    <header lang={lang} className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4">{children}</div>
    </header>
  );
}
