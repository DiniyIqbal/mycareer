"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";

/**
 * Error state for every careers page (landing, job, apply, My applications).
 * Sits inside the careers layout, so the header, footer and language switch
 * stay. Plain words in the visitor's language; nothing technical.
 */
export default function CareersError({ error, retry }: { error: unknown; retry: () => void }) {
  const params = useParams<{ lang: string; org: string }>();
  const lang = isLang(params.lang ?? "") ? (params.lang as "en" | "ms") : "en";
  const t = dict(lang).error;
  const heading = useRef<HTMLHeadingElement>(null);
  const pathname = usePathname();
  const home = params.org ? careersHref(lang, params.org) : null;

  useEffect(() => {
    console.error(error);
    heading.current?.focus(); // screen readers and keyboard users land on the message
  }, [error]);

  return (
    <main lang={lang} className="mx-auto w-full max-w-5xl px-4 py-16 sm:py-24">
      <div className="mx-auto max-w-md text-center">
        <svg aria-hidden viewBox="0 0 24 24" className="mx-auto size-10 text-brand dark:text-accent" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 9v4m0 4h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        </svg>
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-2xl font-semibold tracking-tight text-balance outline-none">{t.heading}</h1>
        <p className="mt-2 text-ink-muted">{t.body}</p>
        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button type="button" onClick={() => retry()}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-brand px-5 font-medium text-white outline-offset-2 transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-brand">
            {t.retry}
          </button>
          {home && pathname !== home && (
            <Link href={home}
              className="inline-flex min-h-11 items-center rounded-lg border border-line px-5 font-medium outline-offset-2 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand">
              {t.allJobs}
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
