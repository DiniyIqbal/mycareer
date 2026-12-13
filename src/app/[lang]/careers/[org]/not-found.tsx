"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";

/**
 * Not-found state for the careers pages: a removed or mistyped job link, in
 * the visitor's language, with a way back to the open jobs. Sits inside the
 * careers layout, so the header, footer and language switch stay. A client
 * component because not-found files get no params.
 */
export default function CareersNotFound() {
  const params = useParams<{ lang: string; org: string }>();
  const lang = isLang(params.lang ?? "") ? (params.lang as "en" | "ms") : "en";
  const t = dict(lang).notFound;
  const pathname = usePathname();
  const home = params.org ? careersHref(lang, params.org) : null;

  return (
    <main lang={lang} className="mx-auto w-full max-w-5xl px-4 py-16 sm:py-24">
      <div className="mx-auto max-w-md text-center">
        <svg aria-hidden viewBox="0 0 24 24" className="mx-auto size-10 text-brand dark:text-accent" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5M9 9l4 4m0-4-4 4" />
        </svg>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-balance">{t.heading}</h1>
        <p className="mt-2 text-ink-muted">{t.body}</p>
        {home && pathname !== home && (
          <Link href={home}
            className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand px-5 font-medium text-white outline-offset-2 transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-brand">
            {t.openJobs}
          </Link>
        )}
      </div>
    </main>
  );
}
